import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Bot,
  Radio,
  RefreshCw,
  PhoneOff,
  Copy,
  Check,
  FileText,
  Users,
  MessageSquare,
  ExternalLink,
  Webhook,
  Activity,
  Send,
  AlertCircle,
  BarChart3,
  Clock,
  Globe,
  Download,
  ArrowUpDown,
} from 'lucide-react';
import { summarizeMeeting } from '../services/geminiService';
import {
  getMeetingAgentConfig,
  getMeetingAnalytics,
  listMeetingBots,
  deployMeetingBot,
  scheduleMeetingBot,
  refreshMeetingBot,
  fetchBotTranscript,
  leaveMeetingBot,
  retryMeetingBotCallback,
} from '../services/meetingAgentService';
import { getWsAuthQueryParams, safeHttpUrl } from '../services/tokenClient';
import { LANGUAGES } from '../constants';
import {
  TeamsIcon,
  ZoomIcon,
  CalendarIcon,
  ClockIcon,
  TrashIcon,
  MicrophoneIcon,
  MeetingIcon,
  CheckIcon,
  DownloadIcon,
  SearchIcon,
  ThinkingIcon,
} from './Icons';
import type {
  MeetingMode,
  User,
  ScheduledMeeting,
  MeetingAnalysisResult,
  ActionItem,
  MeetingAgentConfig,
  MeetingAnalyticsResponse,
  MeetingLanguageSummaryStat,
  MeetingProcessedSessionStat,
  MeetingSessionSpeakerStat,
  MeetingSpeakerLanguageStat,
  MeetingBotRecord,
  MeetingWebhookLog,
  MeetingAgentProvider,
  MeetingStreamingMode,
} from '../types';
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

const PROVIDER_OPTIONS: { id: MeetingAgentProvider; label: string }[] = [
  { id: 'gladia', label: 'Gladia (Default · Multilingual)' },
  { id: 'deepgram', label: 'Deepgram Nova' },
  { id: 'assemblyai', label: 'AssemblyAI' },
  { id: 'speechmatics', label: 'Speechmatics' },
  { id: 'soniox', label: 'Soniox' },
  { id: 'elevenlabs', label: 'ElevenLabs (Streaming Only)' },
];

function formatStatusLabel(status: string): { text: string; toneClass: string } {
  const s = (status || 'unknown').toLowerCase();
  if (s === 'in_call_recording' || s === 'recording_resumed') {
    return { text: 'In Call · Recording', toneClass: 'text-emerald-600 dark:text-emerald-400' };
  }
  if (s === 'completed' || s === 'recording_succeeded') {
    return { text: 'Completed', toneClass: 'text-emerald-600 dark:text-emerald-400' };
  }
  if (s === 'failed' || s === 'recording_failed' || s === 'transcription_failed' || s === 'bot_rejected' || s === 'bot_removed' || s === 'meeting_error') {
    return { text: `Error · ${s.replace(/_/g, ' ')}`, toneClass: 'text-red-600 dark:text-red-400' };
  }
  if (s === 'transcribing' || s === 'awaiting_reconciliation' || s === 'joining_call' || s === 'in_waiting_room') {
    return { text: s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), toneClass: 'text-amber-600 dark:text-amber-400' };
  }
  return { text: s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), toneClass: 'text-[#896A39] dark:text-[#DDBB82]' };
}

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '--:--';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatReadableDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0s';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function isUuid(id?: string): boolean {
  return Boolean(id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));
}

function getLangDisplayName(code?: string): string {
  const norm = String(code || 'en').trim().toLowerCase().split(/[-_]/)[0] || 'en';
  const found = LANGUAGES.find((l) => l.code.toLowerCase() === norm);
  if (found) return found.name;
  const extra: Record<string, string> = {
    en: 'English',
    fr: 'French',
    pt: 'Portuguese',
    es: 'Spanish',
    ar: 'Arabic',
    sw: 'Swahili',
    yo: 'Yoruba',
    zu: 'Zulu',
    xh: 'Xhosa',
    am: 'Amharic',
    ha: 'Hausa',
    ig: 'Igbo',
    so: 'Somali',
    af: 'Afrikaans',
    ln: 'Lingala',
    sn: 'Shona',
    ny: 'Chichewa',
    rw: 'Kinyarwanda',
    tw: 'Twi',
    wo: 'Wolof',
    lg: 'Luganda',
    om: 'Oromo',
  };
  return extra[norm] || norm.toUpperCase();
}

function detectPlatformLabel(url?: string): string {
  const lower = (url || '').toLowerCase();
  if (lower.includes('zoom.us')) return 'ZOOM';
  if (lower.includes('meet.google.com')) return 'MEET';
  if (lower.includes('teams.microsoft.com') || lower.includes('teams.live.com')) return 'TEAMS';
  return 'TRANSCRIPT';
}

function buildSessionStatFromTranscript(params: {
  id: string;
  title: string;
  source: 'agent' | 'live' | 'upload';
  platform?: string;
  status?: string;
  languageCode?: string;
  transcriptText: string;
  createdAt: string;
  meetingUrl?: string;
}): MeetingProcessedSessionStat | null {
  const text = String(params.transcriptText || '').trim();
  if (!text) return null;

  const langCode = String(params.languageCode || 'en').trim().toLowerCase().split(/[-_]/)[0] || 'en';
  const langName = getLangDisplayName(langCode);
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;

  const parsedLines: { speaker: string; text: string; start?: number; words: number }[] = lines.map((line) => {
    const match = line.match(/^(?:\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s*)?([^:]{1,48}):\s+(.+)$/);
    if (match) {
      let startSec: number | undefined;
      if (match[1] !== undefined && match[2] !== undefined) {
        startSec =
          match[3] !== undefined
            ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
            : Number(match[1]) * 60 + Number(match[2]);
      }
      const spoken = match[5].trim();
      return {
        speaker: match[4].trim() || 'Speaker',
        text: spoken,
        start: startSec,
        words: spoken.split(/\s+/).filter(Boolean).length,
      };
    }
    return {
      speaker: 'Primary Speaker',
      text: line,
      words: line.split(/\s+/).filter(Boolean).length,
    };
  });

  const speakerMap = new Map<string, MeetingSessionSpeakerStat>();
  let totalSec = 0;

  parsedLines.forEach((item, idx) => {
    let sec = Math.max(1.5, item.words / 2.4);
    if (
      typeof item.start === 'number' &&
      idx + 1 < parsedLines.length &&
      typeof parsedLines[idx + 1].start === 'number' &&
      (parsedLines[idx + 1].start as number) > item.start
    ) {
      sec = Math.min(180, (parsedLines[idx + 1].start as number) - item.start);
    }

    totalSec += sec;
    const key = `${item.speaker}::${langCode}`;
    const existing = speakerMap.get(key) || {
      speaker: item.speaker,
      languageCode: langCode,
      languageName: langName,
      talkSeconds: 0,
      utterancesCount: 0,
      wordCount: 0,
    };
    existing.talkSeconds += sec;
    existing.utterancesCount += 1;
    existing.wordCount += item.words;
    speakerMap.set(key, existing);
  });

  const speakerBreakdown = Array.from(speakerMap.values())
    .map((s) => ({ ...s, talkSeconds: Math.round(s.talkSeconds) }))
    .sort((a, b) => b.talkSeconds - a.talkSeconds);

  return {
    id: params.id,
    title: params.title || 'Processed Meeting',
    source: params.source,
    platform: params.platform || detectPlatformLabel(params.meetingUrl),
    status: params.status || 'completed',
    primaryLanguageCode: langCode,
    primaryLanguageName: langName,
    languages: [langCode],
    processedSeconds: Math.round(totalSec),
    processedMinutes: Number((totalSec / 60).toFixed(2)),
    speakersCount: new Set(speakerBreakdown.map((s) => s.speaker)).size,
    utterancesCount: parsedLines.length,
    createdAt: params.createdAt,
    meetingUrl: params.meetingUrl,
    transcriptText: text,
    speakerBreakdown,
  };
}

interface StoredSummarySession {
  id: string;
  meeting_link?: string;
  file_name?: string;
  transcript?: string;
  language?: string;
  mode?: string;
  created_at: string;
}

