import React, { useState, useEffect, useRef } from 'react';
import { summarizeMeeting } from '../services/geminiService';
import { LANGUAGES } from '../constants';
import { TeamsIcon, ZoomIcon, CalendarIcon, ClockIcon, TrashIcon, MicrophoneIcon, MeetingIcon, CheckIcon, DownloadIcon, SearchIcon, ThinkingIcon } from './Icons';
import type { MeetingMode, User, ScheduledMeeting, MeetingAnalysisResult, ActionItem } from '../types';
import LanguageSelector from './LanguageSelector';
import { supabase } from '../supabaseClient';

interface MeetingSummarizerProps {
    currentUser: User;
}

const audioWorkletCode = `
class AudioProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.bufferSize = options.processorOptions.bufferSize || 4096;
    this.buffer = new Float32Array(this.bufferSize);
    this.bufferIndex = 0;
  }
  process(inputs) {
    const input = inputs[0];
    const inputChannel = input[0];
    if (!inputChannel) return true;
    for (let i = 0; i < inputChannel.length; i++) {
      this.buffer[this.bufferIndex++] = inputChannel[i];
      if (this.bufferIndex === this.bufferSize) {
        this.port.postMessage(this.buffer.slice(0));
        this.bufferIndex = 0;
      }
    }
    return true;
  }
}
registerProcessor('audio-processor', AudioProcessor);
`;

