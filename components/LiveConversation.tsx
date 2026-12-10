import React, { useState, useRef, useEffect } from 'react';
import { LANGUAGES, TONES, LIVE_VOICES } from '../constants';
import LanguageSelector from './LanguageSelector';
import ToneSelector from './ToneSelector';
import { MicrophoneIcon, StopIcon, ZoomIcon, LiveIcon, SendIcon } from './Icons';
import { parseZoomLink, authenticateZoom, connectBotToMeeting } from '../services/zoomService';
import { safeParseJson } from '../services/tokenClient';
import {
  PCM_WORKLET_CODE,
  encodeFloat32ToPcmBase64,
  decodeBase64ToBytes,
  pcm24kToAudioBuffer,
} from '../utils/liveAudio';
import { getWsAuthQueryParams, notifyWalletChanged, emitInsufficientTokens } from '../services/tokenClient';

const LiveStatusIndicator: React.FC<{ status: 'idle' | 'connecting' | 'listening' | 'speaking' }> = ({ status }) => {
  const meta = {
    connecting: { text: 'Connecting', dot: 'bg-[#896A39] dark:bg-[#C9A66B]', color: 'text-[#896A39] dark:text-[#C9A66B]' },
    listening: { text: 'Listening', dot: 'bg-emerald-500', color: 'text-emerald-600 dark:text-emerald-400' },
    speaking: { text: 'Speaking', dot: 'bg-[#896A39] dark:bg-[#DDBB82]', color: 'text-[#896A39] dark:text-[#DDBB82]' },
    idle: { text: 'Standby', dot: 'bg-[#B5AEA0]', color: 'text-[#5C5447] dark:text-[#B5AEA0]' },
  }[status];

  return (
    <div className="flex items-center gap-2 text-xs font-medium">
      <span className={`w-2 h-2 rounded-full ${meta.dot} ${status !== 'idle' ? 'animate-pulse' : ''}`} />
      <span className={meta.color}>{meta.text}</span>
    </div>
  );
};

