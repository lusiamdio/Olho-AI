import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Mic, MicOff, Download, Copy, Check, ListChecks, Search, Trash2 } from 'lucide-react';
import { LIVE_VOICES } from '../constants';
import { summarizeMeeting } from '../services/geminiService';
import type { MeetingAnalysisResult } from '../types';
import { MicrophoneIcon, StopIcon, TranslateIcon } from './Icons';
import {
  PCM_WORKLET_CODE,
  encodeFloat32ToPcmBase64,
  decodeBase64ToBytes,
  pcm24kToAudioBuffer,
} from '../utils/liveAudio';

const TARGET_BCP47_LANGUAGES = [
  { code: 'sw', name: 'Swahili' },
  { code: 'fr', name: 'French' },
  { code: 'es', name: 'Spanish' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'ar', name: 'Arabic' },
  { code: 'yo', name: 'Yoruba' },
  { code: 'zu', name: 'Zulu' },
  { code: 'ha', name: 'Hausa' },
  { code: 'am', name: 'Amharic' },
  { code: 'ig', name: 'Igbo' },
  { code: 'en', name: 'English' },
  { code: 'de', name: 'German' },
  { code: 'zh', name: 'Mandarin Chinese' },
  { code: 'hi', name: 'Hindi' },
];

interface TranslationTurn {
  source: string;
  translated: string;
  timestamp: string;
}

