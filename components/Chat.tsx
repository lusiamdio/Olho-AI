import React, { useState, useRef, useEffect, useMemo } from 'react';
import type { ChatMessage } from '../types';
import { LANGUAGES, TONES, LANGUAGE_REGIONS } from '../constants';
import * as geminiService from '../services/geminiService';
import { Message } from './Message';
import LanguageSelector from './LanguageSelector';
import ToneSelector from './ToneSelector';
import { OlhoMark } from './olho/OlhoLogo';
import { AttachmentIcon, MicrophoneIcon, SendIcon, StopIcon, ThinkingIcon, EditIcon } from './Icons';

function decode(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binaryString.charCodeAt(i);
  return bytes;
}

async function decodeAudioData(data: Uint8Array, ctx: AudioContext, sampleRate: number, numChannels: number): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);
  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
  }
  return buffer;
}

interface ChatProps {
  isOffline: boolean;
  isVisualMode?: boolean;
  messages: ChatMessage[];
  onSendMessage: (text: string, attachments: File[], audioSourceFileName: string | null) => void;
  onRateMessage: (id: number, rating: 'good' | 'bad') => void;
  sourceLang: string;
  targetLang: string;
  tone: string;
  onSourceLangChange: (lang: string) => void;
  onTargetLangChange: (lang: string) => void;
  onToneChange: (tone: string) => void;
  isLoading: boolean;
  conversationId?: number;
}