function encode(bytes: Uint8Array): string {
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

function createBlob(data: Float32Array): { data: string; mimeType: string } {
    const l = data.length;
    const int16 = new Int16Array(l);
    for (let i = 0; i < l; i++) {
        int16[i] = data[i] * 32768;
    }
    return {
        data: encode(new Uint8Array(int16.buffer)),
        mimeType: 'audio/pcm;rate=16000',
    };
}

const MeetingSummarizer: React.FC<MeetingSummarizerProps> = ({ currentUser }) => {
    const [mode, setMode] = useState<MeetingMode | 'schedule'>('live');
    const [transcript, setTranscript] = useState('');
    const [meetingLink, setMeetingLink] = useState('');

    const [analysisResult, setAnalysisResult] = useState<MeetingAnalysisResult | null>(null);
    const [activeTab, setActiveTab] = useState<'transcript' | 'notes' | 'analytics'>('transcript');

    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fileName, setFileName] = useState('');
    const [searchTerm, setSearchTerm] = useState('');

    const [isTranscribing, setIsTranscribing] = useState(false);
    const [liveTranscript, setLiveTranscript] = useState('');
    const [summaryLang, setSummaryLang] = useState('en');
    const [isConnecting, setIsConnecting] = useState(false);
    const [connectionStatus, setConnectionStatus] = useState<string>('');
    const [captureStream, setCaptureStream] = useState<MediaStream | null>(null);

    const [scheduledMeetings, setScheduledMeetings] = useState<ScheduledMeeting[]>([]);
    const [newMeetingTitle, setNewMeetingTitle] = useState('');
    const [newMeetingDate, setNewMeetingDate] = useState('');
    const [newMeetingTime, setNewMeetingTime] = useState('');
    const [newMeetingLink, setNewMeetingLink] = useState('');
    const [isScheduling, setIsScheduling] = useState(false);
    const [currentMonth, setCurrentMonth] = useState(new Date());

    const transcriptEndRef = useRef<HTMLDivElement>(null);
    const wsRef = useRef<WebSocket | null>(null);
    const audioContextRef = useRef<AudioContext | null>(null);
    const workletNodeRef = useRef<AudioWorkletNode | null>(null);
    const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
    const workletUrlRef = useRef<string | null>(null);

    useEffect(() => {
        transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [liveTranscript]);

    useEffect(() => {
        if (mode === 'schedule') {
            fetchScheduledMeetings();
        }
    }, [mode]);

    const fetchScheduledMeetings = async () => {
        setIsLoading(true);
        const { data, error } = await supabase
            .from('scheduled_meetings')
            .select('*')
            .eq('user_id', currentUser.id)
            .gte('scheduled_at', new Date().toISOString())
            .order('scheduled_at', { ascending: true });

        if (error) {
            console.error("Error fetching meetings:", error.message || JSON.stringify(error));
        } else {
            setScheduledMeetings(data as ScheduledMeeting[]);
        }
        setIsLoading(false);
    };

    const handleScheduleMeeting = async () => {
        if (!newMeetingTitle || !newMeetingDate || !newMeetingTime) {
            setError("Please fill in the meeting title, date, and time.");
            return;
        }

        setIsScheduling(true);
        setError(null);
        const scheduledAt = new Date(`${newMeetingDate}T${newMeetingTime}`);

        try {
            const { error } = await supabase.from('scheduled_meetings').insert({
                user_id: currentUser.id,
                title: newMeetingTitle,
                meeting_link: newMeetingLink,
                scheduled_at: scheduledAt.toISOString(),
            });

            if (error) throw error;

            setNewMeetingTitle('');
            setNewMeetingDate('');
            setNewMeetingTime('');
            setNewMeetingLink('');
            fetchScheduledMeetings();
        } catch (err: any) {
            setError(err.message || "Failed to schedule meeting.");
        } finally {
            setIsScheduling(false);
        }
    };

    const handleDeleteMeeting = async (id: number) => {
        try {
            const { error } = await supabase.from('scheduled_meetings').delete().eq('id', id);
            if (error) throw error;
            fetchScheduledMeetings();
        } catch (err: any) {
            console.error("Failed to delete meeting:", err.message || err);
        }
    };

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file && file.type === 'text/plain') {
            setFileName(file.name);
            const reader = new FileReader();
            reader.onload = (e) => {
                setTranscript(e.target?.result as string);
                setError(null);
            };
            reader.readAsText(file);
        } else {
            setError("Please upload a valid .txt file.");
        }
    };

    const handleGenerate = async (transcriptOverride?: string) => {
        const transcriptToUse = transcriptOverride || transcript;
        if (!transcriptToUse.trim()) {
            setError("Transcript cannot be empty.");
            return;
        }
        setIsLoading(true);
        setError(null);
        setAnalysisResult(null);

        try {
            const summaryLangName = LANGUAGES.find(l => l.code === summaryLang)?.name || 'English';
            const result = await summarizeMeeting(transcriptToUse, meetingLink, summaryLangName);
            setAnalysisResult(result);
            setActiveTab('notes');

            if (currentUser) {
                await supabase.from('meeting_summaries').insert({
                    user_id: currentUser.id,
                    meeting_link: meetingLink,
                    file_name: fileName || (mode === 'live' ? 'Live Session' : 'Uploaded File'),
                    transcript: transcriptToUse,
                    summary: result.summary,
                    language: summaryLang,
                    mode: mode,
                    created_at: new Date().toISOString()
                });
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An unknown error occurred.');
        } finally {
            setIsLoading(false);
        }
    };

    const cleanupAudio = () => {
        if (captureStream) {
            captureStream.getTracks().forEach(track => track.stop());
            setCaptureStream(null);
        }
        if (workletNodeRef.current) {
            workletNodeRef.current.port.onmessage = null;
            workletNodeRef.current.disconnect();
            workletNodeRef.current = null;
        }
        if (sourceNodeRef.current) {
            sourceNodeRef.current.disconnect();
            sourceNodeRef.current = null;
        }
        if (audioContextRef.current) {
            audioContextRef.current.close().catch(() => {});
            audioContextRef.current = null;
        }
        if (wsRef.current) {
            try { wsRef.current.close(); } catch {}
            wsRef.current = null;
        }
        if (workletUrlRef.current) {
            URL.revokeObjectURL(workletUrlRef.current);
            workletUrlRef.current = null;
        }
    };

    const handleStartLiveTranscription = async () => {
        setIsConnecting(true);
        setError(null);
        setConnectionStatus('Initializing audio capture...');
        setLiveTranscript('');

        try {
            const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });

            if (stream.getAudioTracks().length === 0) {
                stream.getTracks().forEach(t => t.stop());
                throw new Error("No audio track detected. Please make sure to check 'Share audio' when selecting the window/tab.");
            }

            setCaptureStream(stream);
            setConnectionStatus('Connecting to live transcription...');

            const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
            audioContextRef.current = audioContext;

            const blob = new Blob([audioWorkletCode], { type: 'application/javascript' });
            const url = URL.createObjectURL(blob);
            workletUrlRef.current = url;

            await audioContext.audioWorklet.addModule(url);

            const source = audioContext.createMediaStreamSource(stream);
            sourceNodeRef.current = source;

            const worklet = new AudioWorkletNode(audioContext, 'audio-processor');
            workletNodeRef.current = worklet;

            source.connect(worklet);

            const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/live-scribe`);
            wsRef.current = ws;

            ws.onmessage = (event) => {
                const msg = JSON.parse(event.data);
                if (msg.type === 'ready') {
                    setIsConnecting(false);
                    setIsTranscribing(true);
                    setConnectionStatus('Connected & Listening');
                    worklet.port.onmessage = (evt) => {
                        if (ws.readyState === WebSocket.OPEN) {
                            const pcmBlob = createBlob(evt.data);
                            ws.send(JSON.stringify({ type: 'audio', data: pcmBlob.data, mimeType: pcmBlob.mimeType }));
                        }
                    };
                } else if (msg.type === 'transcript' && msg.text) {
                    setLiveTranscript(prev => prev + msg.text);
                } else if (msg.type === 'error') {
                    setError(msg.message || "Transcription connection lost.");
                    handleStopLiveTranscription();
                }
            };

            ws.onerror = () => {
                setError("Connection lost. Please restart.");
                handleStopLiveTranscription();
            };

            ws.onclose = () => {
                if (wsRef.current) handleStopLiveTranscription();
            };

            stream.getVideoTracks()[0].onended = () => {
                handleStopLiveTranscription();
            };
        } catch (err: any) {
            cleanupAudio();
            setIsConnecting(false);
            setError(err.message || "Failed to start transcription.");
        }
    };

    const handleStopLiveTranscription = () => {
        cleanupAudio();
        setIsTranscribing(false);
        setIsConnecting(false);

        if (liveTranscript.trim().length > 0) {
            const finalTranscript = liveTranscript;
            setTranscript(finalTranscript);
            setFileName('Live Meeting Transcript');
            handleGenerate(finalTranscript);
        }
    };

    const handleExport = (format: 'txt' | 'doc') => {
        if (!analysisResult) return;

        let content = '';
        const title = `Meeting Summary - ${new Date().toLocaleDateString()}`;

        content += `${title}\n\n`;
        content += `SUMMARY\n${analysisResult.summary}\n\n`;
        content += `DECISIONS\n`;
        analysisResult.decisions.forEach(d => content += `- ${d}\n`);
        content += `\n`;
        content += `ACTION ITEMS\n`;
        analysisResult.actionItems.forEach(item => content += `[ ] ${item.task} (Owner: ${item.owner}, By: ${item.deadline})\n`);
        content += `\n`;
        content += `CULTURAL INSIGHTS\n${analysisResult.culturalInsights}\n`;

        const mimeType = format === 'doc' ? 'application/msword' : 'text/plain';
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `meeting_notes.${format}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const handleReset = () => {
        setMode('live');
        setTranscript('');
        setMeetingLink('');
        setAnalysisResult(null);
        setIsLoading(false);
        setError(null);
        setFileName('');
        setIsTranscribing(false);
        setLiveTranscript('');
        setConnectionStatus('');
        setActiveTab('transcript');
        cleanupAudio();
    };

    const getDaysInMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    const getFirstDayOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1).getDay();

    const changeMonth = (offset: number) => {
        setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + offset, 1));
    };

    const renderActionItem = (item: ActionItem, index: number) => (
        <div key={index} className="flex items-start gap-3 p-3.5 bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl transition-colors">
            <div className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${item.priority === 'High' ? 'bg-red-500' : item.priority === 'Medium' ? 'bg-amber-500' : 'bg-emerald-500'}`}></div>
            <div className="flex-1">
                <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA] font-medium">{item.task}</p>
                <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-1 flex justify-between font-mono-tabular">
                    <span>Owner: <strong className="text-[#0B1424] dark:text-[#F5F7FA]">{item.owner}</strong></span>
                    <span>Due: {item.deadline}</span>
                </p>
            </div>
        </div>
    );

    const getFilteredTranscript = () => {
        if (!searchTerm) return transcript;
        const parts = transcript.split(new RegExp(`(${searchTerm})`, 'gi'));
        return (
            <span>
                {parts.map((part, i) =>
                    part.toLowerCase() === searchTerm.toLowerCase() ? <span key={i} className="bg-[#2563EB]/20 dark:bg-[#4DE4E8]/20 text-[#2563EB] dark:text-[#4DE4E8] font-bold px-1 rounded">{part}</span> : part
                )}
            </span>
        );
    };

    if (isTranscribing || isConnecting) {
        return (
            <div className="flex flex-col items-center justify-center h-full text-center animate-fade-in p-4">
                {isConnecting ? (
                    <>
                        <div className="w-12 h-12 border-4 border-[#2563EB] dark:border-[#397BFF] border-t-transparent rounded-full animate-spin mb-4"></div>
                        <h2 className="font-brand text-xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">Establishing Secure Link...</h2>
                        <p className="text-sm text-[#475569] dark:text-[#A7B0C0] mt-2">{connectionStatus}</p>
                        <button onClick={handleStopLiveTranscription} className="mt-6 text-xs text-red-500 hover:text-red-400 font-semibold">Cancel</button>
                    </>
                ) : (
                    <>
                        <div className="flex items-center gap-3 mb-4">
                            <div className="bg-red-500/15 p-2.5 rounded-full">
                                <MicrophoneIcon className="w-5 h-5 text-red-500" />
                            </div>
                            <h2 className="font-brand text-xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">
                                Live Transcription Active
                            </h2>
                        </div>
                        <p className="mb-3 text-xs text-[#2563EB] dark:text-[#4DE4E8] uppercase tracking-wider font-semibold">
                            Listening to System Audio
                        </p>
                        <div className="w-full max-w-3xl h-96 bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-2xl p-6 text-left overflow-y-auto font-mono text-xs text-[#0B1424] dark:text-[#F5F7FA] whitespace-pre-wrap relative custom-scrollbar">
                            {liveTranscript || <span className="text-[#475569] dark:text-[#A7B0C0] italic">Waiting for speech...</span>}
                            <div ref={transcriptEndRef} />
                        </div>
                        <button onClick={handleStopLiveTranscription} className="mt-6 px-6 py-2.5 bg-red-600 text-white font-semibold rounded-xl hover:bg-red-700 transition-colors shadow-lg flex items-center gap-2 text-sm">
                            <span className="w-2.5 h-2.5 bg-white rounded-sm"></span>
                            Stop & Analyze
                        </button>
                    </>
                )}
            </div>
        );
    }

    if (mode === 'schedule') {
        const daysInMonth = getDaysInMonth(currentMonth);
        const firstDay = getFirstDayOfMonth(currentMonth);
        const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
        const blanks = Array.from({ length: firstDay }, (_, i) => i);

        const meetingsByDate = scheduledMeetings.reduce((acc, meeting) => {
            const dateStr = new Date(meeting.scheduled_at).toDateString();
            acc[dateStr] = (acc[dateStr] || 0) + 1;
            return acc;
        }, {} as Record<string, number>);

        return (
            <div className="flex flex-col h-full animate-fade-in p-4">
                <div className="flex-shrink-0 flex justify-between items-center mb-6">
                    <div>
                        <h1 className="font-brand text-2xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">Meeting Scheduler</h1>
                        <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-1">Plan and manage upcoming transcription sessions.</p>
                    </div>
                    <div className="flex bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl p-1 gap-1">
                        <button onClick={() => setMode('live')} className="px-3.5 py-1.5 text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] rounded-lg transition-colors">Live</button>
                        <button onClick={() => setMode('upload')} className="px-3.5 py-1.5 text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] rounded-lg transition-colors">Upload</button>
                        <button onClick={() => setMode('schedule')} className="px-3.5 py-1.5 text-xs font-semibold bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] rounded-lg">Schedule</button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto custom-scrollbar">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-5xl mx-auto">
                        <div className="space-y-4">
                            <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-5 rounded-2xl">
                                <div className="flex justify-between items-center mb-4">
                                    <button onClick={() => changeMonth(-1)} className="text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] px-2">&lt;</button>
                                    <h3 className="text-sm font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                                        {currentMonth.toLocaleDateString('default', { month: 'long', year: 'numeric' })}
                                    </h3>
                                    <button onClick={() => changeMonth(1)} className="text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] px-2">&gt;</button>
                                </div>
                                <div className="grid grid-cols-7 gap-1 text-center text-xs font-mono-tabular">
                                    {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => (
                                        <div key={day} className="text-[#475569] dark:text-[#A7B0C0] font-semibold py-1">{day}</div>
                                    ))}
                                    {blanks.map(i => <div key={`blank-${i}`} className="py-1"></div>)}
                                    {days.map(day => {
                                        const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day);
                                        const dateStr = date.toDateString();
                                        const hasMeeting = meetingsByDate[dateStr];
                                        const isToday = new Date().toDateString() === dateStr;

                                        return (
                                            <div
                                                key={day}
                                                className={`py-1.5 rounded-lg relative cursor-default ${isToday ? 'bg-[#2563EB]/15 dark:bg-[#397BFF]/20 text-[#2563EB] dark:text-[#4DE4E8] font-bold' : 'text-[#0B1424] dark:text-[#F5F7FA] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.05]'} ${hasMeeting ? 'bg-slate-900/[0.05] dark:bg-white/[0.06]' : ''}`}
                                            >
                                                {day}
                                                {hasMeeting && <div className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 bg-[#2563EB] dark:bg-[#4DE4E8] rounded-full"></div>}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-5 rounded-2xl h-64 overflow-y-auto custom-scrollbar">
                                <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] mb-3 uppercase tracking-wider">Upcoming</h3>
                                {scheduledMeetings.length === 0 ? (
                                    <p className="text-[#475569] dark:text-[#A7B0C0] text-xs italic text-center mt-8">No upcoming meetings scheduled.</p>
                                ) : (
                                    <div className="space-y-2">
                                        {scheduledMeetings.map(meeting => (
                                            <div key={meeting.id} className="flex justify-between items-start p-3 bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl group hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.05] transition-colors">
                                                <div className="min-w-0">
                                                    <p className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] truncate">{meeting.title}</p>
                                                    <div className="flex items-center gap-3 mt-1 text-[11px] text-[#475569] dark:text-[#A7B0C0] font-mono-tabular">
                                                        <span className="flex items-center gap-1"><CalendarIcon className="w-3 h-3" />{new Date(meeting.scheduled_at).toLocaleDateString()}</span>
                                                        <span className="flex items-center gap-1"><ClockIcon className="w-3 h-3" />{new Date(meeting.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() => handleDeleteMeeting(meeting.id)}
                                                    className="text-[#475569] dark:text-[#A7B0C0] hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity p-1"
                                                >
                                                    <TrashIcon className="w-4 h-4" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-5 rounded-2xl h-fit">
                            <h3 className="text-sm font-semibold text-[#0B1424] dark:text-[#F5F7FA] mb-4">Add New Meeting</h3>
                            <div className="space-y-3.5">
                                <div>
                                    <label className="block text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider mb-1">Title</label>
                                    <input
                                        type="text"
                                        value={newMeetingTitle}
                                        onChange={(e) => setNewMeetingTitle(e.target.value)}
                                        placeholder="e.g., Q3 Strategy Review"
                                        className="w-full p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider mb-1">Date</label>
                                        <input
                                            type="date"
                                            value={newMeetingDate}
                                            onChange={(e) => setNewMeetingDate(e.target.value)}
                                            className="w-full p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider mb-1">Time</label>
                                        <input
                                            type="time"
                                            value={newMeetingTime}
                                            onChange={(e) => setNewMeetingTime(e.target.value)}
                                            className="w-full p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider mb-1">Link (Optional)</label>
                                    <input
                                        type="text"
                                        value={newMeetingLink}
                                        onChange={(e) => setNewMeetingLink(e.target.value)}
                                        placeholder="Zoom, Teams, or Meet URL"
                                        className="w-full p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none"
                                    />
                                </div>

                                {error && <p className="text-red-500 text-xs">{error}</p>}

                                <button
                                    onClick={handleScheduleMeeting}
                                    disabled={isScheduling}
                                    className="w-full py-2.5 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] disabled:opacity-50 transition-colors text-xs mt-1"
                                >
                                    {isScheduling ? 'Scheduling...' : 'Add to Schedule'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (!transcript) {
        return (
            <div className="flex flex-col items-center h-full animate-fade-in justify-center p-4">
                <div className="text-center mb-6">
                    <div className="w-14 h-14 bg-[#2563EB]/10 dark:bg-[#397BFF]/15 rounded-2xl flex items-center justify-center mx-auto mb-4 text-[#2563EB] dark:text-[#4DE4E8]">
                        <MeetingIcon className="w-7 h-7" />
                    </div>
                    <h1 className="font-brand text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">Meeting Insights</h1>
                    <p className="text-sm text-[#475569] dark:text-[#A7B0C0] mt-1 max-w-lg mx-auto">
                        Automated summarization, action item extraction, and cultural intelligence analysis.
                    </p>
                </div>

                <div className="w-full max-w-xl bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-2xl p-6">
                    <div className="flex justify-center gap-2 bg-slate-900/[0.04] dark:bg-white/[0.04] p-1 rounded-xl mb-6">
                        <button onClick={() => setMode('live')} className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${mode === 'live' ? 'bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA]' : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'}`}>Live Meeting</button>
                        <button onClick={() => setMode('upload')} className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${mode === 'upload' ? 'bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA]' : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'}`}>Upload Transcript</button>
                        <button onClick={() => setMode('schedule')} className="flex-1 py-2 text-xs font-semibold rounded-lg text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors">Schedule</button>
                    </div>

                    {mode === 'live' ? (
                        <div className="space-y-4 animate-fade-in">
                            <div>
                                <label className="block text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider mb-1.5">Meeting Link</label>
                                <div className="relative">
                                    <input
                                        type="url"
                                        value={meetingLink}
                                        onChange={(e) => setMeetingLink(e.target.value)}
                                        placeholder="Paste your Zoom, Teams, or Meet link here..."
                                        className="w-full p-3 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-sm text-[#0B1424] dark:text-[#F5F7FA] placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50 focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none"
                                    />
                                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2 text-[#475569] dark:text-[#A7B0C0]">
                                        <ZoomIcon className="w-4 h-4" />
                                        <TeamsIcon className="w-4 h-4" />
                                    </div>
                                </div>
                            </div>

                            <LanguageSelector label="Generate Summary In" languages={LANGUAGES} value={summaryLang} onChange={setSummaryLang} />

                            <div className="bg-[#2563EB]/[0.06] dark:bg-[#397BFF]/[0.08] p-3.5 rounded-xl text-xs text-[#475569] dark:text-[#A7B0C0]">
                                <strong className="text-[#2563EB] dark:text-[#4DE4E8]">Tip:</strong> Select the meeting window or tab and enable <strong>"Share audio"</strong> when prompted.
                            </div>

                            <button onClick={handleStartLiveTranscription} className="w-full py-3 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-all shadow-lg text-sm">
                                Start Capturing
                            </button>
                            {error && <p className="text-red-500 dark:text-red-400 text-center text-xs bg-red-500/10 p-2 rounded-xl">{error}</p>}
                        </div>
                    ) : (
                        <div className="space-y-4 animate-fade-in">
                            <div>
                                <label className="block text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider mb-1.5">Transcript Content</label>
                                <textarea
                                    value={transcript}
                                    onChange={(e) => setTranscript(e.target.value)}
                                    placeholder="Paste text directly..."
                                    className="w-full p-3 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50 focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none resize-none h-32 custom-scrollbar"
                                />
                            </div>

                            <div className="text-center text-xs text-[#475569] dark:text-[#A7B0C0]">or</div>

                            <label className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl cursor-pointer hover:bg-slate-900/[0.07] dark:hover:bg-white/[0.07] transition-all group">
                                <span className="text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] group-hover:text-[#0B1424] dark:group-hover:text-[#F5F7FA] transition-colors">{fileName ? `Selected: ${fileName}` : "Upload .txt file"}</span>
                                <input type="file" className="hidden" onChange={handleFileChange} accept=".txt" />
                            </label>

                            <LanguageSelector label="Summary Language" languages={LANGUAGES} value={summaryLang} onChange={setSummaryLang} />

                            <button onClick={() => handleGenerate()} disabled={isLoading || !transcript.trim()} className="w-full py-3 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] disabled:opacity-50 disabled:cursor-not-allowed transition-all text-sm">
                                {isLoading ? 'Generating...' : 'Generate Summary'}
                            </button>
                            {error && <p className="text-red-500 dark:text-red-400 text-center text-xs bg-red-500/10 p-2 rounded-xl">{error}</p>}
                        </div>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full animate-fade-in w-full p-4">
            <div className="flex-shrink-0 pb-4 mb-2">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-[#2563EB]/10 dark:bg-[#397BFF]/15 rounded-xl text-[#2563EB] dark:text-[#4DE4E8]">
                            <MeetingIcon className="w-6 h-6" />
                        </div>
                        <div>
                            <h1 className="font-brand text-xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">Meeting Insights</h1>
                            <div className="flex items-center gap-2 mt-0.5 text-xs text-[#475569] dark:text-[#A7B0C0]">
                                {fileName && <span className="truncate max-w-[200px]">{fileName}</span>}
                                {fileName && analysisResult && <span>·</span>}
                                {analysisResult && <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Analyzed</span>}
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        <button onClick={() => handleExport('doc')} className="px-3.5 py-2 text-xs font-semibold bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#0B1424] dark:text-[#F5F7FA] hover:bg-slate-900/[0.08] dark:hover:bg-white/[0.08] rounded-xl transition-colors flex items-center gap-1.5">
                            <DownloadIcon className="w-3.5 h-3.5" /> Export
                        </button>
                        <button onClick={handleReset} className="px-3.5 py-2 text-xs font-semibold bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] rounded-xl transition-colors">New</button>
                    </div>
                </div>

                <div className="mt-4 inline-flex gap-1 bg-slate-900/[0.04] dark:bg-white/[0.04] p-1 rounded-xl">
                    <button
                        onClick={() => setActiveTab('transcript')}
                        className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${activeTab === 'transcript' ? 'bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA]' : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'}`}
                    >
                        Transcript
                    </button>
                    <button
                        onClick={() => setActiveTab('notes')}
                        className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${activeTab === 'notes' ? 'bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA]' : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'}`}
                    >
                        Smart Notes
                    </button>
                    <button
                        onClick={() => setActiveTab('analytics')}
                        className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${activeTab === 'analytics' ? 'bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA]' : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'}`}
                    >
                        Analytics
                    </button>
                </div>
                {error && <p className="text-red-500 text-xs mt-2">{error}</p>}
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
                {activeTab === 'transcript' && (
                    <div className="h-full flex flex-col bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-2xl overflow-hidden">
                        <div className="p-3 bg-slate-900/[0.03] dark:bg-white/[0.03] flex items-center gap-2">
                            <SearchIcon className="w-4 h-4 text-[#475569] dark:text-[#A7B0C0]" />
                            <input
                                type="text"
                                placeholder="Search transcript..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="bg-transparent text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-0 w-full outline-none placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50"
                            />
                        </div>
                        <div className="flex-1 p-5 overflow-y-auto custom-scrollbar whitespace-pre-wrap text-sm text-[#0B1424] dark:text-[#F5F7FA] font-mono leading-relaxed">
                            {searchTerm ? getFilteredTranscript() : transcript}
                        </div>
                    </div>
                )}

                {activeTab === 'notes' && (
                    <div className="h-full overflow-y-auto custom-scrollbar space-y-6 pb-10">
                        {isLoading && !analysisResult ? (
                            <div className="flex flex-col items-center justify-center h-48 gap-3">
                                <div className="w-8 h-8 border-2 border-[#2563EB] dark:border-[#397BFF] border-t-transparent rounded-full animate-spin"></div>
                                <span className="text-xs text-[#2563EB] dark:text-[#4DE4E8] font-semibold">Structuring Notes...</span>
                            </div>
                        ) : analysisResult ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="md:col-span-2 bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl">
                                    <h3 className="text-xs font-semibold text-[#2563EB] dark:text-[#4DE4E8] uppercase tracking-wider mb-3">Executive Summary</h3>
                                    <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA] leading-relaxed">{analysisResult.summary}</p>
                                </div>

                                <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl">
                                    <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] uppercase tracking-wider mb-4 flex items-center gap-2">
                                        <CheckIcon className="w-4 h-4 text-[#2563EB] dark:text-[#4DE4E8]" /> Action Items
                                    </h3>
                                    <div className="space-y-2">
                                        {analysisResult.actionItems.map(renderActionItem)}
                                    </div>
                                </div>

                                <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl">
                                    <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] uppercase tracking-wider mb-4 flex items-center gap-2">
                                        <ThinkingIcon className="w-4 h-4 text-[#2563EB] dark:text-[#397BFF]" /> Key Decisions
                                    </h3>
                                    <ul className="space-y-2.5">
                                        {analysisResult.decisions.map((decision, i) => (
                                            <li key={i} className="flex gap-2.5 text-sm text-[#475569] dark:text-[#A7B0C0]">
                                                <span className="text-[#2563EB] dark:text-[#4DE4E8] font-bold">·</span>
                                                <span>{decision}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            </div>
                        ) : null}
                    </div>
                )}

                {activeTab === 'analytics' && analysisResult && (
                    <div className="h-full overflow-y-auto custom-scrollbar">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="bg-[#2563EB]/[0.06] dark:bg-[#397BFF]/[0.08] p-6 rounded-2xl">
                                <h3 className="text-xs font-semibold text-[#2563EB] dark:text-[#4DE4E8] uppercase tracking-wider mb-3">Cultural Intelligence</h3>
                                <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA] italic leading-relaxed">
                                    "{analysisResult.culturalInsights}"
                                </p>
                            </div>

                            <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl">
                                <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] uppercase tracking-wider mb-4">Meeting Sentiment</h3>
                                <div className="flex items-center gap-4 mb-4">
                                    <div className={`text-2xl font-bold ${
                                        analysisResult.sentiment === 'Positive' ? 'text-emerald-600 dark:text-emerald-400' :
                                        analysisResult.sentiment === 'Negative' ? 'text-red-500 dark:text-red-400' : 'text-amber-500 dark:text-amber-400'
                                    }`}>
                                        {analysisResult.sentiment}
                                    </div>
                                    <div className="flex-1 h-2.5 bg-slate-900/10 dark:bg-white/10 rounded-full overflow-hidden">
                                        <div
                                            className={`h-full rounded-full transition-all duration-1000 ${
                                                analysisResult.sentiment === 'Positive' ? 'bg-emerald-500' :
                                                analysisResult.sentiment === 'Negative' ? 'bg-red-500' : 'bg-amber-500'
                                            }`}
                                            style={{ width: `${analysisResult.sentimentScore}%` }}
                                        ></div>
                                    </div>
                                    <span className="text-xs font-mono-tabular text-[#475569] dark:text-[#A7B0C0]">{analysisResult.sentimentScore}/100</span>
                                </div>
                                <p className="text-xs text-[#475569] dark:text-[#A7B0C0]">
                                    Based on tonal analysis of speaker interactions and vocabulary choice.
                                </p>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default MeetingSummarizer;
