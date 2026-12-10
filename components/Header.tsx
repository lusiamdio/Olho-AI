import React from 'react';
import { Sun, Moon } from 'lucide-react';
import type { User, TokenWallet } from '../types';
import { MenuIcon, LogoutIcon, BoltIcon } from './Icons';
import OlhoLogo from './olho/OlhoLogo';
import { useTheme } from '../contexts/ThemeContext';

interface HeaderProps {
  sourceLangName?: string;
  targetLangName?: string;
  isChatActive: boolean;
  currentUser: User | null;
  wallet: TokenWallet | null;
  onUpgradeClick: () => void;
  onProfileClick: () => void;
  tone?: string;
  onToggleSidebar: () => void;
  isOffline: boolean;
  onLogout: () => void;
}

const Header: React.FC<HeaderProps> = ({
  sourceLangName,
  targetLangName,
  isChatActive,
  currentUser,
  wallet,
  onUpgradeClick,
  onProfileClick,
  tone,
  onToggleSidebar,
  onLogout,
}) => {
  const { theme, toggleTheme } = useTheme();
  const availableTokens = wallet?.availableTokens ?? currentUser?.token_balance ?? 1000;

  return (
    <header className="h-16 flex items-center justify-between px-6 bg-[#F2EFE8]/95 dark:bg-[#171B1C]/95 backdrop-blur-md flex-shrink-0 z-40 sticky top-0 transition-colors duration-300">
      <div className="flex items-center gap-4">
        <button
          onClick={onToggleSidebar}
          className="p-2 text-[#5C5447] dark:text-[#B5AEA0] md:hidden hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors rounded-lg"
          aria-label="Open menu"
        >
          <MenuIcon className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-3 md:hidden">
          <OlhoLogo size="sm" />
        </div>
      </div>

      <div className="flex items-center gap-4">
        {isChatActive && sourceLangName && targetLangName && (
          <div className="hidden lg:flex items-center gap-2 text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0]">
            <span className="text-[#171B1C] dark:text-[#F2EFE8]">{sourceLangName}</span>
            <span aria-hidden="true">→</span>
            <span className="text-[#171B1C] dark:text-[#F2EFE8]">{targetLangName}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#896A39] dark:text-[#DDBB82]">{tone}</span>
          </div>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="p-2 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] rounded-lg transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-[#DDBB82]" /> : <Moon className="w-4 h-4 text-[#896A39]" />}
        </button>

        {currentUser && (
          <div className="flex items-center gap-3 h-8">
            <button
              onClick={onUpgradeClick}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-[#896A39] dark:text-[#DDBB82] text-xs font-semibold rounded-lg hover:bg-[#896A39] dark:hover:bg-[#C9A66B] hover:text-[#F2EFE8] dark:hover:text-[#171B1C] transition-colors mr-1 whitespace-nowrap font-mono-tabular"
              title="View or buy Olho AI tokens ($0.89 / 100 tokens)"
            >
              <BoltIcon className="w-3.5 h-3.5" />
              <span>{availableTokens.toLocaleString()} tokens</span>
              <span className="opacity-70">· Top up</span>
            </button>
            <button
              onClick={onProfileClick}
              className="flex items-center gap-2 group cursor-pointer hover:opacity-85 transition-opacity"
            >
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#896A39] to-[#7C6236] dark:from-[#C9A66B] dark:to-[#DDBB82] flex items-center justify-center font-bold text-[#F2EFE8] dark:text-[#171B1C] text-xs">
                {currentUser.name.charAt(0).toUpperCase()}
              </div>
              <div className="hidden sm:block text-left">
                <p className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] leading-none">{currentUser.name}</p>
              </div>
            </button>
            <button
              onClick={onLogout}
              className="p-2 text-[#5C5447] dark:text-[#B5AEA0] hover:text-red-500 dark:hover:text-red-400 rounded-lg transition-colors"
              title="Sign Out"
            >
              <LogoutIcon className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};

export default Header;