const LiveTranslator: React.FC = () => {
  const [targetLanguageCode, setTargetLanguageCode] = useState('sw');
  const [voice, setVoice] = useState('');
  const [glossaryHint, setGlossaryHint] = useState('');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'listening' | 'speaking'>('idle');
  const [isLive, setIsLive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [turns, setTurns] = useState<TranslationTurn[]>([]);
  const [searchFilter, setSearchFilter] = useState('');
  const [activeSource, setActiveSource] = useState('');
  const [activeTranslated, setActiveTranslated] = useState('');
  const [copiedAll, setCopiedAll] = useState(false);

  const [isSummarizing, setIsSummarizing] = useState(false);
  const [opsSummary, setOpsSummary] = useState<MeetingAnalysisResult | null>(null);

  const isMutedRef = useRef(false);
  const activeSourceRef = useRef('');
  const activeTranslatedRef = useRef('');
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const nextStartTimeRef = useRef(0);
  const audioSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const analyserRef = useRef<AnalyserNode | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    if (!isLive) {
      setElapsedSeconds(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isLive]);

  const clearPlayback = () => {
    audioSourcesRef.current.forEach((s) => {
      try {
        s.stop();
      } catch {
        // ignore
      }
    });
    audioSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  };

  const stopSession = () => {
    cancelAnimationFrame(rafRef.current);
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }
    if (sourceNodeRef.current) {
      sourceNodeRef.current.mediaStream.getTracks().forEach((t) => t.stop());
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }
    clearPlayback();
    inputCtxRef.current?.close().catch(() => {});
    outputCtxRef.current?.close().catch(() => {});
    inputCtxRef.current = null;
    outputCtxRef.current = null;
    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }
    setIsLive(false);
    setIsMuted(false);
    setStatus('idle');
    activeSourceRef.current = '';
    activeTranslatedRef.current = '';
    setActiveSource('');
    setActiveTranslated('');
  };

  useEffect(() => () => stopSession(), []);

  const drawMeters = () => {
    rafRef.current = requestAnimationFrame(drawMeters);
    if (!analyserRef.current || !canvasRef.current) return;
    const len = analyserRef.current.frequencyBinCount;
    const bins = new Uint8Array(len);
    analyserRef.current.getByteFrequencyData(bins);
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const barWidth = (canvas.width / len) * 2;
    let x = 0;
    for (let i = 0; i < len; i++) {
      const h = isMutedRef.current ? 2 : Math.max(2, (bins[i] / 255) * canvas.height);
      ctx.fillStyle = i % 2 === 0 ? '#397BFF' : '#4DE4E8';
      ctx.fillRect(x, canvas.height - h, barWidth, h);
      x += barWidth + 1;
    }
  };

  const startSession = async () => {
    setError(null);
    setStatus('connecting');
    setOpsSummary(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      const outputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = 0;

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({ targetLanguageCode });
      if (voice) params.set('voice', voice);
      if (glossaryHint.trim()) params.set('glossary', glossaryHint.trim());

      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/live-translate?${params.toString()}`);
      wsRef.current = ws;

      ws.onmessage = async (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'ready') {
          setIsLive(true);
          setStatus('listening');
          const blob = new Blob([PCM_WORKLET_CODE], { type: 'application/javascript' });
          const workletUrl = URL.createObjectURL(blob);
          workletUrlRef.current = workletUrl;
          await inputCtx.audioWorklet.addModule(workletUrl);
          const workletNode = new AudioWorkletNode(inputCtx, 'olho-audio-processor', { processorOptions: { bufferSize: 1024 } });
          workletNodeRef.current = workletNode;
          workletNode.port.onmessage = (evt) => {
            if (ws.readyState === WebSocket.OPEN && !isMutedRef.current) {
              ws.send(JSON.stringify({
                type: 'audio',
                data: encodeFloat32ToPcmBase64(evt.data),
                mimeType: 'audio/pcm;rate=16000',
              }));
            }
          };

          const analyser = inputCtx.createAnalyser();
          analyser.fftSize = 128;
          analyserRef.current = analyser;
          drawMeters();

          const src = inputCtx.createMediaStreamSource(stream);
          sourceNodeRef.current = src;
          src.connect(analyser);
          analyser.connect(workletNode);
          workletNode.connect(inputCtx.destination);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          activeSourceRef.current += msg.text;
          setActiveSource(activeSourceRef.current);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          activeTranslatedRef.current += msg.text;
          setActiveTranslated(activeTranslatedRef.current);
        } else if (msg.type === 'interrupted') {
          clearPlayback();
          setStatus('listening');
        } else if (msg.type === 'turnComplete') {
          const s = activeSourceRef.current.trim();
          const t = activeTranslatedRef.current.trim();
          if (s || t) {
            setTurns((prev) => [
              ...prev,
              {
                source: s || 'Audio segment',
                translated: t || 'Spoken translation delivered',
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
              },
            ]);
          }
          activeSourceRef.current = '';
          activeTranslatedRef.current = '';
          setActiveSource('');
          setActiveTranslated('');
        } else if (msg.type === 'audio' && msg.data && outputCtxRef.current) {
          setStatus('speaking');
          const outCtx = outputCtxRef.current;
          if (outCtx.state === 'suspended') await outCtx.resume();
          nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outCtx.currentTime);
          const buf = pcm24kToAudioBuffer(decodeBase64ToBytes(msg.data), outCtx);
          const source = outCtx.createBufferSource();
          source.buffer = buf;
          source.connect(outCtx.destination);
          audioSourcesRef.current.add(source);
          source.onended = () => {
            audioSourcesRef.current.delete(source);
            if (audioSourcesRef.current.size === 0) setStatus('listening');
          };
          source.start(nextStartTimeRef.current);
          nextStartTimeRef.current += buf.duration;
        } else if (msg.type === 'error') {
          setError(msg.message || 'Live translation failed.');
          stopSession();
        }
      };

      ws.onerror = () => {
        setError('Unable to reach live translation stream.');
        stopSession();
      };

      ws.onclose = () => {
        if (wsRef.current) stopSession();
      };
    } catch (err: any) {
      setError(err.message || 'Microphone access failed.');
      stopSession();
    }
  };

  const targetLangName = TARGET_BCP47_LANGUAGES.find((l) => l.code === targetLanguageCode)?.name || targetLanguageCode;

  const filteredTurns = useMemo(() => {
    if (!searchFilter.trim()) return turns;
    const q = searchFilter.trim().toLowerCase();
    return turns.filter((t) => t.source.toLowerCase().includes(q) || t.translated.toLowerCase().includes(q));
  }, [turns, searchFilter]);

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const handleCopyAll = () => {
    const text = turns
      .map((t) => `[${t.timestamp}]\nSource: ${t.source}\n${targetLangName}: ${t.translated}`)
      .join('\n\n');
    navigator.clipboard.writeText(text);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  };

  const handleExportSession = (format: 'txt' | 'json') => {
    const stamp = new Date().toISOString().slice(0, 10);
    const content =
      format === 'json'
        ? JSON.stringify({ targetLanguageCode, targetLangName, glossaryHint, turns, opsSummary }, null, 2)
        : turns.map((t) => `[${t.timestamp}]\nSource: ${t.source}\n${targetLangName}: ${t.translated}`).join('\n\n');
    const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olho-live-translation-${stamp}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSummarizeActions = async () => {
    if (turns.length === 0) return;
    setIsSummarizing(true);
    setError(null);
    try {
      const transcript = turns
        .map((t) => `[${t.timestamp}] Speaker: ${t.source} (Translated to ${targetLangName}: ${t.translated})`)
        .join('\n');
      const summary = await summarizeMeeting(transcript, undefined, 'English');
      setOpsSummary(summary);
    } catch (err: any) {
      setError(err?.message || 'Unable to extract session action items.');
    } finally {
      setIsSummarizing(false);
    }
  };

  return (
    <div className="flex flex-col h-full animate-fade-in p-4 sm:p-6 max-w-6xl mx-auto w-full overflow-hidden">
      <div className="flex-shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/10">
        <div>
          <h1 className="font-brand text-2xl font-bold text-[#0B1424] dark:text-[#F5F7FA] tracking-tight">
            Live Speech Translation
          </h1>
          <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-1">
            Real-time speech-to-speech interpretation with domain glossary hints, transcript search, and operational action extraction
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-medium text-[#475569] dark:text-[#A7B0C0] mr-1">
            <span
              className={`w-2 h-2 rounded-full ${
                status === 'listening'
                  ? 'bg-emerald-500 animate-pulse'
                  : status === 'speaking'
                    ? 'bg-[#0891B2] dark:bg-[#4DE4E8] animate-pulse'
                    : status === 'connecting'
                      ? 'bg-[#2563EB] animate-pulse'
                      : 'bg-slate-400'
              }`}
            />
            <span>
              {status === 'idle'
                ? 'Ready'
                : status === 'connecting'
                  ? 'Connecting'
                  : isMuted
                    ? 'Mic Muted'
                    : status === 'listening'
                      ? 'Listening'
                      : 'Translating Audio'}
            </span>
            {isLive && <span className="font-mono-tabular text-[#0B1424] dark:text-[#F5F7FA]">· {formatDuration(elapsedSeconds)}</span>}
          </div>

          {isLive && (
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap ${
                isMuted
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 text-[#0B1424] dark:text-[#F5F7FA]'
              }`}
            >
              {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{isMuted ? 'Unmute' : 'Mute Mic'}</span>
            </button>
          )}

          {!isLive ? (
            <button
              type="button"
              onClick={startSession}
              disabled={status === 'connecting'}
              className="px-4 py-2 rounded-xl bg-[#2563EB] dark:bg-[#397BFF] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50 flex items-center gap-2 whitespace-nowrap"
            >
              <MicrophoneIcon className="w-4 h-4" />
              {status === 'connecting' ? 'Connecting...' : 'Start Interpreter'}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopSession}
              className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 flex items-center gap-2 whitespace-nowrap"
            >
              <StopIcon className="w-4 h-4" /> Stop Interpreter
            </button>
          )}
        </div>
      </div>

      {/* Controls Strip */}
      <div className="flex-shrink-0 grid grid-cols-1 md:grid-cols-12 gap-3 py-4 border-b border-slate-200 dark:border-white/10">
        <div className="md:col-span-3">
          <label className="block text-xs font-medium text-[#475569] dark:text-[#A7B0C0] mb-1.5">Target Spoken Language</label>
          <select
            value={targetLanguageCode}
            disabled={isLive}
            onChange={(e) => setTargetLanguageCode(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.05] text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] outline-none disabled:opacity-60"
          >
            {TARGET_BCP47_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code} className="bg-white dark:bg-[#0B1424]">
                {l.name} ({l.code})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <label className="block text-xs font-medium text-[#475569] dark:text-[#A7B0C0] mb-1.5">Output Voice Style</label>
          <select
            value={voice}
            disabled={isLive}
            onChange={(e) => setVoice(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.05] text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] outline-none disabled:opacity-60"
          >
            <option value="" className="bg-white dark:bg-[#0B1424]">Mirror Speaker Voice (Automatic)</option>
            {LIVE_VOICES.map((v) => (
              <option key={v.id} value={v.id} className="bg-white dark:bg-[#0B1424]">
                {v.name}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-6">
          <label className="block text-xs font-medium text-[#475569] dark:text-[#A7B0C0] mb-1.5">
            Operational Glossary Hints (Optional, applied at session start)
          </label>
          <input
            type="text"
            value={glossaryHint}
            disabled={isLive}
            onChange={(e) => setGlossaryHint(e.target.value)}
            placeholder="e.g. M-Pesa, AfCFTA, Bill of Lading, Escrow Settlement"
            className="w-full px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.05] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none disabled:opacity-60"
          />
        </div>
      </div>

      {/* Session Toolbar when turns exist */}
      {turns.length > 0 && (
        <div className="flex-shrink-0 flex flex-wrap items-center justify-between gap-3 py-3 border-b border-slate-200 dark:border-white/10">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#475569] dark:text-[#A7B0C0] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filter captured session transcripts..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSummarizeActions}
              disabled={isSummarizing}
              className="px-3 py-1.5 rounded-lg bg-[#2563EB] dark:bg-[#397BFF] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>{isSummarizing ? 'Extracting Actions...' : 'Extract Action Items'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopyAll}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] flex items-center gap-1.5 whitespace-nowrap"
            >
              {copiedAll ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedAll ? 'Copied' : 'Copy Log'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportSession('txt')}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.txt</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportSession('json')}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.json</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTurns([]);
                setOpsSummary(null);
              }}
              className="p-1.5 rounded-lg text-[#475569] dark:text-[#A7B0C0] hover:text-red-500 transition-colors"
              title="Clear session log"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-4 p-3 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-medium">
          {error}
        </div>
      )}

      {/* Dual Transcript Area + Ops Summary */}
      <div className="flex-1 min-h-0 py-5 overflow-y-auto custom-scrollbar space-y-4">
        {opsSummary && (
          <div className="p-5 rounded-2xl border border-[#2563EB]/25 dark:border-[#397BFF]/30 bg-white dark:bg-[#0B1424]/60 space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#2563EB] dark:text-[#4DE4E8]">Session Operational Summary &amp; Action Plan</span>
              <span className="font-mono-tabular text-[#475569] dark:text-[#A7B0C0]">Sentiment: {opsSummary.sentiment}</span>
            </div>
            <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA] leading-relaxed">{opsSummary.summary}</p>

            {opsSummary.actionItems?.length > 0 && (
              <div className="overflow-x-auto border border-slate-200 dark:border-white/10 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/[0.03] dark:bg-white/[0.03] text-[#475569] dark:text-[#A7B0C0]">
                    <tr>
                      <th className="p-2.5 font-semibold">Action Item</th>
                      <th className="p-2.5 font-semibold">Owner</th>
                      <th className="p-2.5 font-semibold">Deadline</th>
                      <th className="p-2.5 font-semibold">Priority</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                    {opsSummary.actionItems.map((item, i) => (
                      <tr key={i}>
                        <td className="p-2.5 text-[#0B1424] dark:text-[#F5F7FA]">{item.task}</td>
                        <td className="p-2.5 text-[#475569] dark:text-[#A7B0C0] whitespace-nowrap">{item.owner}</td>
                        <td className="p-2.5 font-mono-tabular text-[#475569] dark:text-[#A7B0C0] whitespace-nowrap">{item.deadline}</td>
                        <td className="p-2.5 font-semibold text-[#0891B2] dark:text-[#4DE4E8] whitespace-nowrap">{item.priority}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {turns.length === 0 && !activeSource && !activeTranslated ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto">
            <div className="w-12 h-12 rounded-xl bg-[#2563EB]/10 dark:bg-[#397BFF]/15 text-[#2563EB] dark:text-[#4DE4E8] flex items-center justify-center mb-3">
              <TranslateIcon className="w-6 h-6" />
            </div>
            <h2 className="text-base font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
              {isLive ? 'Listening — speak in any language' : `Ready to interpret into ${targetLangName}`}
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-1.5 leading-relaxed">
              Spoken phrases are interpreted into spoken {targetLangName} audio with synchronized transcripts, glossary hints, and instant action extraction.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredTurns.map((turn, i) => (
              <div key={i} className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50">
                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#475569] dark:text-[#A7B0C0] mb-1">
                    <span>Detected Input</span>
                    <span className="font-mono-tabular">{turn.timestamp}</span>
                  </div>
                  <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA] leading-relaxed">{turn.source}</p>
                </div>
                <div className="md:border-l md:border-slate-200 md:dark:border-white/10 md:pl-4">
                  <div className="text-[11px] text-[#2563EB] dark:text-[#4DE4E8] font-medium mb-1">
                    {targetLangName} Interpretation
                  </div>
                  <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA] leading-relaxed font-medium">{turn.translated}</p>
                </div>
              </div>
            ))}

            {(activeSource || activeTranslated) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl border border-[#2563EB]/30 dark:border-[#397BFF]/30 bg-[#2563EB]/[0.03] dark:bg-[#397BFF]/[0.06]">
                <div>
                  <div className="text-[11px] text-[#475569] dark:text-[#A7B0C0] mb-1">Live Input Stream</div>
                  <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA]">{activeSource || '...'}</p>
                </div>
                <div className="md:border-l md:border-slate-200 md:dark:border-white/10 md:pl-4">
                  <div className="text-[11px] text-[#2563EB] dark:text-[#4DE4E8] mb-1">Live Translation</div>
                  <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA]">{activeTranslated || '...'}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Audio Meter */}
      <div className="flex-shrink-0 pt-3 border-t border-slate-200 dark:border-white/10 flex items-center justify-between text-xs text-[#475569] dark:text-[#A7B0C0]">
        <span className="font-mono-tabular">16kHz PCM input · 24kHz translated audio · {turns.length} turns captured</span>
        <canvas ref={canvasRef} width={160} height={18} className="opacity-85" />
      </div>
    </div>
  );
};

export default LiveTranslator;
