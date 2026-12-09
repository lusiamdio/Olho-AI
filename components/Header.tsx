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
    <header className="h-16 flex items-center justify-between px-6 bg-[#F6F8FC]/95 dark:bg-[#080B12]/95 backdrop-blur-md flex-shrink-0 z-40 sticky top-0 transition-colors duration-300">
      <div className="flex items-center gap-4">
        <button
          onClick={onToggleSidebar}
          className="p-2 text-[#475569] dark:text-[#A7B0C0] md:hidden hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors rounded-lg"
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
          <div className="hidden lg:flex items-center gap-2 text-xs font-medium text-[#475569] dark:text-[#A7B0C0]">
            <span className="text-[#0B1424] dark:text-[#F5F7FA]">{sourceLangName}</span>
            <span aria-hidden="true">→</span>
            <span className="text-[#0B1424] dark:text-[#F5F7FA]">{targetLangName}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#0891B2] dark:text-[#4DE4E8]">{tone}</span>
          </div>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="p-2 text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] rounded-lg transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-[#4DE4E8]" /> : <Moon className="w-4 h-4 text-[#2563EB]" />}
        </button>

        {currentUser && (
          <div className="flex items-center gap-3 h-8">
            <button
              onClick={onUpgradeClick}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-[#2563EB] dark:text-[#4DE4E8] text-xs font-semibold rounded-lg hover:bg-[#2563EB] dark:hover:bg-[#397BFF] hover:text-[#F5F7FA] transition-colors mr-1 whitespace-nowrap font-mono-tabular"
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
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#2563EB] to-[#0891B2] dark:from-[#397BFF] dark:to-[#4DE4E8] flex items-center justify-center font-bold text-[#F5F7FA] dark:text-[#080B12] text-xs">
                {currentUser.name.charAt(0).toUpperCase()}
              </div>
              <div className="hidden sm:block text-left">
                <p className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] leading-none">{currentUser.name}</p>
              </div>
            </button>
            <button
              onClick={onLogout}
              className="p-2 text-[#475569] dark:text-[#A7B0C0] hover:text-red-500 dark:hover:text-red-400 rounded-lg transition-colors"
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