const MeetingSummarizer: React.FC<MeetingSummarizerProps> = ({ currentUser }) => {
  const [mode, setMode] = useState<MeetingMode>('agent');
  const [transcript, setTranscript] = useState('');
  const [meetingLink, setMeetingLink] = useState('');

  const [analysisResult, setAnalysisResult] = useState<MeetingAnalysisResult | null>(null);
  const [activeTab, setActiveTab] = useState<'transcript' | 'notes' | 'analytics'>('transcript');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // Browser live capture state
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [summaryLang, setSummaryLang] = useState('en');
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<string>('');
  const [captureStream, setCaptureStream] = useState<MediaStream | null>(null);

  // Schedule state
  const [scheduledMeetings, setScheduledMeetings] = useState<ScheduledMeeting[]>([]);
  const [newMeetingTitle, setNewMeetingTitle] = useState('');
  const [newMeetingDate, setNewMeetingDate] = useState('');
  const [newMeetingTime, setNewMeetingTime] = useState('');
  const [newMeetingLink, setNewMeetingLink] = useState('');
  const [autoDeployScheduledBot, setAutoDeployScheduledBot] = useState(true);
  const [isScheduling, setIsScheduling] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(new Date());

  // MeetingBaaS v2 Agent state
  const [agentConfig, setAgentConfig] = useState<MeetingAgentConfig | null>(null);
  const [bots, setBots] = useState<MeetingBotRecord[]>([]);
  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const [webhookLogs, setWebhookLogs] = useState<MeetingWebhookLog[]>([]);
  const [botName, setBotName] = useState('Olho Cultural Agent');
  const [sttProvider, setSttProvider] = useState<MeetingAgentProvider>('gladia');
  const [streamingMode, setStreamingMode] = useState<MeetingStreamingMode>('transcription');
  const [sttLanguage, setSttLanguage] = useState('');
  const [customVocab, setCustomVocab] = useState('Olho AI, AfCFTA, Lagos, Swahili');
  const [isDeployingBot, setIsDeployingBot] = useState(false);
  const [isSyncingBots, setIsSyncingBots] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [copiedEndpoint, setCopiedEndpoint] = useState<string | null>(null);
  const [agentSubTab, setAgentSubTab] = useState<'stream' | 'events'>('stream');

  // Summary Analytics Dashboard state
  const [serverAnalytics, setServerAnalytics] = useState<MeetingAnalyticsResponse | null>(null);
  const [savedSummaryRecords, setSavedSummaryRecords] = useState<StoredSummarySession[]>([]);
  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [analyticsLangFilter, setAnalyticsLangFilter] = useState<string>('all');
  const [analyticsSourceFilter, setAnalyticsSourceFilter] = useState<'all' | 'agent' | 'live' | 'upload'>('all');
  const [analyticsSearch, setAnalyticsSearch] = useState('');
  const [analyticsSortBy, setAnalyticsSortBy] = useState<'talkSeconds' | 'utterances' | 'speaker'>('talkSeconds');

  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);

  const selectedBot = useMemo(
    () => bots.find((b) => b.bot_id === selectedBotId) || bots[0] || null,
    [bots, selectedBotId]
  );

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [liveTranscript, selectedBot?.live_utterances?.length, selectedBot?.interim_text]);

  // Initial config + bot sync + live SSE stream subscription
  useEffect(() => {
    let active = true;
    const initAgentInfra = async () => {
      try {
        const [cfg, listRes] = await Promise.all([getMeetingAgentConfig(), listMeetingBots()]);
        if (!active) return;
        setAgentConfig(cfg);
        setBots(listRes.bots);
        setWebhookLogs(listRes.logs);
        setSyncNote(listRes.note || null);
        if (listRes.bots.length > 0 && !selectedBotId) {
          setSelectedBotId(listRes.bots[0].bot_id);
        }
      } catch (err: any) {
        if (active) setSyncNote(err?.message || null);
      }
    };
    initAgentInfra();

    let es: EventSource | null = null;
    getWsAuthQueryParams()
      .then((authQs) => {
        if (!active) return;
        const eventsUrl = authQs ? `/api/meeting-agent/events?${authQs}` : '/api/meeting-agent/events';
        es = new EventSource(eventsUrl);
        es.addEventListener('snapshot', (evt: MessageEvent) => {
          try {
            const payload = JSON.parse(evt.data);
            if (Array.isArray(payload.bots) && payload.bots.length > 0) {
              setBots((prev) => {
                const map = new Map<string, MeetingBotRecord>(prev.map((b) => [b.bot_id, b]));
                payload.bots.forEach((b: MeetingBotRecord) => map.set(b.bot_id, b));
                return Array.from(map.values()).sort(
                  (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
                );
              });
            }
            if (Array.isArray(payload.logs)) {
              setWebhookLogs(payload.logs);
            }
          } catch {
            // ignore parse error
          }
        });

        es.addEventListener('bot-update', (evt: MessageEvent) => {
          try {
            const updated: MeetingBotRecord = JSON.parse(evt.data);
            setBots((prev) => {
              const next = prev.filter((b) => b.bot_id !== updated.bot_id);
              return [updated, ...next].sort(
                (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
              );
            });
          } catch {
            // ignore
          }
        });

        es.addEventListener('meeting-log', (evt: MessageEvent) => {
          try {
            const log: MeetingWebhookLog = JSON.parse(evt.data);
            setWebhookLogs((prev) => [log, ...prev.filter((l) => l.id !== log.id)].slice(0, 60));
          } catch {
            // ignore
          }
        });
      })
      .catch(() => {
        // ignore SSE auth bootstrap failures
      });

    return () => {
      active = false;
      es?.close();
    };
  }, []);

  const localStorageKey = `olho_meeting_analytics_sessions_${currentUser.id}`;

  const loadAnalyticsData = async () => {
    setIsLoadingAnalytics(true);
    setAnalyticsError(null);
    try {
      const [agentAnalyticsRes, supabaseSummaries] = await Promise.all([
        getMeetingAnalytics().catch((err: any) => {
          setAnalyticsError(err?.message || 'Unable to load meeting agent analytics.');
          return null;
        }),
        (async () => {
          if (!isUuid(currentUser.id)) return [] as StoredSummarySession[];
          const { data, error: sbErr } = await supabase
            .from('meeting_summaries')
            .select('id, meeting_link, file_name, transcript, language, mode, created_at')
            .eq('user_id', currentUser.id)
            .order('created_at', { ascending: false })
            .limit(100);
          if (sbErr) return [] as StoredSummarySession[];
          return (data || []).map((row: any) => ({
            id: `sb-${row.id}`,
            meeting_link: row.meeting_link,
            file_name: row.file_name,
            transcript: row.transcript,
            language: row.language,
            mode: row.mode,
            created_at: row.created_at,
          }));
        })(),
      ]);

      if (agentAnalyticsRes) {
        setServerAnalytics(agentAnalyticsRes);
      }

      let localSaved: StoredSummarySession[] = [];
      try {
        const raw = localStorage.getItem(localStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) localSaved = parsed;
        }
      } catch {
        localSaved = [];
      }

      // Merge Supabase records + localStorage records cleanly
      const mergedMap = new Map<string, StoredSummarySession>();
      for (const r of [...supabaseSummaries, ...localSaved]) {
        const dedupeKey = `${(r.file_name || '').trim().toLowerCase()}::${(r.transcript || '').slice(0, 80)}`;
        if (!mergedMap.has(dedupeKey)) {
          mergedMap.set(dedupeKey, r);
        }
      }
      setSavedSummaryRecords(Array.from(mergedMap.values()));
    } finally {
      setIsLoadingAnalytics(false);
    }
  };

  useEffect(() => {
    if (mode === 'schedule') {
      fetchScheduledMeetings();
    } else if (mode === 'analytics') {
      loadAnalyticsData();
    }
  }, [mode]);

  const fetchScheduledMeetings = async () => {
    if (!isUuid(currentUser.id)) {
      setScheduledMeetings([]);
      return;
    }
    setIsLoading(true);
    const { data, error: sbErr } = await supabase
      .from('scheduled_meetings')
      .select('*')
      .eq('user_id', currentUser.id)
      .gte('scheduled_at', new Date().toISOString())
      .order('scheduled_at', { ascending: true });

    if (sbErr) {
      console.error('Error fetching meetings:', sbErr.message || JSON.stringify(sbErr));
    } else {
      setScheduledMeetings(data as ScheduledMeeting[]);
    }
    setIsLoading(false);
  };

  const handleScheduleMeeting = async () => {
    if (!newMeetingTitle || !newMeetingDate || !newMeetingTime) {
      setError('Please fill in the meeting title, date, and time.');
      return;
    }

    setIsScheduling(true);
    setError(null);
    const scheduledAt = new Date(`${newMeetingDate}T${newMeetingTime}`);

    try {
      if (isUuid(currentUser.id)) {
        const { error: insertErr } = await supabase.from('scheduled_meetings').insert({
          user_id: currentUser.id,
          title: newMeetingTitle,
          meeting_link: newMeetingLink,
          scheduled_at: scheduledAt.toISOString(),
        });
        if (insertErr) throw insertErr;
      } else {
        const localSched: ScheduledMeeting = {
          id: Date.now(),
          user_id: currentUser.id,
          title: newMeetingTitle,
          meeting_link: newMeetingLink,
          scheduled_at: scheduledAt.toISOString(),
          created_at: new Date().toISOString(),
        };
        setScheduledMeetings((prev) => [...prev, localSched]);
      }

      if (autoDeployScheduledBot && newMeetingLink.trim()) {
        await scheduleMeetingBot({
          meetingUrl: newMeetingLink.trim(),
          botName: `${newMeetingTitle.trim()} · Olho Agent`,
          joinAt: scheduledAt.toISOString(),
          transcriptionProvider: sttProvider,
        });
      }

      setNewMeetingTitle('');
      setNewMeetingDate('');
      setNewMeetingTime('');
      setNewMeetingLink('');
      fetchScheduledMeetings();
    } catch (err: any) {
      setError(err.message || 'Failed to schedule meeting.');
    } finally {
      setIsScheduling(false);
    }
  };

  const handleDeleteMeeting = async (id: number) => {
    try {
      const { error: delErr } = await supabase.from('scheduled_meetings').delete().eq('id', id);
      if (delErr) throw delErr;
      fetchScheduledMeetings();
    } catch (err: any) {
      console.error('Failed to delete meeting:', err.message || err);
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
      setError('Please upload a valid .txt file.');
    }
  };

  const handleGenerate = async (transcriptOverride?: string, sourceLinkOverride?: string, titleOverride?: string) => {
    const transcriptToUse = transcriptOverride || transcript;
    if (!transcriptToUse.trim()) {
      setError('Transcript cannot be empty.');
      return;
    }
    setIsLoading(true);
    setError(null);
    setAnalysisResult(null);

    try {
      const summaryLangName = LANGUAGES.find((l) => l.code === summaryLang)?.name || 'English';
      const result = await summarizeMeeting(transcriptToUse, sourceLinkOverride || meetingLink, summaryLangName);
      setAnalysisResult(result);
      setActiveTab('notes');

      const resolvedTitle =
        titleOverride ||
        fileName ||
        (mode === 'live' ? 'Live Session' : mode === 'agent' ? 'Meeting Agent Session' : 'Uploaded Transcript');
      const nowIso = new Date().toISOString();

      // Persist locally for instant analytics availability (including demo mode)
      try {
        const existingRaw = localStorage.getItem(localStorageKey);
        const existingList: StoredSummarySession[] = existingRaw ? JSON.parse(existingRaw) : [];
        const newRecord: StoredSummarySession = {
          id: `local-${Date.now()}`,
          meeting_link: sourceLinkOverride || meetingLink,
          file_name: resolvedTitle,
          transcript: transcriptToUse,
          language: summaryLang,
          mode,
          created_at: nowIso,
        };
        const updatedList = [newRecord, ...(Array.isArray(existingList) ? existingList : [])].slice(0, 60);
        localStorage.setItem(localStorageKey, JSON.stringify(updatedList));
        setSavedSummaryRecords(updatedList);
      } catch {
        // Ignore storage quota errors
      }

      if (currentUser && isUuid(currentUser.id)) {
        await supabase.from('meeting_summaries').insert({
          user_id: currentUser.id,
          meeting_link: sourceLinkOverride || meetingLink,
          file_name: resolvedTitle,
          transcript: transcriptToUse,
          summary: result.summary,
          language: summaryLang,
          mode,
          created_at: nowIso,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unknown error occurred.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeployAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingLink.trim()) {
      setError('Enter a Zoom, Google Meet, or Microsoft Teams URL to deploy the agent.');
      return;
    }
    setIsDeployingBot(true);
    setError(null);
    try {
      const { bot } = await deployMeetingBot({
        meetingUrl: meetingLink.trim(),
        botName: botName.trim() || 'Olho Cultural Agent',
        transcriptionProvider: sttProvider,
        transcriptionLanguage: sttLanguage || undefined,
        customVocabulary: customVocab
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        enableSummary: true,
        enableStreaming: streamingMode !== 'none',
        streamingMode,
        enableCallback: true,
        requestedBy: currentUser.email,
      });
      setBots((prev) => [bot, ...prev.filter((b) => b.bot_id !== bot.bot_id)]);
      setSelectedBotId(bot.bot_id);
      setAgentSubTab('stream');
    } catch (err: any) {
      setError(err?.message || 'Failed to deploy MeetingBaaS agent.');
    } finally {
      setIsDeployingBot(false);
    }
  };

  const handleSyncBots = async () => {
    setIsSyncingBots(true);
    setError(null);
    try {
      const res = await listMeetingBots();
      setBots(res.bots);
      setWebhookLogs(res.logs);
      setSyncNote(res.note || null);
    } catch (err: any) {
      setError(err?.message || 'Failed to refresh agents.');
    } finally {
      setIsSyncingBots(false);
    }
  };

  const handleRefreshSingleBot = async (botId: string) => {
    setError(null);
    try {
      const { bot } = await refreshMeetingBot(botId);
      setBots((prev) => [bot, ...prev.filter((b) => b.bot_id !== bot.bot_id)]);
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch bot status.');
    }
  };

  const handleLeaveBot = async (botId: string) => {
    setError(null);
    try {
      const { bot } = await leaveMeetingBot(botId);
      setBots((prev) => [bot, ...prev.filter((b) => b.bot_id !== bot.bot_id)]);
    } catch (err: any) {
      setError(err?.message || 'Failed to send leave signal.');
    }
  };

  const handleAnalyzeBotTranscript = async (bot: MeetingBotRecord) => {
    setError(null);
    setIsLoading(true);
    try {
      const res = await fetchBotTranscript(bot.bot_id);
      const text = res.transcriptText;
      if (!text.trim()) {
        throw new Error('No spoken utterances captured yet.');
      }
      setFileName(`${bot.bot_name} (${bot.platform.toUpperCase()})`);
      setMeetingLink(bot.meeting_url || '');
      setTranscript(text);
      await handleGenerate(text, bot.meeting_url, `${bot.bot_name} (${bot.bot_id.slice(0, 8)})`);
    } catch (err: any) {
      setError(err?.message || 'Transcript not ready yet.');
      setIsLoading(false);
    }
  };

  const handleCopyValue = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedEndpoint(key);
    setTimeout(() => setCopiedEndpoint(null), 1800);
  };

  const cleanupAudio = () => {
    if (captureStream) {
      captureStream.getTracks().forEach((track) => track.stop());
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
      try {
        wsRef.current.close();
      } catch {}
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
        stream.getTracks().forEach((t) => t.stop());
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
      const authQs = await getWsAuthQueryParams();
      const ws = new WebSocket(
        `${wsProto}//${window.location.host}/ws/live-scribe?scope=meeting${authQs ? `&${authQs}` : ''}`
      );
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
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
            setLiveTranscript((prev) => prev + msg.text);
          } else if (msg.type === 'error') {
            setError(msg.message || 'Transcription connection lost.');
            handleStopLiveTranscription();
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        setError('Connection lost. Please restart.');
        handleStopLiveTranscription();
      };

      ws.onclose = () => {
        if (wsRef.current) handleStopLiveTranscription();
      };

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          handleStopLiveTranscription();
        };
      }
    } catch (err: any) {
      cleanupAudio();
      setIsConnecting(false);
      setError(err.message || 'Failed to start transcription.');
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
    analysisResult.decisions.forEach((d) => (content += `- ${d}\n`));
    content += `\n`;
    content += `ACTION ITEMS\n`;
    analysisResult.actionItems.forEach(
      (item) => (content += `[ ] ${item.task} (Owner: ${item.owner}, By: ${item.deadline})\n`)
    );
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
    setMode('agent');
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
    <div key={index} className="flex items-start gap-3 p-3.5 rounded-xl transition-colors">
      <div className="flex-1">
        <div className="flex items-center justify-between gap-2 mb-1">
          <p className="text-sm text-[#171B1C] dark:text-[#F2EFE8] font-medium">{item.task}</p>
          <span
            className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
              item.priority === 'High'
                ? 'text-red-600 dark:text-red-400'
                : item.priority === 'Medium'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {item.priority}
          </span>
        </div>
        <div className="text-xs text-[#5C5447] dark:text-[#B5AEA0] flex items-center gap-2 font-mono-tabular">
          <span>Owner: <strong className="text-[#171B1C] dark:text-[#F2EFE8]">{item.owner}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Due: {item.deadline}</span>
        </div>
      </div>
    </div>
  );

  const getFilteredTranscript = () => {
    if (!searchTerm) return transcript;
    const escaped = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = transcript.split(new RegExp(`(${escaped})`, 'gi'));
    return (
      <span>
        {parts.map((part, i) =>
          part.toLowerCase() === searchTerm.toLowerCase() ? (
            <span key={i} className="text-[#896A39] dark:text-[#DDBB82] font-bold px-1 rounded">
              {part}
            </span>
          ) : (
            part
          )
        )}
      </span>
    );
  };

  if (isTranscribing || isConnecting) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center animate-fade-in p-4">
        {isConnecting ? (
          <>
            <div className="w-12 h-12 border-4 border-[#896A39] dark:border-[#C9A66B] border-t-transparent rounded-full animate-spin mb-4" />
            <h2 className="font-brand text-xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">Establishing Secure Link...</h2>
            <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0] mt-2">{connectionStatus}</p>
            <button onClick={handleStopLiveTranscription} className="mt-6 text-xs text-red-500 hover:text-red-400 font-semibold whitespace-nowrap shrink-0">
              Cancel
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 rounded-full">
                <MicrophoneIcon className="w-5 h-5 text-red-500" />
              </div>
              <h2 className="font-brand text-xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">Live Transcription Active</h2>
            </div>
            <p className="mb-3 text-xs text-[#896A39] dark:text-[#DDBB82] font-semibold">Listening to System Audio</p>
            <div className="w-full max-w-3xl h-96 rounded-2xl p-6 text-left overflow-y-auto font-mono text-xs text-[#171B1C] dark:text-[#F2EFE8] whitespace-pre-wrap relative custom-scrollbar">
              {liveTranscript || <span className="text-[#5C5447] dark:text-[#B5AEA0] italic">Waiting for speech...</span>}
              <div ref={transcriptEndRef} />
            </div>
            <button
              onClick={handleStopLiveTranscription}
              className="mt-6 px-6 py-2.5 bg-red-600 text-white font-semibold rounded-xl hover:bg-red-700 transition-colors flex items-center gap-2 text-sm whitespace-nowrap shrink-0"
            >
              <span className="w-2.5 h-2.5 rounded-sm" />
              Stop & Analyze
            </button>
          </>
        )}
      </div>
    );
  }

  // Aggregated Summary Analytics Dataset (MeetingBaaS Agents + Supabase + Local Processed Transcripts)
  const combinedAnalytics = useMemo(() => {
    const serverSessions = serverAnalytics?.sessions || [];
    const serverSignatures = new Set(
      serverSessions.map((s) => `${(s.meetingUrl || '').trim().toLowerCase()}::${(s.transcriptText || '').slice(0, 80)}`)
    );

    const extraSessions: MeetingProcessedSessionStat[] = [];
    for (const rec of savedSummaryRecords) {
      const sig = `${(rec.meeting_link || '').trim().toLowerCase()}::${(rec.transcript || '').slice(0, 80)}`;
      if (rec.mode === 'agent' && serverSignatures.has(sig)) continue;
      if (
        serverSessions.some(
          (s) =>
            rec.transcript &&
            s.transcriptText &&
            s.transcriptText.slice(0, 80) === rec.transcript.slice(0, 80)
        )
      ) {
        continue;
      }
      const normalizedSource: 'agent' | 'live' | 'upload' =
        rec.mode === 'agent' ? 'agent' : rec.mode === 'live' ? 'live' : 'upload';
      const built = buildSessionStatFromTranscript({
        id: rec.id,
        title: rec.file_name || 'Processed Meeting',
        source: normalizedSource,
        platform: detectPlatformLabel(rec.meeting_link),
        status: 'analyzed',
        languageCode: rec.language || 'en',
        transcriptText: rec.transcript || '',
        createdAt: rec.created_at,
        meetingUrl: rec.meeting_link,
      });
      if (built) extraSessions.push(built);
    }

    const allSessions = [...serverSessions, ...extraSessions].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const availableLanguagesMap = new Map<string, string>();
    for (const s of allSessions) {
      availableLanguagesMap.set(s.primaryLanguageCode, s.primaryLanguageName);
      for (const sp of s.speakerBreakdown) {
        availableLanguagesMap.set(sp.languageCode, sp.languageName);
      }
    }

    const queryLower = analyticsSearch.trim().toLowerCase();
    const filteredSessions = allSessions.filter((s) => {
      if (analyticsSourceFilter !== 'all' && s.source !== analyticsSourceFilter) return false;
      if (
        analyticsLangFilter !== 'all' &&
        s.primaryLanguageCode !== analyticsLangFilter &&
        !s.languages.includes(analyticsLangFilter) &&
        !s.speakerBreakdown.some((sp) => sp.languageCode === analyticsLangFilter)
      ) {
        return false;
      }
      if (queryLower) {
        const titleMatch = s.title.toLowerCase().includes(queryLower);
        const speakerMatch = s.speakerBreakdown.some((sp) => sp.speaker.toLowerCase().includes(queryLower));
        const langMatch = s.primaryLanguageName.toLowerCase().includes(queryLower);
        if (!titleMatch && !speakerMatch && !langMatch) return false;
      }
      return true;
    });

    const langAgg = new Map<
      string,
      {
        languageCode: string;
        languageName: string;
        meetingsCount: number;
        processedSeconds: number;
        utterancesCount: number;
        speakers: Set<string>;
      }
    >();
    const speakerLangAgg = new Map<
      string,
      {
        speaker: string;
        languageCode: string;
        languageName: string;
        talkSeconds: number;
        utterancesCount: number;
        wordCount: number;
      }
    >();
    const uniqueSpeakers = new Set<string>();
    let totalSeconds = 0;

    for (const s of filteredSessions) {
      if (s.speakerBreakdown.length === 0) {
        if (analyticsLangFilter === 'all' || s.primaryLanguageCode === analyticsLangFilter) {
          totalSeconds += s.processedSeconds;
          const lEntry = langAgg.get(s.primaryLanguageCode) || {
            languageCode: s.primaryLanguageCode,
            languageName: s.primaryLanguageName,
            meetingsCount: 0,
            processedSeconds: 0,
            utterancesCount: 0,
            speakers: new Set<string>(),
          };
          lEntry.meetingsCount += 1;
          lEntry.processedSeconds += s.processedSeconds;
          lEntry.utterancesCount += s.utterancesCount;
          langAgg.set(s.primaryLanguageCode, lEntry);
        }
        continue;
      }

      const seenLangsInSession = new Set<string>();
      for (const sp of s.speakerBreakdown) {
        if (analyticsLangFilter !== 'all' && sp.languageCode !== analyticsLangFilter) continue;
        if (queryLower && !sp.speaker.toLowerCase().includes(queryLower) && !s.title.toLowerCase().includes(queryLower)) {
          continue;
        }
        totalSeconds += sp.talkSeconds;
        uniqueSpeakers.add(sp.speaker);

        const lEntry = langAgg.get(sp.languageCode) || {
          languageCode: sp.languageCode,
          languageName: sp.languageName,
          meetingsCount: 0,
          processedSeconds: 0,
          utterancesCount: 0,
          speakers: new Set<string>(),
        };
        if (!seenLangsInSession.has(sp.languageCode)) {
          lEntry.meetingsCount += 1;
          seenLangsInSession.add(sp.languageCode);
        }
        lEntry.processedSeconds += sp.talkSeconds;
        lEntry.utterancesCount += sp.utterancesCount;
        lEntry.speakers.add(sp.speaker);
        langAgg.set(sp.languageCode, lEntry);

        const spKey = `${sp.speaker}::${sp.languageCode}`;
        const spEntry = speakerLangAgg.get(spKey) || {
          speaker: sp.speaker,
          languageCode: sp.languageCode,
          languageName: sp.languageName,
          talkSeconds: 0,
          utterancesCount: 0,
          wordCount: 0,
        };
        spEntry.talkSeconds += sp.talkSeconds;
        spEntry.utterancesCount += sp.utterancesCount;
        spEntry.wordCount += sp.wordCount;
        speakerLangAgg.set(spKey, spEntry);
      }
    }

    const byLanguage: MeetingLanguageSummaryStat[] = Array.from(langAgg.values())
      .map((l) => ({
        languageCode: l.languageCode,
        languageName: l.languageName,
        meetingsCount: l.meetingsCount,
        processedSeconds: Math.round(l.processedSeconds),
        processedMinutes: Number((l.processedSeconds / 60).toFixed(2)),
        sharePercent: totalSeconds > 0 ? Number(((l.processedSeconds / totalSeconds) * 100).toFixed(1)) : 0,
        utterancesCount: l.utterancesCount,
        speakersCount: l.speakers.size,
      }))
      .sort((a, b) => b.processedSeconds - a.processedSeconds);

    const bySpeakerAcrossLanguages: MeetingSpeakerLanguageStat[] = Array.from(speakerLangAgg.values())
      .map((sp) => ({
        speaker: sp.speaker,
        languageCode: sp.languageCode,
        languageName: sp.languageName,
        talkSeconds: Math.round(sp.talkSeconds),
        talkMinutes: Number((sp.talkSeconds / 60).toFixed(2)),
        utterancesCount: sp.utterancesCount,
        wordCount: sp.wordCount,
        sharePercent: totalSeconds > 0 ? Number(((sp.talkSeconds / totalSeconds) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => {
        if (analyticsSortBy === 'utterances') return b.utterancesCount - a.utterancesCount;
        if (analyticsSortBy === 'speaker') return a.speaker.localeCompare(b.speaker);
        return b.talkSeconds - a.talkSeconds;
      });

    return {
      totalSeconds: Math.round(totalSeconds),
      totalMinutes: Number((totalSeconds / 60).toFixed(1)),
      totalMeetings: filteredSessions.length,
      totalLanguages: byLanguage.length,
      totalSpeakers: uniqueSpeakers.size,
      byLanguage,
      bySpeakerAcrossLanguages,
      sessions: filteredSessions,
      availableLanguages: Array.from(availableLanguagesMap.entries()).map(([code, name]) => ({ code, name })),
    };
  }, [
    serverAnalytics,
    savedSummaryRecords,
    analyticsLangFilter,
    analyticsSourceFilter,
    analyticsSearch,
    analyticsSortBy,
  ]);

  const activeSessionSpeakerAnalytics = useMemo(() => {
    if (!transcript.trim()) return null;
    return buildSessionStatFromTranscript({
      id: 'active-session',
      title: fileName || 'Current Session',
      source: mode === 'live' ? 'live' : mode === 'upload' ? 'upload' : 'agent',
      languageCode: summaryLang,
      transcriptText: transcript,
      createdAt: new Date().toISOString(),
      meetingUrl: meetingLink,
    });
  }, [transcript, fileName, mode, summaryLang, meetingLink]);

  const handleExportAnalyticsCsv = () => {
    const rows = [
      ['Section', 'Name / Speaker', 'Language', 'Language Code', 'Duration (Minutes)', 'Duration (Seconds)', 'Utterances', 'Share (%)'].join(','),
      ...combinedAnalytics.byLanguage.map((l) =>
        [
          'Language Summary',
          `"${l.languageName.replace(/"/g, '""')}"`,
          `"${l.languageName.replace(/"/g, '""')}"`,
          l.languageCode,
          l.processedMinutes,
          l.processedSeconds,
          l.utterancesCount,
          l.sharePercent,
        ].join(',')
      ),
      ...combinedAnalytics.bySpeakerAcrossLanguages.map((sp) =>
        [
          'Speaker Talk Time',
          `"${sp.speaker.replace(/"/g, '""')}"`,
          `"${sp.languageName.replace(/"/g, '""')}"`,
          sp.languageCode,
          sp.talkMinutes,
          sp.talkSeconds,
          sp.utterancesCount,
          sp.sharePercent,
        ].join(',')
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olho_meeting_analytics_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Mode Switcher Bar shared cleanly across workspace
  const renderModeBar = () => (
    <div className="flex items-center gap-1 p-1 rounded-xl overflow-x-auto max-w-full">
      <button
        onClick={() => { setMode('agent'); setError(null); }}
        className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
          mode === 'agent'
            ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
            : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
        }`}
      >
        Meeting Agent
      </button>
      <button
        onClick={() => { setMode('analytics'); setError(null); }}
        className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
          mode === 'analytics'
            ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
            : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
        }`}
      >
        <BarChart3 className="w-3.5 h-3.5" />
        <span>Analytics Dashboard</span>
      </button>
      <button
        onClick={() => { setMode('live'); setError(null); }}
        className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
          mode === 'live'
            ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
            : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
        }`}
      >
        Browser Capture
      </button>
      <button
        onClick={() => { setMode('upload'); setError(null); }}
        className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
          mode === 'upload'
            ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
            : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
        }`}
      >
        Upload Transcript
      </button>
      <button
        onClick={() => { setMode('schedule'); setError(null); }}
        className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
          mode === 'schedule'
            ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
            : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
        }`}
      >
        Schedule & Auto-Join
      </button>
    </div>
  );

  if (mode === 'schedule' && !transcript) {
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
      <div className="flex flex-col h-full animate-fade-in p-4 lg:p-6">
        <div className="flex-shrink-0 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
          <div>
            <h1 className="font-brand text-2xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">Meeting Scheduler</h1>
            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-1">
              Schedule upcoming sessions with automatic MeetingBaaS agent join and transcription.
            </p>
          </div>
          {renderModeBar()}
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-5xl mx-auto">
            <div className="space-y-4">
              <div className="p-5 rounded-2xl">
                <div className="flex justify-between items-center mb-4">
                  <button onClick={() => changeMonth(-1)} className="text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] px-2">
                    &lt;
                  </button>
                  <h3 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                    {currentMonth.toLocaleDateString('default', { month: 'long', year: 'numeric' })}
                  </h3>
                  <button onClick={() => changeMonth(1)} className="text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] px-2">
                    &gt;
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-xs font-mono-tabular">
                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
                    <div key={day} className="text-[#5C5447] dark:text-[#B5AEA0] font-semibold py-1">
                      {day}
                    </div>
                  ))}
                  {blanks.map((i) => (
                    <div key={`blank-${i}`} className="py-1" />
                  ))}
                  {days.map((day) => {
                    const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day);
                    const dateStr = date.toDateString();
                    const hasMeeting = meetingsByDate[dateStr];
                    const isToday = new Date().toDateString() === dateStr;

                    return (
                      <div
                        key={day}
                        className={`py-1.5 rounded-lg relative cursor-default ${
                          isToday
                            ? 'text-[#896A39] dark:text-[#DDBB82] font-bold'
                            : 'text-[#171B1C] dark:text-[#F2EFE8]'
                        } ${hasMeeting ? '' : ''}`}
                      >
                        {day}
                        {hasMeeting && <div className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 bg-[#896A39] dark:bg-[#C9A66B] rounded-full" />}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-5 rounded-2xl h-64 overflow-y-auto custom-scrollbar">
                <h3 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-3">Upcoming Sessions</h3>
                {scheduledMeetings.length === 0 ? (
                  <p className="text-[#5C5447] dark:text-[#B5AEA0] text-xs italic text-center mt-8">No upcoming meetings scheduled.</p>
                ) : (
                  <div className="space-y-2">
                    {scheduledMeetings.map((meeting) => (
                      <div
                        key={meeting.id}
                        className="flex justify-between items-start p-3 rounded-xl group transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] truncate">{meeting.title}</p>
                          <div className="flex items-center gap-3 mt-1 text-[11px] text-[#5C5447] dark:text-[#B5AEA0] font-mono-tabular">
                            <span className="flex items-center gap-1">
                              <CalendarIcon className="w-3 h-3" />
                              {new Date(meeting.scheduled_at).toLocaleDateString()}
                            </span>
                            <span className="flex items-center gap-1">
                              <ClockIcon className="w-3 h-3" />
                              {new Date(meeting.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        </div>
                        <button
                          onClick={() => handleDeleteMeeting(meeting.id)}
                          className="text-[#5C5447] dark:text-[#B5AEA0] hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity p-1"
                        >
                          <TrashIcon className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-5 rounded-2xl h-fit">
              <h3 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-4">Schedule Meeting & Agent</h3>
              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] mb-1">Meeting Title</label>
                  <input
                    type="text"
                    value={newMeetingTitle}
                    onChange={(e) => setNewMeetingTitle(e.target.value)}
                    placeholder="e.g., West Africa Q3 Expansion Review"
                    className="w-full p-2.5 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] mb-1">Date</label>
                    <input
                      type="date"
                      value={newMeetingDate}
                      onChange={(e) => setNewMeetingDate(e.target.value)}
                      className="w-full p-2.5 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] mb-1">Time</label>
                    <input
                      type="time"
                      value={newMeetingTime}
                      onChange={(e) => setNewMeetingTime(e.target.value)}
                      className="w-full p-2.5 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] mb-1">Meeting Link (Zoom, Meet, Teams)</label>
                  <input
                    type="url"
                    value={newMeetingLink}
                    onChange={(e) => setNewMeetingLink(e.target.value)}
                    placeholder="https://meet.google.com/..."
                    className="w-full p-2.5 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none"
                  />
                </div>
                <label className="flex items-center gap-2.5 text-xs text-[#5C5447] dark:text-[#B5AEA0] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={autoDeployScheduledBot}
                    onChange={(e) => setAutoDeployScheduledBot(e.target.checked)}
                    className="rounded accent-[#896A39] dark:accent-[#C9A66B]"
                  />
                  <span>Auto-deploy MeetingBaaS agent to join at scheduled time</span>
                </label>

                {error && <p className="text-red-500 text-xs">{error}</p>}

                <button
                  onClick={handleScheduleMeeting}
                  disabled={isScheduling}
                  className="w-full py-2.5 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] font-semibold rounded-xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-50 transition-colors text-xs mt-1 whitespace-nowrap shrink-0"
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
      <div className="flex flex-col h-full animate-fade-in p-4 lg:p-6 overflow-y-auto custom-scrollbar">
        {/* Top bar header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 mb-6 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center text-[#896A39] dark:text-[#DDBB82]">
              <MeetingIcon className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-brand text-xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">Meeting Insights</h1>
              <div className="flex items-center gap-2 text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                <span>Autonomous Meeting Agent</span>
                <span aria-hidden="true">·</span>
                <span>Live Transcription & Streaming</span>
                <span aria-hidden="true">·</span>
                <span>Cultural Analysis</span>
              </div>
            </div>
          </div>
          {renderModeBar()}
        </div>

        {mode === 'agent' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1 min-h-0">
            {/* Left column: Agent deployment form + Active/Recent sessions */}
            <div className="lg:col-span-5 space-y-5 flex flex-col min-h-0">
              <form
                onSubmit={handleDeployAgent}
                className="rounded-2xl p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bot className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                    <h2 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Deploy Meeting Agent</h2>
                  </div>
                  <span className="text-xs font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                    {agentConfig?.configured ? 'Agent Key Active' : 'Key Missing'}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] mb-1">Meeting Link</label>
                  <div className="relative">
                    <input
                      type="url"
                      value={meetingLink}
                      onChange={(e) => setMeetingLink(e.target.value)}
                      placeholder="https://meet.google.com/abc-defg-hij or Zoom / Teams"
                      className="w-full p-2.5 pr-16 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-[#5C5447] dark:text-[#B5AEA0]">
                      <ZoomIcon className="w-3.5 h-3.5" />
                      <TeamsIcon className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] mb-1">Agent Name</label>
                    <input
                      type="text"
                      value={botName}
                      onChange={(e) => setBotName(e.target.value)}
                      placeholder="Olho Cultural Agent"
                      className="w-full p-2.5 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] mb-1">STT Provider</label>
                    <select
                      value={sttProvider}
                      onChange={(e) => setSttProvider(e.target.value as MeetingAgentProvider)}
                      className="w-full p-2.5 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none"
                    >
                      {PROVIDER_OPTIONS.map((p) => (
                        <option key={p.id} value={p.id} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] mb-1">Streaming Mode</label>
                    <select
                      value={streamingMode}
                      onChange={(e) => setStreamingMode(e.target.value as MeetingStreamingMode)}
                      className="w-full p-2.5 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none"
                    >
                      <option value="transcription" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Managed Live Transcript (WS)</option>
                      <option value="audio" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">16kHz PCM Audio + Gemini Scribe</option>
                      <option value="none" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Post-Call Batch Transcription</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] mb-1">Spoken Language Hint</label>
                    <select
                      value={sttLanguage}
                      onChange={(e) => setSttLanguage(e.target.value)}
                      className="w-full p-2.5 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none"
                    >
                      <option value="" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Auto-Detect Language</option>
                      <option value="en" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">English (en)</option>
                      <option value="fr" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">French (fr)</option>
                      <option value="pt" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Portuguese (pt)</option>
                      <option value="es" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Spanish (es)</option>
                      <option value="ar" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Arabic (ar)</option>
                      <option value="sw" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Swahili (sw)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] mb-1">
                      Custom Vocabulary
                    </label>
                    <input
                      type="text"
                      value={customVocab}
                      onChange={(e) => setCustomVocab(e.target.value)}
                      placeholder="AfCFTA, M-Pesa, Olho AI"
                      className="w-full p-2.5 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none"
                    />
                  </div>
                  <LanguageSelector label="Generate Summary In" languages={LANGUAGES} value={summaryLang} onChange={setSummaryLang} />
                </div>

                {error && (
                  <div className="flex items-start gap-2 text-xs text-red-600 dark:text-red-400 p-2.5 rounded-xl">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isDeployingBot || !agentConfig?.configured}
                  className="w-full py-2.5 px-4 bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-50 text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isDeployingBot ? 'Dispatching Agent...' : 'Deploy Meeting Agent'}</span>
                </button>
              </form>

              {/* Active & Recent Agent Sessions */}
              <div className="rounded-2xl p-5 flex-1 min-h-[260px] flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Agent Sessions</h3>
                    {syncNote && <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">{syncNote}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={handleSyncBots}
                    disabled={isSyncingBots}
                    className="px-2.5 py-1.5 text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncingBots ? 'animate-spin' : ''}`} />
                    <span>Sync</span>
                  </button>
                </div>

                {bots.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4">
                    <Bot className="w-7 h-7 text-[#5C5447]/60 dark:text-[#B5AEA0]/60 mb-2" />
                    <p className="text-xs font-medium text-[#171B1C] dark:text-[#F2EFE8]">No active or recorded agent runs</p>
                    <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-1 max-w-xs">
                      Paste a Zoom, Google Meet, or Microsoft Teams URL above to join automatically, stream live utterances, and extract cultural insights.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 overflow-y-auto custom-scrollbar pr-1">
                    {bots.map((bot) => {
                      const statusMeta = formatStatusLabel(bot.status);
                      const isSelected = selectedBot?.bot_id === bot.bot_id;
                      const isActiveCall = !['completed', 'failed', 'call_ended', 'api_request_stop'].includes(
                        (bot.status || '').toLowerCase()
                      );

                      return (
                        <div
                          key={bot.bot_id}
                          onClick={() => setSelectedBotId(bot.bot_id)}
                          className={`p-3 rounded-xl cursor-pointer transition-colors ${
                            isSelected
                              ? 'text-[#896A39] dark:text-[#DDBB82]'
                              : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] truncate">{bot.bot_name}</p>
                              <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-1 font-mono-tabular">
                                <span className={`font-semibold ${statusMeta.toneClass}`}>{statusMeta.text}</span>
                                <span aria-hidden="true">·</span>
                                <span>{bot.platform.toUpperCase()}</span>
                                <span aria-hidden="true">·</span>
                                <span>{bot.transcription_provider}</span>
                                {bot.duration_seconds ? (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{formatDuration(bot.duration_seconds)}</span>
                                  </>
                                ) : null}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => handleRefreshSingleBot(bot.bot_id)}
                                title="Refresh Bot Status"
                                className="p-1.5 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] rounded-lg"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                              {isActiveCall && (
                                <button
                                  type="button"
                                  onClick={() => handleLeaveBot(bot.bot_id)}
                                  title="Instruct Bot to Leave"
                                  className="p-1.5 text-red-500 rounded-lg"
                                >
                                  <PhoneOff className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right column: Live Streaming Feed, Speakers, Chat, Artifacts & Webhook Telemetry */}
            <div className="lg:col-span-7 rounded-2xl p-5 flex flex-col min-h-[460px]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAgentSubTab('stream')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                      agentSubTab === 'stream'
                        ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                        : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                    }`}
                  >
                    <Radio className="w-3.5 h-3.5" />
                    <span>Live Stream & Transcript</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAgentSubTab('events')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                      agentSubTab === 'events'
                        ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                        : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                    }`}
                  >
                    <Webhook className="w-3.5 h-3.5" />
                    <span>Webhooks & Endpoints</span>
                  </button>
                </div>

                {selectedBot && agentSubTab === 'stream' && (
                  <button
                    type="button"
                    onClick={() => handleAnalyzeBotTranscript(selectedBot)}
                    disabled={isLoading}
                    className="px-3.5 py-1.5 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-xs font-semibold rounded-lg disabled:opacity-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{isLoading ? 'Analyzing...' : 'Load Transcript & Analyze'}</span>
                  </button>
                )}
              </div>

              {agentSubTab === 'stream' ? (
                selectedBot ? (
                  <div className="flex-1 flex flex-col min-h-0 space-y-4">
                    {/* Selected Bot Metadata Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C5447] dark:text-[#B5AEA0] font-mono-tabular">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">{selectedBot.bot_name}</span>
                        <span aria-hidden="true">·</span>
                        <span>ID {selectedBot.bot_id.slice(0, 8)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={formatStatusLabel(selectedBot.status).toneClass}>
                          {formatStatusLabel(selectedBot.status).text}
                        </span>
                        {selectedBot.stream_session_active && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              WebSocket Live
                            </span>
                          </>
                        )}
                      </div>
                      {selectedBot.status === 'failed' && (
                        <button
                          type="button"
                          onClick={() => retryMeetingBotCallback(selectedBot.bot_id)}
                          className="text-xs text-[#896A39] dark:text-[#DDBB82] hover:underline font-sans whitespace-nowrap shrink-0"
                        >
                          Retry Callback
                        </button>
                      )}
                    </div>

                    {/* Active Speakers Strip */}
                    {selectedBot.speakers && selectedBot.speakers.length > 0 && (
                      <div className="flex items-center gap-2 flex-wrap py-2 text-xs">
                        <span className="flex items-center gap-1 text-[#5C5447] dark:text-[#B5AEA0] font-medium">
                          <Users className="w-3.5 h-3.5" /> Speakers:
                        </span>
                        {selectedBot.speakers.map((sp, idx) => (
                          <span
                            key={`${sp.name}-${idx}`}
                            className={`font-medium ${
                              sp.isSpeaking
                                ? 'text-[#896A39] dark:text-[#DDBB82]'
                                : 'text-[#5C5447] dark:text-[#B5AEA0]'
                            }`}
                          >
                            {sp.name}
                            {sp.isSpeaking ? ' (Speaking)' : ''}
                            {idx < selectedBot.speakers.length - 1 ? ' ·' : ''}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Live Diarized Utterances Feed */}
                    <div className="flex-1 min-h-[220px] rounded-xl p-4 overflow-y-auto custom-scrollbar space-y-2.5">
                      {selectedBot.live_utterances.length === 0 && !selectedBot.transcript_text && !selectedBot.interim_text ? (
                        <div className="h-full flex flex-col items-center justify-center text-center py-8">
                          <Activity className="w-6 h-6 text-[#5C5447]/50 dark:text-[#B5AEA0]/50 mb-2" />
                          <p className="text-xs font-medium text-[#171B1C] dark:text-[#F2EFE8]">
                            Waiting for live speech segments or post-call artifacts
                          </p>
                          <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-1 max-w-sm">
                            Once the bot is admitted to the call, speaker-labelled utterances stream here in real time.
                          </p>
                        </div>
                      ) : selectedBot.live_utterances.length > 0 ? (
                        <>
                          {selectedBot.live_utterances.map((u, idx) => (
                            <div key={idx} className="text-xs leading-relaxed">
                              <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                                <span className="font-semibold text-[#896A39] dark:text-[#DDBB82] font-sans">{u.speaker}</span>
                                {typeof u.start === 'number' && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{formatDuration(u.start)}</span>
                                  </>
                                )}
                                {typeof u.confidence === 'number' && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{Math.round(u.confidence * 100)}%</span>
                                  </>
                                )}
                              </div>
                              <p className="text-[#171B1C] dark:text-[#F2EFE8] mt-0.5">{u.text}</p>
                            </div>
                          ))}
                          {selectedBot.interim_text && (
                            <div className="text-xs italic text-[#5C5447] dark:text-[#B5AEA0] pt-1">
                              {selectedBot.interim_text}
                            </div>
                          )}
                          <div ref={transcriptEndRef} />
                        </>
                      ) : (
                        <pre className="whitespace-pre-wrap text-xs font-mono text-[#171B1C] dark:text-[#F2EFE8]">
                          {selectedBot.transcript_text}
                        </pre>
                      )}
                    </div>

                    {/* In-Call Chat Messages & Recorded Artifacts */}
                    {(selectedBot.chat_messages.length > 0 || Object.values(selectedBot.artifacts).some(Boolean)) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        {selectedBot.chat_messages.length > 0 && (
                          <div className="rounded-xl p-3 max-h-36 overflow-y-auto custom-scrollbar">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">
                              <MessageSquare className="w-3.5 h-3.5 text-[#896A39] dark:text-[#DDBB82]" />
                              <span>Meeting Chat ({selectedBot.chat_messages.length})</span>
                            </div>
                            <div className="space-y-1.5">
                              {selectedBot.chat_messages.map((m) => (
                                <p key={m.message_id} className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">
                                  <strong className="text-[#171B1C] dark:text-[#F2EFE8]">{m.sender_name}:</strong> {m.text}
                                </p>
                              ))}
                            </div>
                          </div>
                        )}

                        {Object.values(selectedBot.artifacts).some(Boolean) && (
                          <div className="rounded-xl p-3">
                            <p className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">Presigned Artifacts (4h TTL)</p>
                            <div className="flex flex-wrap gap-2 text-xs">
                              {safeHttpUrl(selectedBot.artifacts.mp4) && (
                                <a
                                  href={safeHttpUrl(selectedBot.artifacts.mp4)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[#896A39] dark:text-[#DDBB82] hover:underline"
                                >
                                  <span>Video MP4</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              {safeHttpUrl(selectedBot.artifacts.audio) && (
                                <a
                                  href={safeHttpUrl(selectedBot.artifacts.audio)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[#896A39] dark:text-[#DDBB82] hover:underline"
                                >
                                  <span>Audio</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              {safeHttpUrl(selectedBot.artifacts.transcription) && (
                                <a
                                  href={safeHttpUrl(selectedBot.artifacts.transcription)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[#896A39] dark:text-[#DDBB82] hover:underline"
                                >
                                  <span>Transcript JSON</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              {safeHttpUrl(selectedBot.artifacts.diarization) && (
                                <a
                                  href={safeHttpUrl(selectedBot.artifacts.diarization)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[#896A39] dark:text-[#DDBB82] hover:underline"
                                >
                                  <span>Diarization</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4">
                    <Radio className="w-7 h-7 text-[#5C5447]/50 dark:text-[#B5AEA0]/50 mb-2" />
                    <p className="text-sm font-medium text-[#171B1C] dark:text-[#F2EFE8]">No Agent Selected</p>
                    <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-1 max-w-sm">
                      Deploy a MeetingBaaS v2 agent on the left or click Sync to inspect live streaming transcripts, speaker states, and presigned artifacts.
                    </p>
                  </div>
                )
              ) : (
                <div className="flex-1 flex flex-col min-h-0 space-y-4">
                  {/* Infrastructure Endpoints */}
                  <div className="space-y-2.5 rounded-xl p-4">
                    <p className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">MeetingBaaS v2 Infrastructure Endpoints</p>
                    {[
                      { key: 'webhook', label: 'Account Webhook (SVIX)', val: agentConfig?.webhookEndpoint || '' },
                      { key: 'callback', label: 'Per-Bot Callback (x-mb-secret)', val: agentConfig?.callbackEndpoint || '' },
                      { key: 'ws', label: 'Real-Time Streaming (WSS)', val: agentConfig?.streamWsEndpoint || '' },
                    ].map((row) => (
                      <div key={row.key} className="flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <span className="text-[#5C5447] dark:text-[#B5AEA0] block text-[11px]">{row.label}</span>
                          <code className="font-mono text-[11px] text-[#171B1C] dark:text-[#F2EFE8] truncate block">
                            {row.val}
                          </code>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyValue(row.key, row.val)}
                          className="px-2.5 py-1 rounded-lg text-[11px] text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          {copiedEndpoint === row.key ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedEndpoint === row.key ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Live Webhook & Stream Log Table */}
                  <div className="flex-1 min-h-[200px] rounded-xl overflow-hidden flex flex-col">
                    <div className="px-4 py-2.5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Incoming Webhook & Stream Events</span>
                      <span className="text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">{webhookLogs.length} events</span>
                    </div>
                    <div className="flex-1 overflow-y-auto custom-scrollbar">
                      {webhookLogs.length === 0 ? (
                        <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] text-center py-8">
                          No webhook or streaming events recorded in this server session yet.
                        </p>
                      ) : (
                        webhookLogs.map((log) => (
                          <div key={log.id} className="px-4 py-2.5 text-xs flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 font-mono-tabular">
                                <span className="font-semibold text-[#896A39] dark:text-[#DDBB82]">{log.event}</span>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#5C5447] dark:text-[#B5AEA0]">{log.source}</span>
                                {log.bot_id && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[#5C5447] dark:text-[#B5AEA0]">{log.bot_id.slice(0, 8)}</span>
                                  </>
                                )}
                              </div>
                              <p className="text-[#171B1C] dark:text-[#F2EFE8] mt-0.5 truncate">{log.summary}</p>
                            </div>
                            <span className="text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] whitespace-nowrap shrink-0">
                              {new Date(log.received_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {mode === 'live' && (
          <div className="max-w-xl w-full mx-auto rounded-2xl p-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] mb-1.5">Meeting Link (Optional Reference)</label>
              <div className="relative">
                <input
                  type="url"
                  value={meetingLink}
                  onChange={(e) => setMeetingLink(e.target.value)}
                  placeholder="Paste your Zoom, Teams, or Meet link here..."
                  className="w-full p-3 rounded-xl text-sm text-[#171B1C] dark:text-[#F2EFE8] placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50 focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none"
                />
                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2 text-[#5C5447] dark:text-[#B5AEA0]">
                  <ZoomIcon className="w-4 h-4" />
                  <TeamsIcon className="w-4 h-4" />
                </div>
              </div>
            </div>

            <LanguageSelector label="Generate Summary In" languages={LANGUAGES} value={summaryLang} onChange={setSummaryLang} />

            <div className="p-3.5 rounded-xl text-xs text-[#5C5447] dark:text-[#B5AEA0]">
              <strong className="text-[#896A39] dark:text-[#DDBB82]">Browser Audio Capture:</strong> Select the meeting window or browser tab and enable{' '}
              <strong>"Share audio"</strong> when prompted.
            </div>

            <button
              onClick={handleStartLiveTranscription}
              className="w-full py-3 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] font-semibold rounded-xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-all text-sm whitespace-nowrap shrink-0"
            >
              Start Browser Audio Capture
            </button>
            {error && <p className="text-red-500 dark:text-red-400 text-center text-xs p-2 rounded-xl">{error}</p>}
          </div>
        )}

        {mode === 'upload' && (
          <div className="max-w-xl w-full mx-auto rounded-2xl p-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] mb-1.5">Transcript Content</label>
              <textarea
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder="Paste meeting transcript text directly..."
                className="w-full p-3 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50 focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none resize-none h-36 custom-scrollbar"
              />
            </div>

            <div className="text-center text-xs text-[#5C5447] dark:text-[#B5AEA0]">or</div>

            <label className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl cursor-pointer transition-all group">
              <span className="text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0] group-hover:text-[#171B1C] dark:group-hover:text-[#F2EFE8] transition-colors">
                {fileName ? `Selected: ${fileName}` : 'Upload .txt file'}
              </span>
              <input type="file" className="hidden" onChange={handleFileChange} accept=".txt" />
            </label>

            <LanguageSelector label="Summary Language" languages={LANGUAGES} value={summaryLang} onChange={setSummaryLang} />

            <button
              onClick={() => handleGenerate()}
              disabled={isLoading || !transcript.trim()}
              className="w-full py-3 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] font-semibold rounded-xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-50 disabled:cursor-not-allowed transition-all text-sm whitespace-nowrap shrink-0"
            >
              {isLoading ? 'Generating...' : 'Generate Summary'}
            </button>
            {error && <p className="text-red-500 dark:text-red-400 text-center text-xs p-2 rounded-xl">{error}</p>}
          </div>
        )}

        {mode === 'analytics' && (
          <div className="space-y-5 pb-8">
            {/* Filter & Export Controls */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-2xl p-4">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <SearchIcon className="w-3.5 h-3.5 text-[#5C5447] dark:text-[#B5AEA0] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={analyticsSearch}
                    onChange={(e) => setAnalyticsSearch(e.target.value)}
                    placeholder="Filter by speaker, session, or language..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                  />
                </div>

                <select
                  value={analyticsLangFilter}
                  onChange={(e) => setAnalyticsLangFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none"
                >
                  <option value="all" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">All Languages</option>
                  {combinedAnalytics.availableLanguages.map((lang) => (
                    <option key={lang.code} value={lang.code} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                      {lang.name} ({lang.code})
                    </option>
                  ))}
                </select>

                <select
                  value={analyticsSourceFilter}
                  onChange={(e) => setAnalyticsSourceFilter(e.target.value as 'all' | 'agent' | 'live' | 'upload')}
                  className="px-3 py-2 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none"
                >
                  <option value="all" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">All Sources</option>
                  <option value="agent" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Meeting Agent</option>
                  <option value="live" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Browser Capture</option>
                  <option value="upload" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Uploaded Transcripts</option>
                </select>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={loadAnalyticsData}
                  disabled={isLoadingAnalytics}
                  className="px-3 py-2 rounded-xl text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingAnalytics ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportAnalyticsCsv}
                  disabled={combinedAnalytics.totalMeetings === 0}
                  className="px-3 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] rounded-xl text-xs font-semibold disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {analyticsError && (
              <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300 px-4 py-2.5 rounded-xl">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{analyticsError}</span>
              </div>
            )}

            {serverAnalytics?.note && (
              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] px-1">
                {serverAnalytics.note}
              </p>
            )}

            {/* 4-Column KPI Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  <span>Processed Minutes</span>
                  <Clock className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                </div>
                <p className="text-2xl font-bold font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8] mt-2">
                  {combinedAnalytics.totalMinutes.toFixed(1)} min
                </p>
                <p className="text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] mt-1">
                  {formatReadableDuration(combinedAnalytics.totalSeconds)} total audio
                </p>
              </div>

              <div className="rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  <span>Processed Meetings</span>
                  <FileText className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                </div>
                <p className="text-2xl font-bold font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8] mt-2">
                  {combinedAnalytics.totalMeetings}
                </p>
                <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-1">
                  Agent · Capture · Uploaded
                </p>
              </div>

              <div className="rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  <span>Languages Tracked</span>
                  <Globe className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                </div>
                <p className="text-2xl font-bold font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8] mt-2">
                  {combinedAnalytics.totalLanguages}
                </p>
                <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-1">
                  Detected spoken languages
                </p>
              </div>

              <div className="rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  <span>Tracked Speakers</span>
                  <Users className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                </div>
                <p className="text-2xl font-bold font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8] mt-2">
                  {combinedAnalytics.totalSpeakers}
                </p>
                <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-1">
                  Unique diarized voices
                </p>
              </div>
            </div>

            {isLoadingAnalytics && combinedAnalytics.totalMeetings === 0 ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 h-64 rounded-2xl animate-pulse" />
                <div className="lg:col-span-7 h-64 rounded-2xl animate-pulse" />
              </div>
            ) : combinedAnalytics.totalMeetings === 0 ? (
              <div className="rounded-2xl py-14 px-6 text-center">
                <BarChart3 className="w-8 h-8 text-[#5C5447]/50 dark:text-[#B5AEA0]/50 mx-auto mb-3" />
                <h2 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                  No processed meeting analytics yet
                </h2>
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-1.5 max-w-md mx-auto leading-relaxed">
                  Deploy a MeetingBaaS agent, record browser audio, or analyze an uploaded transcript to track processed meeting minutes and speaker talk time across languages.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 mt-5">
                  <button
                    type="button"
                    onClick={() => setMode('agent')}
                    className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-xs font-semibold rounded-xl whitespace-nowrap shrink-0"
                  >
                    Deploy Meeting Agent
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('upload')}
                    className="px-4 py-2 text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] rounded-xl whitespace-nowrap shrink-0"
                  >
                    Upload Transcript
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Left: Processed Minutes by Language */}
                  <div className="lg:col-span-5 rounded-2xl p-5 flex flex-col">
                    <div className="flex items-center justify-between gap-2 pb-3 mb-4">
                      <div>
                        <h2 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                          Processed Minutes by Language
                        </h2>
                        <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                          Click a language to filter speaker breakdown
                        </p>
                      </div>
                      {analyticsLangFilter !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setAnalyticsLangFilter('all')}
                          className="text-[11px] font-semibold text-[#896A39] dark:text-[#DDBB82] hover:underline whitespace-nowrap shrink-0"
                        >
                          Clear filter
                        </button>
                      )}
                    </div>

                    <div className="space-y-3.5">
                      {combinedAnalytics.byLanguage.map((lang) => {
                        const isSelectedLang = analyticsLangFilter === lang.languageCode;
                        return (
                          <button
                            key={lang.languageCode}
                            type="button"
                            onClick={() =>
                              setAnalyticsLangFilter((prev) =>
                                prev === lang.languageCode ? 'all' : lang.languageCode
                              )
                            }
                            className={`w-full text-left p-2.5 -mx-1 rounded-xl transition-colors ${
                              isSelectedLang
                                ? ''
                                : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-semibold text-[#171B1C] dark:text-[#F2EFE8] truncate">
                                  {lang.languageName}
                                </span>
                                <span className="text-[#5C5447] dark:text-[#B5AEA0] font-mono-tabular text-[11px]">
                                  ({lang.languageCode})
                                </span>
                              </div>
                              <span className="font-mono-tabular font-semibold text-[#171B1C] dark:text-[#F2EFE8] whitespace-nowrap shrink-0">
                                {lang.processedMinutes.toFixed(1)} min · {lang.sharePercent}%
                              </span>
                            </div>

                            <div className="w-full h-2 bg-[#E8E2D5] dark:bg-white/10 rounded-full overflow-hidden mt-2">
                              <div
                                className="h-full bg-[#896A39] dark:bg-[#C9A66B] rounded-full transition-all duration-500"
                                style={{ width: `${Math.max(4, lang.sharePercent)}%` }}
                              />
                            </div>

                            <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] mt-1.5">
                              <span>{lang.meetingsCount} {lang.meetingsCount === 1 ? 'meeting' : 'meetings'}</span>
                              <span aria-hidden="true">·</span>
                              <span>{lang.speakersCount} {lang.speakersCount === 1 ? 'speaker' : 'speakers'}</span>
                              <span aria-hidden="true">·</span>
                              <span>{lang.utterancesCount} turns</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right: Speaker Talk Time Across Languages */}
                  <div className="lg:col-span-7 rounded-2xl p-5 flex flex-col">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-3">
                      <div>
                        <h2 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                          Speaker Talk Time Across Languages
                        </h2>
                        <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                          Time attributed per speaker and spoken language
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAnalyticsSortBy((prev) =>
                            prev === 'talkSeconds' ? 'utterances' : prev === 'utterances' ? 'speaker' : 'talkSeconds'
                          )
                        }
                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <ArrowUpDown className="w-3 h-3" />
                        <span>
                          Sort: {analyticsSortBy === 'talkSeconds' ? 'Talk Time' : analyticsSortBy === 'utterances' ? 'Turns' : 'Speaker'}
                        </span>
                      </button>
                    </div>

                    {combinedAnalytics.bySpeakerAcrossLanguages.length === 0 ? (
                      <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] py-10 text-center">
                        No speaker-attributed utterances detected in the selected filter.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">
                              <th className="py-2 pr-3">Speaker</th>
                              <th className="py-2 px-3">Language</th>
                              <th className="py-2 px-3 text-right">Turns</th>
                              <th className="py-2 px-3 text-right">Talk Time</th>
                              <th className="py-2 pl-3 text-right">Share</th>
                            </tr>
                          </thead>
                          <tbody className="text-xs">
                            {combinedAnalytics.bySpeakerAcrossLanguages.map((row) => (
                              <tr key={`${row.speaker}-${row.languageCode}`} className="">
                                <td className="py-2.5 pr-3 font-medium text-[#171B1C] dark:text-[#F2EFE8]">
                                  {row.speaker}
                                </td>
                                <td className="py-2.5 px-3 text-[#5C5447] dark:text-[#B5AEA0]">
                                  <span>{row.languageName}</span>
                                  <span className="ml-1 font-mono-tabular text-[11px]">({row.languageCode})</span>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                                  {row.utterancesCount}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-[#171B1C] dark:text-[#F2EFE8] whitespace-nowrap">
                                  {row.talkMinutes.toFixed(1)} min
                                </td>
                                <td className="py-2.5 pl-3 text-right font-mono-tabular">
                                  <div className="inline-flex items-center gap-2 justify-end">
                                    <div className="w-16 h-1.5 bg-[#E8E2D5] dark:bg-white/10 rounded-full overflow-hidden hidden sm:block">
                                      <div
                                        className="h-full bg-[#896A39] dark:bg-[#C9A66B] rounded-full"
                                        style={{ width: `${Math.max(4, row.sharePercent)}%` }}
                                      />
                                    </div>
                                    <span className="text-[#5C5447] dark:text-[#B5AEA0] w-10 text-right">
                                      {row.sharePercent}%
                                    </span>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>

                {/* Processed Sessions Ledger */}
                <div className="rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-2 pb-3 mb-3">
                    <h2 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                      Processed Meetings Ledger
                    </h2>
                    <span className="text-xs font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                      {combinedAnalytics.sessions.length} sessions
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">
                          <th className="py-2 pr-3">Session</th>
                          <th className="py-2 px-3">Source</th>
                          <th className="py-2 px-3">Languages</th>
                          <th className="py-2 px-3 text-right">Speakers</th>
                          <th className="py-2 px-3 text-right">Processed</th>
                          <th className="py-2 px-3 text-right">Date</th>
                          <th className="py-2 pl-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="text-xs">
                        {combinedAnalytics.sessions.map((session) => (
                          <tr key={session.id} className="">
                            <td className="py-2.5 pr-3 font-medium text-[#171B1C] dark:text-[#F2EFE8] max-w-[240px] truncate">
                              {session.title}
                            </td>
                            <td className="py-2.5 px-3 text-[#5C5447] dark:text-[#B5AEA0] whitespace-nowrap">
                              {session.source === 'agent' ? 'Agent' : session.source === 'live' ? 'Capture' : 'Upload'} · {session.platform}
                            </td>
                            <td className="py-2.5 px-3 text-[#5C5447] dark:text-[#B5AEA0]">
                              {session.languages.map((lc) => getLangDisplayName(lc)).join(' · ')}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                              {session.speakersCount}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-[#171B1C] dark:text-[#F2EFE8] whitespace-nowrap">
                              {session.processedMinutes.toFixed(1)} min
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] whitespace-nowrap">
                              {new Date(session.createdAt).toLocaleDateString()}
                            </td>
                            <td className="py-2.5 pl-3 text-right">
                              {session.transcriptText ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFileName(session.title);
                                    setMeetingLink(session.meetingUrl || '');
                                    setSummaryLang(session.primaryLanguageCode || 'en');
                                    setTranscript(session.transcriptText || '');
                                    setActiveTab('transcript');
                                  }}
                                  className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] hover:underline whitespace-nowrap shrink-0"
                                >
                                  Open
                                </button>
                              ) : (
                                <span className="text-[11px] text-[#5C5447]/60 dark:text-[#B5AEA0]/60">--</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full animate-fade-in w-full p-4 lg:p-6">
      <div className="flex-shrink-0 pb-4 mb-2">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl text-[#896A39] dark:text-[#DDBB82]">
              <MeetingIcon className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-brand text-xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">Meeting Insights</h1>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                {fileName && <span className="truncate max-w-[240px]">{fileName}</span>}
                {fileName && analysisResult && <span aria-hidden="true">·</span>}
                {analysisResult && <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Analyzed</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => handleExport('doc')}
              className="px-3.5 py-2 text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <DownloadIcon className="w-3.5 h-3.5" /> Export
            </button>
            <button
              onClick={handleReset}
              className="px-3.5 py-2 text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              Back to Agent Console
            </button>
          </div>
        </div>

        <div className="mt-4 inline-flex gap-1 p-1 rounded-xl">
          <button
            onClick={() => setActiveTab('transcript')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'transcript'
                ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
            }`}
          >
            Transcript
          </button>
          <button
            onClick={() => setActiveTab('notes')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'notes'
                ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
            }`}
          >
            Smart Notes
          </button>
          <button
            onClick={() => setActiveTab('analytics')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'analytics'
                ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
            }`}
          >
            Analytics
          </button>
        </div>
        {error && <p className="text-red-500 text-xs mt-2">{error}</p>}
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        {activeTab === 'transcript' && (
          <div className="h-full flex flex-col rounded-2xl overflow-hidden">
            <div className="p-3 flex items-center gap-2">
              <SearchIcon className="w-4 h-4 text-[#5C5447] dark:text-[#B5AEA0]" />
              <input
                type="text"
                placeholder="Search transcript..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-transparent text-xs text-[#171B1C] dark:text-[#F2EFE8] focus:ring-0 w-full outline-none placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50"
              />
            </div>
            <div className="flex-1 p-5 overflow-y-auto custom-scrollbar whitespace-pre-wrap text-sm text-[#171B1C] dark:text-[#F2EFE8] font-mono leading-relaxed">
              {searchTerm ? getFilteredTranscript() : transcript}
            </div>
          </div>
        )}

        {activeTab === 'notes' && (
          <div className="h-full overflow-y-auto custom-scrollbar space-y-6 pb-10">
            {isLoading && !analysisResult ? (
              <div className="flex flex-col items-center justify-center h-48 gap-3">
                <div className="w-8 h-8 border-2 border-[#896A39] dark:border-[#C9A66B] border-t-transparent rounded-full animate-spin" />
                <span className="text-xs text-[#896A39] dark:text-[#DDBB82] font-semibold">Structuring Notes...</span>
              </div>
            ) : analysisResult ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="md:col-span-2 p-6 rounded-2xl">
                  <h3 className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] mb-3">Executive Summary</h3>
                  <p className="text-sm text-[#171B1C] dark:text-[#F2EFE8] leading-relaxed">{analysisResult.summary}</p>
                </div>

                <div className="p-6 rounded-2xl">
                  <h3 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-4 flex items-center gap-2">
                    <CheckIcon className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" /> Action Items
                  </h3>
                  <div className="space-y-2">{analysisResult.actionItems.map(renderActionItem)}</div>
                </div>

                <div className="p-6 rounded-2xl">
                  <h3 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-4 flex items-center gap-2">
                    <ThinkingIcon className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" /> Key Decisions
                  </h3>
                  <ul className="space-y-2.5">
                    {analysisResult.decisions.map((decision, i) => (
                      <li key={i} className="flex gap-2.5 text-sm text-[#5C5447] dark:text-[#B5AEA0]">
                        <span className="text-[#896A39] dark:text-[#DDBB82] font-bold">·</span>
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
          <div className="h-full overflow-y-auto custom-scrollbar space-y-6 pb-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-6 rounded-2xl">
                <h3 className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] mb-3">Cultural Intelligence</h3>
                <p className="text-sm text-[#171B1C] dark:text-[#F2EFE8] italic leading-relaxed">"{analysisResult.culturalInsights}"</p>
              </div>

              <div className="p-6 rounded-2xl">
                <h3 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-4">Meeting Sentiment</h3>
                <div className="flex items-center gap-4 mb-4">
                  <div
                    className={`text-2xl font-bold ${
                      analysisResult.sentiment === 'Positive'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : analysisResult.sentiment === 'Negative'
                        ? 'text-red-500 dark:text-red-400'
                        : 'text-amber-500 dark:text-amber-400'
                    }`}
                  >
                    {analysisResult.sentiment}
                  </div>
                  <div className="flex-1 h-2.5 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-1000 ${
                        analysisResult.sentiment === 'Positive'
                          ? 'bg-emerald-500'
                          : analysisResult.sentiment === 'Negative'
                          ? 'bg-red-500'
                          : 'bg-amber-500'
                      }`}
                      style={{ width: `${analysisResult.sentimentScore}%` }}
                    />
                  </div>
                  <span className="text-xs font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">{analysisResult.sentimentScore}/100</span>
                </div>
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  Based on tonal analysis of speaker interactions and vocabulary choice.
                </p>
              </div>
            </div>

            {activeSessionSpeakerAnalytics && activeSessionSpeakerAnalytics.speakerBreakdown.length > 0 && (
              <div className="p-6 rounded-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4">
                  <div>
                    <h3 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                      Session Speaker Talk Time ({activeSessionSpeakerAnalytics.primaryLanguageName})
                    </h3>
                    <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-0.5 font-mono-tabular">
                      {activeSessionSpeakerAnalytics.processedMinutes.toFixed(1)} min total · {activeSessionSpeakerAnalytics.speakersCount} speakers · {activeSessionSpeakerAnalytics.utterancesCount} turns
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {activeSessionSpeakerAnalytics.speakerBreakdown.map((sp) => {
                    const pct =
                      activeSessionSpeakerAnalytics.processedSeconds > 0
                        ? Math.round((sp.talkSeconds / activeSessionSpeakerAnalytics.processedSeconds) * 100)
                        : 0;
                    return (
                      <div key={`${sp.speaker}-${sp.languageCode}`} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#171B1C] dark:text-[#F2EFE8]">
                            {sp.speaker} · <span className="text-[#5C5447] dark:text-[#B5AEA0]">{sp.languageName}</span>
                          </span>
                          <span className="font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                            {(sp.talkSeconds / 60).toFixed(1)} min ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-2 bg-[#E8E2D5] dark:bg-white/10 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#896A39] dark:bg-[#C9A66B] rounded-full"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default MeetingSummarizer;
