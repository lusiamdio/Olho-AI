import React, { useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { ChatMessage, GroundingSource, LinguisticAnalysis } from '../types';
import { AttachmentIcon, VolumeUpIcon, GlobeIcon, MicrophoneIcon, PronunciationIcon, EditIcon, ThinkingIcon } from './Icons';
import { safeHttpUrl } from '../services/tokenClient';

interface MessageProps {
  message: ChatMessage;
  isLoading?: boolean;
  isEditing?: boolean;
  onSetEditing?: (id: number | null) => void;
  onSaveEdit?: (id: number, newText: string) => void;
  onRegenerate?: (id: number) => void;
  onRate?: (id: number, rating: 'good' | 'bad') => void;
  onPlayTTS?: (text: string) => void;
  isOffline?: boolean;
}

const WifiOffIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18m-9-9v.01M4.879 4.879A12.034 12.034 0 0112 3c4.793 0 9.11 2.735 11.121 6.879M9.284 14.716a4.5 4.5 0 016.032-2.43M1.879 9.121A12.013 12.013 0 012.879 6.879m16.242 10.242a12.013 12.013 0 01-1.001 2.243m-2.242 1.001a11.96 11.96 0 01-13.04-13.04" />
  </svg>
);

const CopyIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 3.75H18.5a1.125 1.125 0 011.125 1.125v9.75M9.75 3.75v13.5H3.375" />
  </svg>
);

const RegenerateIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0011.664 0l3.181-3.183m-3.181-4.991v4.99" />
  </svg>
);

const ThumbsUpIcon = ({ filled }: { filled: boolean }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={`w-4 h-4 ${filled ? 'fill-current text-[#896A39] dark:text-[#DDBB82]' : 'fill-none'}`}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M6.633 10.5c.806 0 1.533-.422 2.031-1.08a9.041 9.041 0 012.861-2.4c.723-.384 1.35-.956 1.653-1.715a4.498 4.498 0 00.322-1.672V3a.75.75 0 01.75-.75A2.25 2.25 0 0116.5 4.5c0 1.152-.26 2.243-.723 3.218-.266.558.107 1.282.725 1.282h3.126c1.026 0 1.945.694 2.054 1.715.045.422.068.85.068 1.285a11.95 11.95 0 01-2.649 7.521c-.388.482-.987.729-1.605.729H13.48c-.483 0-.964-.078-1.423-.23l-3.114-1.04a4.501 4.501 0 00-1.423-.23H5.904M6.633 10.5v-1.86m0 1.86c-.43.032-.848.113-1.228.265A4.501 4.501 0 004.21 12H4.5c.828 0 1.5.672 1.5 1.5v3.75c0 .828-.672 1.5-1.5 1.5H2.25a.75.75 0 01-.75-.75v-6a.75.75 0 01.75-.75h2.25c.43 0 .848.113 1.228.265z" />
  </svg>
);

const ThumbsDownIcon = ({ filled }: { filled: boolean }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={`w-4 h-4 ${filled ? 'fill-current text-[#5C5447] dark:text-[#B5AEA0]' : 'fill-none'}`}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M7.477 13.917c-.806 0-1.533.422-2.031 1.08a9.04 9.04 0 00-2.86 2.4c-.723.384-1.35.956-1.653 1.715a4.498 4.498 0 00-.322 1.672V21a.75.75 0 00.75.75c.75 0 1.5-.224 2.176-.642a4.5 4.5 0 001.28-.678 4.5 4.5 0 001.28.678c.676.418 1.426.642 2.176.642a.75.75 0 00.75-.75v-1.313c0-.693-.257-1.355-.723-1.848-.266-.558.107-1.282.725-1.282h3.126c1.026 0 1.945-.694 2.054-1.715.045-.422.068.85.068-1.285a11.95 11.95 0 00-2.649-7.521c-.388-.482-.987.729-1.605-.729H13.48c-.483 0-.964-.078-1.423-.23l-3.114-1.04a4.501 4.501 0 00-1.423-.23H5.904M7.477 13.917v1.86m0-1.86c.43-.032.848-.113 1.228-.265A4.501 4.501 0 0110.79 12H11.25c.828 0 1.5-.672 1.5-1.5v-3.75c0-.828-.672-1.5-1.5-1.5H8.25a.75.75 0 00-.75.75v6c0 .414.336.75.75.75h2.25c.43 0 .848.113 1.228.265z" />
  </svg>
);

