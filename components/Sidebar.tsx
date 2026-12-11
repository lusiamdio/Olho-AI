import React, { useState, useMemo } from 'react';
import { Blocks, FileSignature, GitBranch } from 'lucide-react';
import type { Conversation, User, TranslationMode, View, TokenWallet } from '../types';
import {
  SearchIcon, LibraryIcon, PriceTagIcon,
  MeetingIcon, LiveIcon, DocIcon, GlobeIcon,
  EmailIcon, MicrophoneIcon, TranslateIcon,
  CloseIcon, UserIcon, TrashIcon,
} from './Icons';
import OlhoLogo from './olho/OlhoLogo';

const PlusIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
  </svg>
);

interface SidebarProps {
  conversations: Omit<Conversation, 'messages'>[];
  currentConversationId: number | null;
  currentView: View;
  currentMode: TranslationMode;
  onNewChat: () => void;
  onSelectConversation: (id: number) => void;
  onDeleteConversation: (id: number) => void;
  onShowLibrary: () => void;
  onShowPricing: () => void;
  onChooseAddon: (addonName: string) => void;
  onSetMode: (mode: TranslationMode) => void;
  onSetView: (view: View) => void;
  currentUser: User | null;
  wallet: TokenWallet | null;
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  onUpgrade: () => void;
  isOffline: boolean;
  offlinePacks: string[];
  onToggleOfflinePack: (langCode: string) => void;
}

const NavButton: React.FC<{
  label: string;
  icon: React.ReactNode;
  isActive: boolean;
  onClick: () => void;
  badgeText?: string;
  disabled?: boolean;
}> = ({ label, icon, isActive, onClick, badgeText, disabled }) => (
  <button
    onClick={onClick}
    className={`flex items-center gap-3 w-full px-3 py-2 rounded-lg text-[13px] font-medium transition-colors group relative ${
      isActive
        ? 'text-[#896A39] dark:text-[#DDBB82] font-semibold'
        : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
    } ${disabled ? 'opacity-30 cursor-not-allowed' : ''}`}
  >
    <div className={`transition-colors ${isActive ? 'text-[#896A39] dark:text-[#DDBB82]' : 'text-[#5C5447] dark:text-[#B5AEA0] group-hover:text-[#171B1C] dark:group-hover:text-[#F2EFE8]'}`}>
      {icon}
    </div>
    <span className="flex-1 text-left truncate">{label}</span>
    {badgeText && (
      <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
        {badgeText}
      </span>
    )}
  </button>
);

