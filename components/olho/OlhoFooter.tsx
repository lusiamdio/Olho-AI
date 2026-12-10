import React from 'react';
import { Sun, Moon } from 'lucide-react';
import OlhoLogo from './OlhoLogo';
import { useTheme } from '../../contexts/ThemeContext';
import type { View } from '../../types';

interface OlhoFooterProps {
  onScrollToSection: (sectionId: string) => void;
  onOpenPage: (view: View) => void;
  onGetStarted: () => void;
}

const OlhoFooter: React.FC<OlhoFooterProps> = ({
  onScrollToSection,
  onOpenPage,
  onGetStarted,
}) => {
  const { theme, toggleTheme } = useTheme();

  return (
    <footer className="text-[#5C5447] dark:text-[#B5AEA0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
          {/* Brand Column */}
          <div className="md:col-span-5 space-y-3">
            <OlhoLogo size="md" />
            <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0] max-w-sm">
              Intelligence without cultural boundaries.
            </p>
          </div>

          {/* Primary Navigation */}
          <div className="md:col-span-4 space-y-3">
            <p className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Navigation</p>
            <div className="grid grid-cols-2 gap-y-2.5 gap-x-6 text-sm">
              <button onClick={() => onScrollToSection('engine-section')} className="text-left hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors">
                Platform
              </button>
              <button onClick={() => onScrollToSection('discovery-section')} className="text-left hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors">
                Solutions
              </button>
              <button onClick={() => onScrollToSection('empower-section')} className="text-left hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors">
                Industries
              </button>
              <button onClick={() => onOpenPage('about')} className="text-left hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors">
                About
              </button>
              <button onClick={() => onOpenPage('testimonials')} className="text-left hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors">
                Insights
              </button>
              <button onClick={onGetStarted} className="text-left text-[#896A39] dark:text-[#DDBB82] font-medium hover:underline transition-colors">
                Get Started
              </button>
            </div>
          </div>

          {/* Connect & Legal */}
          <div className="md:col-span-3 space-y-3">
            <p className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Connect</p>
            <div className="flex flex-col gap-2.5 text-sm">
              <a
                href="https://www.linkedin.com"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors w-fit"
              >
                LinkedIn
              </a>
              <a
                href="https://x.com"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors w-fit"
              >
                X
              </a>
              <a
                href="mailto:contact@olho.ai"
                className="hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors w-fit"
              >
                Email
              </a>
            </div>
          </div>
        </div>

        {/* Bottom Copyright, Legal & Theme */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
          <p>© 2026 Olho AI. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <button
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
            </button>
            <button onClick={() => onOpenPage('privacy')} className="hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors">
              Privacy Policy
            </button>
            <button onClick={() => onOpenPage('terms')} className="hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors">
              Terms of Service
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default OlhoFooter;