const MarkdownRenderer: React.FC<{ content: string }> = ({ content }) => {
  const rawHtml = marked.parse(content, { gfm: true, breaks: true }) as string;
  const sanitizedHtml = DOMPurify.sanitize(rawHtml, { USE_PROFILES: { html: true } });
  return <div className="prose max-w-none" dangerouslySetInnerHTML={{ __html: sanitizedHtml }} />;
};

const LinguisticInsights: React.FC<{ analysis: LinguisticAnalysis }> = ({ analysis }) => {
  if (!analysis) return null;
  return (
    <details className="group/linguistics mt-4 pt-2">
      <summary className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] flex items-center gap-1.5 cursor-pointer hover:underline list-none mb-2 transition-colors">
        <ThinkingIcon className="w-4 h-4" />
        <span>Deep Linguistic Analysis</span>
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3 h-3 transition-transform group-open/linguistics:rotate-90 ml-auto">
          <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
        </svg>
      </summary>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2 animate-fade-in p-4 rounded-xl">
        <div className="space-y-2">
          <h5 className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Structural Features</h5>
          {analysis.structural?.tonality && (
            <div className="text-xs text-[#171B1C] dark:text-[#F2EFE8]"><span className="text-[#896A39] dark:text-[#DDBB82] font-semibold">Tonality:</span> {analysis.structural.tonality}</div>
          )}
          {analysis.structural?.nounClasses && (
            <div className="text-xs text-[#171B1C] dark:text-[#F2EFE8]"><span className="text-[#896A39] dark:text-[#DDBB82] font-semibold">Class Systems:</span> {analysis.structural.nounClasses}</div>
          )}
          {analysis.structural?.phonetics && (
            <div className="text-xs text-[#171B1C] dark:text-[#F2EFE8]"><span className="text-[#896A39] dark:text-[#DDBB82] font-semibold">Phonetics:</span> {analysis.structural.phonetics}</div>
          )}
        </div>
        <div className="space-y-2">
          <h5 className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Sociolinguistic Context</h5>
          {analysis.sociolinguistic?.intellectualization && (
            <div className="text-xs text-[#171B1C] dark:text-[#F2EFE8]"><span className="text-[#896A39] dark:text-[#DDBB82] font-semibold">Intellectualization:</span> {analysis.sociolinguistic.intellectualization}</div>
          )}
          {analysis.sociolinguistic?.translanguaging && (
            <div className="text-xs text-[#171B1C] dark:text-[#F2EFE8]"><span className="text-[#896A39] dark:text-[#DDBB82] font-semibold">Translanguaging:</span> {analysis.sociolinguistic.translanguaging}</div>
          )}
          {analysis.sociolinguistic?.culturalContext && (
            <div className="text-xs text-[#171B1C] dark:text-[#F2EFE8]"><span className="text-[#896A39] dark:text-[#DDBB82] font-semibold">Cultural Context:</span> {analysis.sociolinguistic.culturalContext}</div>
          )}
        </div>
      </div>
    </details>
  );
};

const GroundingSources: React.FC<{ sources: GroundingSource[] }> = ({ sources }) => (
  <details className="group/sources mt-4 pt-2">
    <summary className="text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0] flex items-center gap-1.5 cursor-pointer hover:text-[#171B1C] dark:hover:text-[#F2EFE8] list-none mb-2 transition-colors">
      <GlobeIcon className="w-4 h-4" />
      <span>Sources ({sources.length})</span>
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3 h-3 transition-transform group-open/sources:rotate-90 ml-auto">
        <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
      </svg>
    </summary>
    <div className="flex flex-col gap-2 mt-2 pl-1 animate-fade-in">
      {sources.map((source, index) => {
        const safeUri = safeHttpUrl(source.uri);
        if (!safeUri) {
          return (
            <div key={index} className="flex flex-col px-3 py-2 rounded-lg">
              <span className="text-xs font-medium text-[#171B1C] dark:text-[#F2EFE8] truncate">
                {source.title || 'Web Source'}
              </span>
            </div>
          );
        }
        return (
          <a
            href={safeUri}
            key={index}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col px-3 py-2 rounded-lg transition-all group/link"
          >
            <span className="text-xs font-medium text-[#171B1C] dark:text-[#F2EFE8] group-hover/link:text-[#896A39] dark:group-hover/link:text-[#DDBB82] truncate transition-colors">
              {source.title || 'Web Source'}
            </span>
            <span className="text-[10px] text-[#5C5447] dark:text-[#B5AEA0] truncate font-mono opacity-80">
              {safeUri}
            </span>
          </a>
        );
      })}
    </div>
  </details>
);

