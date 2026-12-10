import React, { useState, useMemo } from 'react';
import { Blocks, FileSignature, GitBranch } from 'lucide-react';
import type { Conversation, User, TranslationMode, View, TokenWallet } from '../types';
import {
  SearchIcon, LibraryIcon, PriceTagIcon,
  MeetingIcon, LiveIcon, DocIcon, GlobeIcon,
  EmailIcon, MicrophoneIcon, TranslateIcon,
  CloseIcon, UserIcon,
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
        ? 'text-[#2563EB] dark:text-[#4DE4E8] font-semibold'
        : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'
    } ${disabled ? 'opacity-30 cursor-not-allowed' : ''}`}
  >
    <div className={`transition-colors ${isActive ? 'text-[#2563EB] dark:text-[#4DE4E8]' : 'text-[#475569] dark:text-[#A7B0C0] group-hover:text-[#0B1424] dark:group-hover:text-[#F5F7FA]'}`}>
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
        bg-[#F6F8FC] dark:bg-[#080B12] md:bg-transparent md:dark:bg-transparent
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
            className="md:hidden p-1.5 text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]"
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
          className="w-full h-10 bg-[#2563EB] dark:bg-[#397BFF] hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] text-[#F5F7FA] text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <PlusIcon />
          <span>New Localization Brief</span>
        </button>

        <div className="relative group">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#475569] dark:text-[#A7B0C0]" />
          <input
            type="text"
            placeholder="Filter workspace tools..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-9 pl-8 pr-3 rounded-lg text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50 transition-all"
          />
        </div>
      </div>

      {/* Main Navigation Sections */}
      <div className="flex-1 overflow-y-auto px-3 space-y-6 custom-scrollbar pb-6">
        <div>
          <h4 className="px-3 mb-2 text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0]">Operations & Studio</h4>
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
          <h4 className="px-3 mb-2 text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0]">Intelligence</h4>
          <div className="space-y-0.5">
            {navMatchesSearch('Live Translation') && (
              <NavButton label="Live Translation" icon={<TranslateIcon className="w-4 h-4" />} isActive={currentView === 'liveTranslate'} onClick={() => { onSetView('liveTranslate'); setIsOpen(false); }} disabled={isOffline} />
            )}
            {navMatchesSearch('Document Analyzer') && (
              <NavButton label="Document Analyzer" icon={<DocIcon className="w-4 h-4" />} isActive={currentView === 'docAnalyzer'} onClick={() => { onSetView('docAnalyzer'); setIsOpen(false); }} disabled={isOffline} />
            )}
            {navMatchesSearch('Web Research') && (
              <NavButton label="Web Research" icon={<GlobeIcon className="w-4 h-4" />} isActive={currentView === 'research'} onClick={() => { onSetView('research'); setIsOpen(false); }} disabled={isOffline} />
            )}
            {navMatchesSearch('Research Pipeline') && (
              <NavButton label="Research Pipeline" icon={<GitBranch className="w-4 h-4" />} isActive={currentView === 'researchPipeline'} onClick={() => { onSetView('researchPipeline'); setIsOpen(false); }} disabled={isOffline} />
            )}
          </div>
        </div>

        <div>
          <h4 className="px-3 mb-2 text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0]">Professional</h4>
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
      </div>

      {/* Bottom Meta Sections */}
      <div className="p-3 space-y-1">
        <NavButton label="My Profile" icon={<UserIcon className="w-4 h-4" />} isActive={currentView === 'profile'} onClick={() => { onSetView('profile'); setIsOpen(false); }} />
        <NavButton label="Library" icon={<LibraryIcon className="w-4 h-4" />} isActive={currentView === 'library'} onClick={() => { onShowLibrary(); setIsOpen(false); }} />
        <NavButton label="Integrations" icon={<Blocks className="w-4 h-4" />} isActive={currentView === 'integrations'} onClick={() => { onSetView('integrations'); setIsOpen(false); }} />
        <NavButton label="Tokens & Billing" icon={<PriceTagIcon className="w-4 h-4" />} isActive={currentView === 'pricing'} onClick={() => { onShowPricing(); setIsOpen(false); }} />

        <div className="mt-2 px-3 py-2.5 rounded-xl flex items-center justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <span className="text-[10px] text-[#475569] dark:text-[#A7B0C0] font-medium">Available Tokens</span>
            <span className="text-xs font-bold font-mono-tabular text-[#0891B2] dark:text-[#4DE4E8]">
              {availableTokens.toLocaleString()} left
            </span>
          </div>
          <button
            onClick={onUpgrade}
            className="text-[10px] font-semibold text-[#F5F7FA] bg-[#2563EB] dark:bg-[#397BFF] hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap"
          >
            Buy Tokens
          </button>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