const Chat: React.FC<ChatProps> = ({
  isOffline,
  isVisualMode = false,
  messages,
  onSendMessage,
  onRateMessage,
  sourceLang,
  targetLang,
  tone,
  onSourceLangChange,
  onTargetLangChange,
  onToneChange,
  isLoading,
  conversationId,
}) => {
  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);

  const [targetRegion, setTargetRegion] = useState('');
  const [showRegionSelect, setShowRegionSelect] = useState(false);
  const [isCustomRegion, setIsCustomRegion] = useState(false);

  const [editingMessageId, setEditingMessageId] = useState<number | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcribedFrom, setTranscribedFrom] = useState<string | null>(null);
  const [preferredVoice] = useState('Kore');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  const availableRegions = useMemo(() => {
    return LANGUAGE_REGIONS[targetLang] || LANGUAGE_REGIONS['en'];
  }, [targetLang]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  useEffect(() => {
    if (!isCustomRegion) {
      setTargetRegion(availableRegions[0] || 'General');
    }
  }, [targetLang, availableRegions, isCustomRegion]);

  const handleSendMessage = () => {
    const textToSend = inputText.trim();
    if (!textToSend && attachments.length === 0) {
      setError('Please enter a message or add an attachment.');
      return;
    }

    let finalInput = textToSend;
    if (targetRegion && targetRegion !== 'General') {
      finalInput = `[Target Region: ${targetRegion}] ${textToSend}`;
    }

    setError(null);
    onSendMessage(finalInput, attachments, transcribedFrom);
    setInputText('');
    setAttachments([]);
    setTranscribedFrom(null);
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      const files = Array.from(event.target.files);
      const audioFiles = files.filter((f): f is File => f instanceof File && f.type.startsWith('audio/'));
      const otherFiles = files.filter((f): f is File => f instanceof File && !f.type.startsWith('audio/'));
      const audioToTranscribe = audioFiles[0];

      setAttachments((prev) => [...prev, ...otherFiles, ...audioFiles.slice(1)]);
      if (error) setError(null);

      if (audioToTranscribe) {
        setIsTranscribing(true);
        const originalInput = inputText;
        setInputText('Transcribing audio file...');
        try {
          const transcribedText = await geminiService.transcribeAudio(audioToTranscribe);
          setInputText((prev) => (prev === 'Transcribing audio file...' ? transcribedText : `${originalInput}\n${transcribedText}`).trim());
          setTranscribedFrom(audioToTranscribe.name);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Transcription failed.');
          setInputText(originalInput);
        } finally {
          setIsTranscribing(false);
        }
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleMicRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorderRef.current = new MediaRecorder(stream);
        audioChunksRef.current = [];
        mediaRecorderRef.current.ondataavailable = (event) => audioChunksRef.current.push(event.data);
        mediaRecorderRef.current.onstop = async () => {
          const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
          const audioFile = new File([audioBlob], 'voice-input.webm', { type: 'audio/webm' });
          stream.getTracks().forEach((track) => track.stop());

          try {
            setIsTranscribing(true);
            setInputText('Transcribing your recording...');
            const transcribedText = await geminiService.transcribeAudio(audioFile);
            setInputText(transcribedText);
            setTranscribedFrom(audioFile.name);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Transcription failed.');
            setInputText('');
          } finally {
            setIsTranscribing(false);
          }
        };
        mediaRecorderRef.current.start();
        setIsRecording(true);
      } catch (err) {
        setError('Microphone access denied.');
      }
    }
  };

  const handlePlayTTS = async (text: string) => {
    try {
      const base64Audio = await geminiService.textToSpeech(text, preferredVoice);
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }
      const audioBuffer = await decodeAudioData(decode(base64Audio), audioContextRef.current, 24000, 1);
      const source = audioContextRef.current.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(audioContextRef.current.destination);
      source.start();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Text-to-speech failed.');
    }
  };

  const WelcomeScreen = () => (
    <div className="flex flex-col items-center justify-center h-full text-center p-4">
      <div className="max-w-md animate-fade-in space-y-4">
        <div className="flex justify-center">
          <OlhoMark className="w-14 h-14" />
        </div>
        <h1 className="text-3xl font-brand font-extrabold text-[#0B1424] dark:text-[#F5F7FA] tracking-tight">Olho AI</h1>
        <p className="text-[#475569] dark:text-[#A7B0C0] text-sm leading-relaxed">
          Your culturally intelligent partner across 54 African countries. Start a conversation to bridge language and cultural nuance.
        </p>
      </div>
    </div>
  );

  const showWelcome = messages.length === 0 && !isVisualMode && !isLoading && !conversationId;

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-transparent relative">
      <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-8 custom-scrollbar pb-44">
        {showWelcome ? (
          <WelcomeScreen />
        ) : (
          <div className="max-w-4xl mx-auto space-y-6">
            {messages.length === 0 && conversationId && (
              <div className="text-center text-[#475569] dark:text-[#A7B0C0] text-sm mt-10 animate-fade-in">
                <p>This conversation is empty.</p>
                <p className="text-xs mt-1">Type a message below to start.</p>
              </div>
            )}
            {messages.map((msg) => (
              <Message
                key={msg.id}
                message={msg}
                isEditing={editingMessageId === msg.id}
                onSetEditing={setEditingMessageId}
                onSaveEdit={() => {}}
                onRegenerate={() => {}}
                onRate={onRateMessage}
                onPlayTTS={handlePlayTTS}
                isOffline={isOffline}
              />
            ))}
            {isLoading && <Message message={{ id: 0, conversation_id: 0, role: 'ai', originalText: '', created_at: '' }} isLoading={true} />}
            <div ref={messagesEndRef} className="h-4" />
          </div>
        )}
      </div>

      {/* Borderless Bottom Composer */}
      <div className="flex-shrink-0 absolute bottom-0 left-0 right-0 p-4 md:p-6 bg-gradient-to-t from-[#F6F8FC] via-[#F6F8FC]/90 dark:from-[#080B12] dark:via-[#080B12]/90 to-transparent z-20 pointer-events-none">
        <div className="max-w-4xl mx-auto pointer-events-auto">
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 overflow-x-auto mb-2 px-2">
              {attachments.map((file, index) => (
                <div key={index} className="bg-slate-900/[0.06] dark:bg-white/[0.06] px-3 py-1.5 rounded-lg flex items-center gap-2 text-xs animate-fade-in">
                  <span className="truncate max-w-[150px] text-[#0B1424] dark:text-[#F5F7FA]">{file.name}</span>
                  <button onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== index))} className="text-[#475569] dark:text-[#A7B0C0] hover:text-red-500">
                    &times;
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white/85 dark:bg-[#0B1424]/80 backdrop-blur-xl rounded-2xl shadow-xl p-3 flex flex-col gap-3 relative transition-all">
            {!isVisualMode && (
              <div className="flex items-center gap-3 px-1 overflow-x-auto no-scrollbar">
                <div className="min-w-[110px]">
                  <LanguageSelector label="From" languages={LANGUAGES} value={sourceLang} onChange={onSourceLangChange} />
                </div>
                <div className="text-[#475569] dark:text-[#A7B0C0] pt-4">→</div>
                <div className="min-w-[110px]">
                  <LanguageSelector label="To" languages={LANGUAGES} value={targetLang} onChange={onTargetLangChange} />
                </div>
                <div className="min-w-[110px]">
                  <ToneSelector label="Tone" tones={TONES} value={tone} onChange={onToneChange} />
                </div>

                <div className="ml-auto flex items-center gap-2 pt-4">
                  <button
                    onClick={() => setShowRegionSelect(!showRegionSelect)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors text-xs font-semibold ${
                      targetRegion && targetRegion !== 'General'
                        ? 'bg-[#2563EB]/10 dark:bg-[#397BFF]/15 text-[#2563EB] dark:text-[#4DE4E8]'
                        : 'bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'
                    }`}
                    title="Deep Regional Localization"
                  >
                    <ThinkingIcon className="w-3.5 h-3.5" />
                    <span className="truncate max-w-[100px]">
                      {targetRegion && targetRegion !== 'General' ? targetRegion.split('-')[0].trim() : 'Region'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {showRegionSelect && !isVisualMode && (
              <div className="px-1 pb-1 animate-fade-in">
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-[10px] font-semibold text-[#475569] dark:text-[#A7B0C0]">Specific Regional Variant</label>
                  <button
                    onClick={() => {
                      setIsCustomRegion(!isCustomRegion);
                      if (!isCustomRegion) setTargetRegion('');
                    }}
                    className="text-[11px] font-medium text-[#2563EB] dark:text-[#4DE4E8] hover:underline flex items-center gap-1"
                  >
                    {isCustomRegion ? 'Pick Preset' : 'Enter Manual'} <EditIcon className="w-3 h-3" />
                  </button>
                </div>

                {isCustomRegion ? (
                  <input
                    type="text"
                    value={targetRegion}
                    onChange={(e) => setTargetRegion(e.target.value)}
                    placeholder="Type region (e.g. Nairobi Eastlands - Sheng)"
                    className="w-full p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-lg text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50"
                    autoFocus
                  />
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {availableRegions.map((r) => (
                      <button
                        key={r}
                        onClick={() => setTargetRegion(r)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                          targetRegion === r
                            ? 'bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA]'
                            : 'bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-end gap-2 px-1">
              {!isVisualMode && (
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading}
                  className="p-2.5 text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] hover:bg-slate-900/5 dark:hover:bg-white/5 rounded-xl transition-colors"
                >
                  <AttachmentIcon className="w-5 h-5" />
                  <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" multiple />
                </button>
              )}

              <textarea
                value={inputText}
                onChange={(e) => {
                  setInputText(e.target.value);
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={isTranscribing ? 'Transcribing...' : isRecording ? 'Recording...' : 'Type your message...'}
                className="flex-1 bg-transparent py-2.5 max-h-[150px] resize-none outline-none text-sm text-[#0B1424] dark:text-[#F5F7FA] placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50 custom-scrollbar"
                rows={1}
                disabled={isTranscribing || isLoading}
              />

              {!isVisualMode && (
                <button
                  onClick={handleMicRecording}
                  disabled={isLoading}
                  className={`p-2.5 rounded-xl transition-colors ${
                    isRecording
                      ? 'bg-red-500/20 text-red-500'
                      : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] hover:bg-slate-900/5 dark:hover:bg-white/5'
                  }`}
                >
                  {isRecording ? <StopIcon className="w-5 h-5" /> : <MicrophoneIcon className="w-5 h-5" />}
                </button>
              )}

              <button
                onClick={handleSendMessage}
                disabled={isLoading || isTranscribing || (!inputText.trim() && attachments.length === 0)}
                className="p-2.5 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {isLoading ? (
                  <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : (
                  <SendIcon className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>
          {error && <div className="mt-2 text-center text-xs text-red-500 dark:text-red-400 font-medium">{error}</div>}
        </div>
      </div>
    </div>
  );
};

export default Chat;