const UserMessage: React.FC<{
  message: ChatMessage;
  isEditing: boolean;
  onSetEditing: (id: number | null) => void;
  onSaveEdit: (id: number, newText: string) => void;
}> = ({ message, isEditing, onSetEditing, onSaveEdit }) => {
  const [editText, setEditText] = useState(message.originalText);

  const handleSave = () => {
    onSaveEdit(message.id, editText);
    onSetEditing(null);
  };

  return (
    <div className="flex justify-end animate-fade-in">
      <div className="group relative max-w-xl">
        <div className="bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] p-3.5 rounded-2xl rounded-br-sm">
          {isEditing ? (
            <div>
              <textarea
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                className="w-full p-2 rounded-md focus:ring-2 focus:ring-current/40 outline-none text-sm text-[#F2EFE8] dark:text-[#171B1C]"
                rows={3}
                autoFocus
              />
              <div className="flex justify-end gap-2 mt-2">
                <button onClick={() => onSetEditing(null)} className="text-xs px-2.5 py-1 rounded">Cancel</button>
                <button onClick={handleSave} className="text-xs px-2.5 py-1 rounded text-[#F2EFE8] dark:text-[#171B1C] font-semibold">Save</button>
              </div>
            </div>
          ) : (
            <p className="text-sm sm:text-base whitespace-pre-wrap">{message.originalText}</p>
          )}
          {message.attachments && message.attachments.length > 0 && (
            <ul className="mt-2 pt-2 space-y-1">
              {message.attachments.map((file, index) => (
                <li key={index} className="flex items-center gap-2 text-xs text-[#F2EFE8]/85 dark:text-[#171B1C]/85">
                  <AttachmentIcon className="w-3.5 h-3.5" />
                  <span>{file.name}</span>
                </li>
              ))}
            </ul>
          )}
          {message.originalAudioFileName && (
            <div className="mt-2 pt-2 flex items-center gap-2 text-xs text-[#F2EFE8]/85 dark:text-[#171B1C]/85">
              <MicrophoneIcon className="w-3.5 h-3.5" />
              <span>
                Transcribed from: <em className="italic">{message.originalAudioFileName}</em>
              </span>
            </div>
          )}
        </div>
        {!isEditing && (
          <div className="mt-1 flex justify-end md:absolute md:left-[-36px] md:top-1/2 md:-translate-y-1/2 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
            <button
              onClick={() => onSetEditing(message.id)}
              className="p-2 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] rounded-full transition-colors"
              title="Edit"
            >
              <EditIcon className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

const AIMessage: React.FC<{
  message: ChatMessage;
  onRegenerate: (id: number) => void;
  onRate: (id: number, rating: 'good' | 'bad') => void;
  onPlayTTS: (text: string) => void;
  isOffline?: boolean;
}> = ({ message, onRegenerate, onRate, onPlayTTS, isOffline = false }) => {
  const handleCopy = (text: string) => navigator.clipboard.writeText(text);
  const textToPlay = message.translation ? message.translation.culturallyAwareTranslation : message.originalText;

  return (
    <div className="flex justify-start animate-fade-in">
      <div className="group relative max-w-2xl">
        <div className="text-[#171B1C] dark:text-[#F2EFE8] py-2">
          {message.isOfflineTranslation && (
            <div className="flex items-center gap-2 text-xs text-[#896A39] dark:text-[#DDBB82] mb-2">
              <WifiOffIcon className="w-4 h-4" />
              <span>Basic Offline Translation</span>
            </div>
          )}
          {message.translation ? (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] mb-1.5">
                  Culturally Adapted Translation
                </h3>
                <div className="text-[#171B1C] dark:text-[#F2EFE8]">
                  <MarkdownRenderer content={message.translation.culturallyAwareTranslation} />
                </div>

                {message.translation.pronunciation && (
                  <div className="mt-3">
                    <h4 className="text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0] mb-1 flex items-center gap-1.5">
                      <PronunciationIcon className="w-4 h-4" />
                      Pronunciation Guide
                    </h4>
                    <p className="text-sm text-[#171B1C] dark:text-[#F2EFE8] font-mono-tabular">
                      {message.translation.pronunciation}
                    </p>
                  </div>
                )}
              </div>

              {message.translation.linguisticAnalysis && (
                <LinguisticInsights analysis={message.translation.linguisticAnalysis} />
              )}

              <details className="group/details">
                <summary className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] cursor-pointer hover:text-[#171B1C] dark:hover:text-[#F2EFE8] list-none flex items-center mt-2">
                  View Translation Details
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3.5 h-3.5 ml-1.5 transition-transform group-open/details:rotate-90">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                  </svg>
                </summary>
                <div className="mt-3 space-y-3 animate-fade-in">
                  <div>
                    <h4 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-1">Direct Translation</h4>
                    <div className="text-sm text-[#5C5447] dark:text-[#B5AEA0] italic">
                      <MarkdownRenderer content={message.translation.directTranslation} />
                    </div>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-1">Explanation of Nuances</h4>
                    <div className="text-sm text-[#5C5447] dark:text-[#B5AEA0]">
                      <MarkdownRenderer content={message.translation.explanation} />
                    </div>
                  </div>
                </div>
              </details>
            </div>
          ) : (
            <MarkdownRenderer content={message.originalText} />
          )}
          {message.imageURL && <img src={message.imageURL} alt="Generated content" className="mt-3 rounded-xl" />}

          {message.groundingSources && message.groundingSources.length > 0 && (
            <GroundingSources sources={message.groundingSources} />
          )}

          {/* Action Bar */}
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            <button onClick={() => handleCopy(textToPlay)} className="p-2 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] rounded-lg transition-colors" title="Copy">
              <CopyIcon />
            </button>
            <button onClick={() => onRegenerate(message.id)} disabled={isOffline} className="p-2 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] rounded-lg disabled:opacity-40 transition-colors" title={isOffline ? 'Unavailable offline' : 'Regenerate'}>
              <RegenerateIcon />
            </button>
            <button onClick={() => onPlayTTS(textToPlay)} disabled={isOffline} className="p-2 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] rounded-lg disabled:opacity-40 transition-colors" title={isOffline ? 'Unavailable offline' : 'Listen'}>
              <VolumeUpIcon className="w-4 h-4" />
            </button>
            <button onClick={() => onRate(message.id, 'good')} className={`p-2 rounded-lg transition-colors ${message.rating === 'good' ? 'text-[#896A39] dark:text-[#DDBB82]' : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'}`} title="Good">
              <ThumbsUpIcon filled={message.rating === 'good'} />
            </button>
            <button onClick={() => onRate(message.id, 'bad')} className="p-2 rounded-lg text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors" title="Bad">
              <ThumbsDownIcon filled={message.rating === 'bad'} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const LoadingMessage: React.FC = () => (
  <div className="flex justify-start animate-fade-in">
    <div className="py-3 flex flex-col gap-2">
      <div className="flex items-center space-x-1.5">
        <span className="h-2 w-2 bg-[#896A39] dark:bg-[#DDBB82] rounded-full animate-bounce [animation-delay:-0.3s]" />
        <span className="h-2 w-2 bg-[#896A39] dark:bg-[#DDBB82] rounded-full animate-bounce [animation-delay:-0.15s]" />
        <span className="h-2 w-2 bg-[#896A39] dark:bg-[#DDBB82] rounded-full animate-bounce" />
      </div>
      <p className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0]">Olho AI is synthesizing...</p>
    </div>
  </div>
);

export const Message: React.FC<MessageProps> = ({
  message,
  isLoading = false,
  isEditing = false,
  onSetEditing = () => {},
  onSaveEdit = () => {},
  onRegenerate = () => {},
  onRate = () => {},
  onPlayTTS = () => {},
  isOffline = false,
}) => {
  if (isLoading) return <LoadingMessage />;
  if (message.role === 'user') {
    return <UserMessage message={message} isEditing={isEditing} onSetEditing={onSetEditing} onSaveEdit={onSaveEdit} />;
  }
  return <AIMessage message={message} onRegenerate={onRegenerate} onRate={onRate} onPlayTTS={onPlayTTS} isOffline={isOffline} />;
};