import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, Menu, X, Sun, Moon } from 'lucide-react';
import OlhoLogo from './OlhoLogo';
import { useTheme } from '../../contexts/ThemeContext';
import type { View } from '../../types';

interface OlhoNavbarProps {
  scrolled: boolean;
  onNavigateHome: () => void;
  onScrollToSection: (sectionId: string) => void;
  onOpenPage: (view: View) => void;
  onOpenStudio: () => void;
  onGetStarted: () => void;
}

const OlhoNavbar: React.FC<OlhoNavbarProps> = ({
  scrolled,
  onNavigateHome,
  onScrollToSection,
  onOpenPage,
  onOpenStudio,
  onGetStarted,
}) => {
  const [openDropdown, setOpenDropdown] = useState<'platform' | 'solutions' | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenDropdown(null);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  const handleLinkClick = (sectionId: string) => {
    setOpenDropdown(null);
    setMobileMenuOpen(false);
    onScrollToSection(sectionId);
  };

  const handlePageClick = (view: View) => {
    setOpenDropdown(null);
    setMobileMenuOpen(false);
    onOpenPage(view);
  };

  return (
    <header
      className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${
        scrolled
          ? 'bg-[#F6F8FC]/85 dark:bg-[#080B12]/80 backdrop-blur-md'
          : 'bg-transparent'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          onClick={() => {
            setOpenDropdown(null);
            onNavigateHome();
          }}
          className="text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#397BFF] rounded-md whitespace-nowrap shrink-0"
          aria-label="Olho AI Home"
        >
          <OlhoLogo size="md" />
        </button>

        {/* Zone 2: 5 Concise Single-Line Navigation Links */}
        <nav
          className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#475569] dark:text-[#A7B0C0]"
          aria-label="Main navigation"
        >
          {/* Platform Dropdown */}
          <div
            className="relative"
            onMouseEnter={() => setOpenDropdown('platform')}
            onMouseLeave={() => setOpenDropdown(null)}
          >
            <button
              onClick={() => handleLinkClick('engine-section')}
              aria-expanded={openDropdown === 'platform'}
              className="inline-flex items-center gap-1 py-2 hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#397BFF] rounded"
            >
              <span>Platform</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70" />
            </button>
            <AnimatePresence>
              {openDropdown === 'platform' && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute left-0 top-full pt-2 w-64"
                >
                  <div className="rounded-xl bg-white/95 dark:bg-[#0B1424]/95 backdrop-blur-md p-2 shadow-2xl">
                    <button
                      onClick={() => handleLinkClick('engine-section')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors block"
                    >
                      <span className="block text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                        Intelligence Engine
                      </span>
                      <span className="block text-[11px] text-[#475569] dark:text-[#A7B0C0] mt-0.5">
                        Six core cultural AI capabilities
                      </span>
                    </button>
                    <button
                      onClick={() => handleLinkClick('showcase-section')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors block"
                    >
                      <span className="block text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                        Interactive Workspace
                      </span>
                      <span className="block text-[11px] text-[#475569] dark:text-[#A7B0C0] mt-0.5">
                        Test regional market adaptation
                      </span>
                    </button>
                    <button
                      onClick={() => {
                        setOpenDropdown(null);
                        onOpenStudio();
                      }}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg hover:bg-[#397BFF]/10 transition-colors block mt-1"
                    >
                      <span className="block text-xs font-semibold text-[#0891B2] dark:text-[#4DE4E8]">
                        Launch Olho Studio
                      </span>
                      <span className="block text-[11px] text-[#475569] dark:text-[#A7B0C0] mt-0.5">
                        Sign in to production workspace
                      </span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Solutions Dropdown */}
          <div
            className="relative"
            onMouseEnter={() => setOpenDropdown('solutions')}
            onMouseLeave={() => setOpenDropdown(null)}
          >
            <button
              onClick={() => handleLinkClick('discovery-section')}
              aria-expanded={openDropdown === 'solutions'}
              className="inline-flex items-center gap-1 py-2 hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#397BFF] rounded"
            >
              <span>Solutions</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70" />
            </button>
            <AnimatePresence>
              {openDropdown === 'solutions' && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute left-0 top-full pt-2 w-64"
                >
                  <div className="rounded-xl bg-white/95 dark:bg-[#0B1424]/95 backdrop-blur-md p-2 shadow-2xl">
                    <button
                      onClick={() => handleLinkClick('discovery-section')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors block"
                    >
                      <span className="block text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                        Continental Discovery
                      </span>
                      <span className="block text-[11px] text-[#475569] dark:text-[#A7B0C0] mt-0.5">
                        Regional and linguistic intelligence
                      </span>
                    </button>
                    <button
                      onClick={() => handleLinkClick('network-section')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors block"
                    >
                      <span className="block text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                        54-Country Network
                      </span>
                      <span className="block text-[11px] text-[#475569] dark:text-[#A7B0C0] mt-0.5">
                        Five African regional hubs
                      </span>
                    </button>
                    <button
                      onClick={() => handlePageClick('useCases')}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors block"
                    >
                      <span className="block text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                        Sector Use Cases
                      </span>
                      <span className="block text-[11px] text-[#475569] dark:text-[#A7B0C0] mt-0.5">
                        Enterprise, public & media applications
                      </span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <button
            onClick={() => handleLinkClick('empower-section')}
            className="py-2 hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#397BFF] rounded"
          >
            Industries
          </button>

          <button
            onClick={() => handlePageClick('about')}
            className="py-2 hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#397BFF] rounded"
          >
            Company
          </button>

          <button
            onClick={() => handlePageClick('testimonials')}
            className="py-2 hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#397BFF] rounded"
          >
            Insights
          </button>
        </nav>

        {/* Zone 3: 1 Primary Action + Mobile Menu Trigger */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onGetStarted}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-[#F5F7FA] bg-[#2563EB] dark:bg-[#397BFF] hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] rounded-lg transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4DE4E8]"
          >
            Get Started
          </button>

          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] rounded-lg transition-colors"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer (No borderlines) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="lg:hidden bg-[#F6F8FC]/95 dark:bg-[#080B12]/95 backdrop-blur-lg px-4 py-5 space-y-2 shadow-xl"
          >
            <button onClick={() => handleLinkClick('engine-section')} className="block w-full text-left px-3 py-2.5 text-sm font-medium text-[#0B1424] dark:text-[#F5F7FA] rounded-lg hover:bg-slate-900/5 dark:hover:bg-white/5">
              Platform
            </button>
            <button onClick={() => handleLinkClick('discovery-section')} className="block w-full text-left px-3 py-2.5 text-sm font-medium text-[#0B1424] dark:text-[#F5F7FA] rounded-lg hover:bg-slate-900/5 dark:hover:bg-white/5">
              Solutions
            </button>
            <button onClick={() => handleLinkClick('empower-section')} className="block w-full text-left px-3 py-2.5 text-sm font-medium text-[#0B1424] dark:text-[#F5F7FA] rounded-lg hover:bg-slate-900/5 dark:hover:bg-white/5">
              Industries
            </button>
            <button onClick={() => handlePageClick('about')} className="block w-full text-left px-3 py-2.5 text-sm font-medium text-[#0B1424] dark:text-[#F5F7FA] rounded-lg hover:bg-slate-900/5 dark:hover:bg-white/5">
              Company
            </button>
            <button onClick={() => handlePageClick('testimonials')} className="block w-full text-left px-3 py-2.5 text-sm font-medium text-[#0B1424] dark:text-[#F5F7FA] rounded-lg hover:bg-slate-900/5 dark:hover:bg-white/5">
              Insights
            </button>
            <div className="pt-3 flex flex-col gap-2">
              <button
                onClick={toggleTheme}
                className="w-full py-2.5 px-4 text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] bg-slate-900/5 dark:bg-white/5 rounded-lg flex items-center justify-center gap-2"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-[#4DE4E8]" /> : <Moon className="w-4 h-4 text-[#2563EB]" />}
                <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
              </button>
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenStudio();
                }}
                className="w-full py-2.5 px-4 text-xs font-semibold text-[#0891B2] dark:text-[#4DE4E8] text-center"
              >
                Sign In to Olho Studio
              </button>
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  onGetStarted();
                }}
                className="w-full py-2.5 px-4 text-xs font-semibold text-[#F5F7FA] bg-[#2563EB] dark:bg-[#397BFF] rounded-lg text-center"
              >
                Get Started
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};

export default OlhoNavbar;