const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  currentConversationId,
  currentView,
  currentMode,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onShowLibrary,
  onShowPricing,
  onSetMode,
  onSetView,
  currentUser,
  wallet,
  isOpen,
  setIsOpen,
  onUpgrade,
  isOffline,
  offlinePacks,
  onToggleOfflinePack,
}) => {
  const [searchTerm, setSearchTerm] = useState('');

  const filteredConversations = useMemo(() => {
    if (!conversations) return [];
    if (!searchTerm) return conversations;
    return conversations.filter((c) => (c.title || 'Untitled').toLowerCase().includes(searchTerm.toLowerCase()));
  }, [conversations, searchTerm]);

  const availableTokens = wallet?.availableTokens ?? currentUser?.token_balance ?? 1000;

  const handleFeatureClick = (action: () => void) => {
    action();
    setIsOpen(false);
  };

  const navMatchesSearch = (label: string) =>
    !searchTerm.trim() || label.toLowerCase().includes(searchTerm.trim().toLowerCase());

  return (
    <aside
      className={`
        fixed md:relative inset-y-0 left-0 z-50 w-64
        bg-[#F2EFE8] dark:bg-[#171B1C] md:bg-transparent md:dark:bg-transparent
        flex flex-col transform transition-all duration-300 ease-in-out
        ${isOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0 h-screen overflow-hidden
      `}
    >
      {/* Header: Brand & New Project */}
      <div className="p-4 space-y-4">
        <div className="flex items-center justify-between mb-1">
          <OlhoLogo size="sm" />
          <button
            onClick={() => setIsOpen(false)}
            className="md:hidden p-1.5 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]"
            aria-label="Close sidebar"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <button
          onClick={() => {
            onNewChat();
            setIsOpen(false);
          }}
          className="w-full h-10 bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <PlusIcon />
          <span>New Localization Brief</span>
        </button>

        <div className="relative group">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#5C5447] dark:text-[#B5AEA0]" />
          <input
            type="text"
            placeholder="Filter workspace tools..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-9 pl-8 pr-3 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50 transition-all"
          />
        </div>
      </div>

      {/* Main Navigation Sections */}
      <div className="flex-1 overflow-y-auto px-3 space-y-6 custom-scrollbar pb-6">
        <div>
          <h4 className="px-3 mb-2 text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Operations & Studio</h4>
          <div className="space-y-0.5">
            {navMatchesSearch('Localization Studio') && (
              <NavButton
                label="Localization Studio"
                icon={<TranslateIcon className="w-4 h-4" />}
                isActive={currentView === 'chat' && currentMode === 'studio'}
                onClick={() => { onSetView('chat'); onSetMode('studio'); setIsOpen(false); }}
              />
            )}
            {navMatchesSearch('Live Conversation') && (
              <NavButton
                label="Live Conversation"
                icon={<LiveIcon className="w-4 h-4" />}
                isActive={currentView === 'live'}
                onClick={() => handleFeatureClick(() => onSetView('live'))}
                disabled={isOffline}
              />
            )}
            {navMatchesSearch('Audio Transcriber') && (
              <NavButton
                label="Audio Transcriber"
                icon={<MicrophoneIcon className="w-4 h-4" />}
                isActive={currentView === 'chat' && currentMode === 'transcriber'}
                onClick={() => handleFeatureClick(() => onSetMode('transcriber'))}
                disabled={isOffline}
              />
            )}
          </div>
        </div>

        <div>
          <h4 className="px-3 mb-2 text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Intelligence</h4>
          <div className="space-y-0.5">
            {navMatchesSearch('Live Translation') && (
              <NavButton label="Live Translation" icon={<TranslateIcon className="w-4 h-4" />} isActive={currentView === 'liveTranslate'} onClick={() => { onSetView('liveTranslate'); setIsOpen(false); }} disabled={isOffline} />
            )}
            {navMatchesSearch('Document Analyzer') && (
              <NavButton label="Document Analyzer" icon={<DocIcon className="w-4 h-4" />} isActive={currentView === 'docAnalyzer'} onClick={() => { onSetView('docAnalyzer'); setIsOpen(false); }} disabled={isOffline} />
            )}
            {navMatchesSearch('Research Pipeline') && (
              <NavButton label="Research Pipeline" icon={<GitBranch className="w-4 h-4" />} isActive={currentView === 'researchPipeline'} onClick={() => { onSetView('researchPipeline'); setIsOpen(false); }} disabled={isOffline} />
            )}
          </div>
        </div>

        <div>
          <h4 className="px-3 mb-2 text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Professional</h4>
          <div className="space-y-0.5">
            {navMatchesSearch('Contracts') && (
              <NavButton label="Contracts" icon={<FileSignature className="w-4 h-4" />} isActive={currentView === 'contracts'} onClick={() => { onSetView('contracts'); setIsOpen(false); }} disabled={isOffline} />
            )}
            {navMatchesSearch('Email Localization') && (
              <NavButton label="Email Localization" icon={<EmailIcon className="w-4 h-4" />} isActive={currentView === 'chat' && currentMode === 'email'} onClick={() => handleFeatureClick(() => onSetMode('email'))} disabled={isOffline} />
            )}
            {navMatchesSearch('Meeting Insights') && (
              <NavButton label="Meeting Insights" icon={<MeetingIcon className="w-4 h-4" />} isActive={currentView === 'chat' && currentMode === 'meetings'} onClick={() => handleFeatureClick(() => onSetMode('meetings'))} badgeText="Free" disabled={isOffline} />
            )}
          </div>
        </div>

        {filteredConversations.length > 0 && (
          <div>
            <h4 className="px-3 mb-2 text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Recent Briefs</h4>
            <div className="space-y-0.5">
              {filteredConversations.slice(0, 8).map((conv) => {
                const isSelected = currentConversationId === conv.id && currentView === 'chat' && currentMode === 'studio';
                return (
                  <div
                    key={conv.id}
                    className={`group flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-colors ${
                      isSelected
                        ? 'text-[#896A39] dark:text-[#DDBB82] font-semibold'
                        : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation(conv.id);
                        setIsOpen(false);
                      }}
                      className="flex-1 text-left truncate"
                      title={conv.title || 'Localization brief'}
                    >
                      <span className="block truncate">{conv.title || 'Untitled Brief'}</span>
                      <span className="block text-[10px] font-mono-tabular opacity-75 uppercase">
                        {conv.source_lang || 'en'} → {conv.target_lang || 'sw'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteConversation(conv.id);
                      }}
                      aria-label={`Delete ${conv.title || 'brief'}`}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:text-red-500 transition-opacity shrink-0"
                    >
                      <TrashIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <h4 className="px-3 mb-2 text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Offline Dictionaries</h4>
          <div className="px-3 flex flex-wrap gap-1.5">
            {[
              { code: 'sw', label: 'Swahili' },
              { code: 'yo', label: 'Yoruba' },
            ].map((pack) => {
              const enabled = offlinePacks.includes(pack.code);
              return (
                <button
                  key={pack.code}
                  type="button"
                  onClick={() => onToggleOfflinePack(pack.code)}
                  aria-pressed={enabled}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    enabled
                      ? 'bg-[#896A39]/15 dark:bg-[#C9A66B]/20 text-[#896A39] dark:text-[#DDBB82] font-semibold'
                      : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                  }`}
                >
                  {pack.label} {enabled ? '✓' : ''}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Meta Sections */}
      <div className="p-3 space-y-1">
        <NavButton label="My Profile" icon={<UserIcon className="w-4 h-4" />} isActive={currentView === 'profile'} onClick={() => { onSetView('profile'); setIsOpen(false); }} />
        <NavButton label="Library" icon={<LibraryIcon className="w-4 h-4" />} isActive={currentView === 'library'} onClick={() => { onShowLibrary(); setIsOpen(false); }} />
        <NavButton label="Integrations" icon={<Blocks className="w-4 h-4" />} isActive={currentView === 'integrations'} onClick={() => { onSetView('integrations'); setIsOpen(false); }} />
        <NavButton label="Tokens & Billing" icon={<PriceTagIcon className="w-4 h-4" />} isActive={currentView === 'pricing'} onClick={() => { onShowPricing(); setIsOpen(false); }} />

        <div className="mt-2 px-3 py-2.5 rounded-xl flex items-center justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <span className="text-[10px] text-[#5C5447] dark:text-[#B5AEA0] font-medium">Available Tokens</span>
            <span className="text-xs font-bold font-mono-tabular text-[#896A39] dark:text-[#DDBB82]">
              {availableTokens.toLocaleString()} left
            </span>
          </div>
          <button
            onClick={onUpgrade}
            className="text-[10px] font-semibold text-[#F2EFE8] dark:text-[#171B1C] bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap"
          >
            Buy Tokens
          </button>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