const LiveConversation: React.FC = () => {
  const [targetLang, setTargetLang] = useState('sw');
  const [tone, setTone] = useState('Friendly');
  const [voice, setVoice] = useState('Zephyr');
  const [voiceOptions, setVoiceOptions] = useState<{ id: string; name: string }[]>(LIVE_VOICES);
  const [nuanceLevel, setNuanceLevel] = useState<'nuanced' | 'literal'>('nuanced');
  const [isLive, setIsLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'listening' | 'speaking'>('idle');
  const [inputSource, setInputSource] = useState<'mic' | 'zoom'>('mic');
  const [zoomLink, setZoomLink] = useState('');
  const [textMessage, setTextMessage] = useState('');

  const [conversationHistory, setConversationHistory] = useState<{ role: 'user' | 'ai'; text: string; mode: string }[]>([]);
  const [currentTurn, setCurrentTurn] = useState({ user: '', ai: '' });
  const userTranscriptRef = useRef('');
  const aiTranscriptRef = useRef('');

  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const audioWorkletNodeRef = useRef<AudioWorkletNode | null>(null);
  const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const nextStartTimeRef = useRef(0);
  const audioSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const workletUrlRef = useRef<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const analyserNodeRef = useRef<AnalyserNode | null>(null);
  const animationFrameIdRef = useRef<number>(0);
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversationHistory, currentTurn]);

  useEffect(() => {
    fetch('/api/live/voices')
      .then((r) => (r.ok ? safeParseJson<any>(r) : null))
      .then((data) => {
        if (data?.voices?.length) {
          const mapped = data.voices.slice(0, 24).map((v: any) => ({
            id: v.id,
            name: v.display_name ? `${v.display_name}${v.accent ? ` (${v.accent})` : ''}` : v.id,
          }));
          setVoiceOptions(mapped);
        }
      })
      .catch(() => {});
  }, []);

  const drawVisualizer = () => {
    animationFrameIdRef.current = requestAnimationFrame(drawVisualizer);
    if (!analyserNodeRef.current || !canvasRef.current) return;
    const bufferLength = analyserNodeRef.current.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    analyserNodeRef.current.getByteFrequencyData(dataArray);
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const barWidth = (canvas.width / bufferLength) * 2;
    let x = 0;
    for (let i = 0; i < bufferLength; i++) {
      const barHeight = dataArray[i] / 5;
      const alpha = Math.max(0.25, Math.min(1, barHeight / 40));
      ctx.fillStyle = i % 2 === 0 ? `rgba(201, 166, 107, ${alpha})` : `rgba(221, 187, 130, ${alpha})`;
      ctx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
      x += barWidth + 1;
    }
  };

  const clearScheduledPlayback = () => {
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

  const handleStopConversation = () => {
    cancelAnimationFrame(animationFrameIdRef.current);
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (audioWorkletNodeRef.current) {
      audioWorkletNodeRef.current.port.onmessage = null;
      audioWorkletNodeRef.current.disconnect();
      audioWorkletNodeRef.current = null;
    }
    if (mediaStreamSourceRef.current) {
      mediaStreamSourceRef.current.mediaStream.getTracks().forEach((t) => t.stop());
      mediaStreamSourceRef.current.disconnect();
      mediaStreamSourceRef.current = null;
    }
    clearScheduledPlayback();
    inputAudioContextRef.current?.close().catch(() => {});
    outputAudioContextRef.current?.close().catch(() => {});
    inputAudioContextRef.current = null;
    outputAudioContextRef.current = null;
    if (workletUrlRef.current) URL.revokeObjectURL(workletUrlRef.current);
    workletUrlRef.current = null;
    setIsLive(false);
    setStatus('idle');
    userTranscriptRef.current = '';
    aiTranscriptRef.current = '';
    setCurrentTurn({ user: '', ai: '' });
  };

  useEffect(() => () => handleStopConversation(), []);

  const handleStartConversation = async () => {
    setError(null);
    setStatus('connecting');
    setConversationHistory([]);

    try {
      let stream: MediaStream;
      if (inputSource === 'zoom') {
        const zoomDetails = parseZoomLink(zoomLink);
        if (!zoomDetails) {
          throw new Error('Invalid Zoom link format. Please provide a valid meeting URL.');
        }
        const authSuccess = await authenticateZoom();
        if (!authSuccess) {
          throw new Error('Zoom Connection Failed: Invalid or missing API credentials.');
        }
        await connectBotToMeeting(zoomDetails.meetingId);
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        if (stream.getAudioTracks().length === 0) {
          stream.getTracks().forEach((t) => t.stop());
          throw new Error("No audio track found. Ensure 'Share audio' is enabled when sharing.");
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      const outputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      inputAudioContextRef.current = inputCtx;
      outputAudioContextRef.current = outputCtx;
      nextStartTimeRef.current = 0;

      const targetLangName = LANGUAGES.find((l) => l.code === targetLang)?.name || 'Swahili';
      const toneName = TONES.find((t) => t.name === tone)?.name || 'Friendly';
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        voice,
        targetLangName,
        toneName,
        nuanceLevel,
      });
      const authQs = await getWsAuthQueryParams();

      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/live?${params.toString()}${authQs ? `&${authQs}` : ''}`);
      wsRef.current = ws;

      ws.onmessage = async (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'ready') {
          setIsLive(true);
          setStatus('listening');
          if (!workletUrlRef.current) {
            const workletBlob = new Blob([PCM_WORKLET_CODE], { type: 'application/javascript' });
            workletUrlRef.current = URL.createObjectURL(workletBlob);
          }
          await inputCtx.audioWorklet.addModule(workletUrlRef.current);
          const workletNode = new AudioWorkletNode(inputCtx, 'olho-audio-processor', { processorOptions: { bufferSize: 1024 } });
          audioWorkletNodeRef.current = workletNode;
          workletNode.port.onmessage = (evt) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({
                type: 'audio',
                data: encodeFloat32ToPcmBase64(evt.data),
                mimeType: 'audio/pcm;rate=16000',
              }));
            }
          };
          const analyser = inputCtx.createAnalyser();
          analyser.fftSize = 128;
          analyserNodeRef.current = analyser;
          drawVisualizer();
          mediaStreamSourceRef.current = inputCtx.createMediaStreamSource(stream);
          mediaStreamSourceRef.current.connect(analyser);
          analyser.connect(workletNode);
          workletNode.connect(inputCtx.destination);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          userTranscriptRef.current += msg.text;
          setCurrentTurn((p) => ({ ...p, user: userTranscriptRef.current }));
        } else if (msg.type === 'outputTranscript' && msg.text) {
          aiTranscriptRef.current += msg.text;
          setCurrentTurn((p) => ({ ...p, ai: aiTranscriptRef.current }));
        } else if (msg.type === 'interrupted') {
          clearScheduledPlayback();
          setStatus('listening');
        } else if (msg.type === 'turnComplete') {
          const finalUser = userTranscriptRef.current.trim();
          const finalAi = aiTranscriptRef.current.trim();
          if (finalUser || finalAi) {
            setConversationHistory((prev) => [
              ...prev,
              ...(finalUser ? [{ role: 'user' as const, text: finalUser, mode: inputSource === 'zoom' ? 'zoom' : 'user' }] : []),
              ...(finalAi ? [{ role: 'ai' as const, text: finalAi, mode: nuanceLevel }] : []),
            ]);
          }
          userTranscriptRef.current = '';
          aiTranscriptRef.current = '';
          setCurrentTurn({ user: '', ai: '' });
        } else if (msg.type === 'audio' && msg.data && outputAudioContextRef.current) {
          setStatus('speaking');
          const audioCtx = outputAudioContextRef.current;
          if (audioCtx.state === 'suspended') {
            await audioCtx.resume();
          }
          nextStartTimeRef.current = Math.max(nextStartTimeRef.current, audioCtx.currentTime);
          const audioBuffer = pcm24kToAudioBuffer(decodeBase64ToBytes(msg.data), audioCtx);
          const source = audioCtx.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(audioCtx.destination);
          audioSourcesRef.current.add(source);
          source.onended = () => {
            audioSourcesRef.current.delete(source);
            if (audioSourcesRef.current.size === 0) {
              setStatus('listening');
            }
          };
          source.start(nextStartTimeRef.current);
          nextStartTimeRef.current += audioBuffer.duration;
        } else if (msg.type === 'wallet') {
          notifyWalletChanged();
        } else if (msg.type === 'error') {
          if (msg.code === 'INSUFFICIENT_TOKENS') {
            emitInsufficientTokens({ message: msg.message || 'Insufficient tokens for live voice session.' });
          }
          setError(msg.message || 'Live voice session encountered an error.');
          handleStopConversation();
        }
      };

      ws.onerror = () => {
        setError('WebSocket connection error while connecting to live voice engine.');
        handleStopConversation();
      };

      ws.onclose = () => {
        if (wsRef.current) handleStopConversation();
      };
    } catch (err: any) {
      setError(err.message || 'Could not start audio capture.');
      handleStopConversation();
    }
  };

  const handleSendTextFollowup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textMessage.trim() || wsRef.current?.readyState !== WebSocket.OPEN) return;
    const msgText = textMessage.trim();
    wsRef.current.send(JSON.stringify({ type: 'text', text: msgText }));
    setConversationHistory((prev) => [...prev, { role: 'user', text: msgText, mode: 'text' }]);
    setTextMessage('');
  };

  if (!isLive) {
    return (
      <div className="flex items-center justify-center h-full animate-fade-in p-4 sm:p-6 overflow-y-auto custom-scrollbar">
        <div className="max-w-[460px] w-full p-6 sm:p-8 rounded-2xl space-y-6">
          <div className="text-center">
            <div className="w-12 h-12 rounded-xl flex items-center justify-center mx-auto mb-4 text-[#896A39] dark:text-[#DDBB82]">
              <LiveIcon className="w-6 h-6" />
            </div>
            <h1 className="font-brand text-2xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">Live Voice Conversation</h1>
            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-1">Low-latency bidirectional voice dialogue with cultural adaptation</p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <LanguageSelector label="Language" languages={LANGUAGES} value={targetLang} onChange={setTargetLang} />
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Voice Persona</label>
              <select
                value={voice}
                onChange={(e) => setVoice(e.target.value)}
                className="w-full p-2 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
              >
                {voiceOptions.map((v) => (
                  <option key={v.id} value={v.id} className="bg-[#F2EFE8] dark:bg-[#1B1F20] text-[#171B1C] dark:text-[#F2EFE8]">
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-4">
            <ToneSelector label="Target Tone" tones={TONES} value={tone} onChange={setTone} />

            <div className="space-y-2">
              <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Input Source</label>
              <div className="flex rounded-xl p-1 gap-1">
                <button
                  onClick={() => setInputSource('mic')}
                  className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${inputSource === 'mic' ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]' : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'}`}
                >
                  <MicrophoneIcon className="w-3.5 h-3.5" /> Microphone
                </button>
                <button
                  onClick={() => setInputSource('zoom')}
                  className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${inputSource === 'zoom' ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]' : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'}`}
                >
                  <ZoomIcon className="w-3.5 h-3.5" /> Zoom Audio
                </button>
              </div>
            </div>

            {inputSource === 'zoom' && (
              <div className="space-y-2">
                <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Meeting URL</label>
                <input
                  type="text"
                  value={zoomLink}
                  onChange={(e) => setZoomLink(e.target.value)}
                  placeholder="https://zoom.us/j/..."
                  className="w-full p-2.5 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                />
              </div>
            )}

            <div className="space-y-2">
              <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Interpretation Mode</label>
              <div className="flex rounded-xl p-1 gap-1">
                <button
                  onClick={() => setNuanceLevel('nuanced')}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${nuanceLevel === 'nuanced' ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]' : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'}`}
                >
                  Cultural Nuance
                </button>
                <button
                  onClick={() => setNuanceLevel('literal')}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${nuanceLevel === 'literal' ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]' : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'}`}
                >
                  Literal Precision
                </button>
              </div>
            </div>
          </div>

          <button
            onClick={handleStartConversation}
            disabled={status === 'connecting' || (inputSource === 'zoom' && !zoomLink)}
            className="w-full py-3 px-4 text-sm font-semibold rounded-xl bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-all disabled:opacity-50 whitespace-nowrap"
          >
            {status === 'connecting' ? 'Connecting...' : inputSource === 'zoom' ? 'Join Meeting & Listen' : 'Start Voice Session'}
          </button>
          {error && <p className="text-red-600 dark:text-red-400 text-center text-xs p-2.5 rounded-xl">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full animate-fade-in overflow-hidden">
      <header className="flex-shrink-0 px-6 py-3.5 flex items-center justify-between">
        <LiveStatusIndicator status={status} />
        <div className="flex items-center gap-3 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
          <span>{LANGUAGES.find((l) => l.code === targetLang)?.name}</span>
          <span aria-hidden="true">·</span>
          <span>{voice}</span>
          <button
            onClick={handleStopConversation}
            className="ml-2 px-3.5 py-1.5 bg-red-600 text-white text-xs font-semibold rounded-lg hover:bg-red-700 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <StopIcon className="w-3.5 h-3.5" /> End Session
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 custom-scrollbar max-w-4xl w-full mx-auto">
        {conversationHistory.length === 0 && !currentTurn.user && !currentTurn.ai && (
          <div className="text-center py-16 text-sm text-[#5C5447] dark:text-[#B5AEA0]">
            Speak naturally into your microphone or type a message below to begin.
          </div>
        )}
        {conversationHistory.map((turn, idx) => (
          <div key={idx} className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`p-4 rounded-2xl max-w-[82%] text-sm ${
                turn.role === 'user'
                  ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] rounded-tr-none'
                  : 'text-[#171B1C] dark:text-[#F2EFE8] rounded-tl-none'
              }`}
            >
              <div className="flex items-center justify-between gap-4 mb-1 text-[11px] opacity-80">
                <span>{turn.role === 'user' ? (turn.mode === 'zoom' ? 'Meeting Audio' : 'You') : 'Olho AI'}</span>
                {turn.role === 'ai' && <span className="capitalize">{turn.mode}</span>}
              </div>
              <p className="leading-relaxed">{turn.text}</p>
            </div>
          </div>
        ))}
        {(currentTurn.user || currentTurn.ai) && (
          <div className="space-y-3 opacity-75">
            {currentTurn.user && (
              <div className="flex justify-end">
                <div className="text-[#171B1C] dark:text-[#F2EFE8] p-3 rounded-xl max-w-[80%] text-xs">
                  {currentTurn.user}
                </div>
              </div>
            )}
            {currentTurn.ai && (
              <div className="flex justify-start">
                <div className="text-[#171B1C] dark:text-[#F2EFE8] p-3 rounded-xl max-w-[80%] text-xs">
                  {currentTurn.ai}
                </div>
              </div>
            )}
          </div>
        )}
        <div ref={transcriptEndRef} />
      </main>

      <footer className="flex-shrink-0 p-4 max-w-4xl w-full mx-auto space-y-3">
        <form onSubmit={handleSendTextFollowup} className="flex items-center gap-2">
          <input
            type="text"
            value={textMessage}
            onChange={(e) => setTextMessage(e.target.value)}
            placeholder="Send a text prompt into the live voice session..."
            className="flex-1 px-3.5 py-2.5 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
          />
          <button
            type="submit"
            disabled={!textMessage.trim()}
            className="px-4 py-2.5 rounded-xl bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap"
          >
            <SendIcon className="w-3.5 h-3.5" /> Send
          </button>
        </form>
        <div className="flex items-center justify-center gap-4">
          <canvas ref={canvasRef} width="180" height="18" className="opacity-80" />
          <span className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
            {inputSource === 'zoom' ? 'Meeting stream active' : 'Microphone stream active (16kHz PCM)'}
          </span>
        </div>
      </footer>
    </div>
  );
};

export default LiveConversation;
