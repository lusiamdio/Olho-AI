import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { ArrowRight, Sun, Moon } from 'lucide-react';
import type { View } from '../../types';
import { useTheme } from '../../contexts/ThemeContext';

import OlhoNavbar from './OlhoNavbar';
import OlhoArchitecturalHero from './OlhoArchitecturalHero';
import OlhoFooter from './OlhoFooter';
import InteractiveAfricaMap from './InteractiveAfricaMap';
import ProblemSection from './ProblemSection';
import IntelligenceEngine from './IntelligenceEngine';
import PlatformShowcase from './PlatformShowcase';
import WhoWeEmpower from './WhoWeEmpower';
import WhyOlhoSection from './WhyOlhoSection';
import ScrollReveal from './ScrollReveal';
import GlobalAfricaLanguageGraphic from './GlobalAfricaLanguageGraphic';
import type { AfricaRegion } from './AfricaNetwork3D';

import AboutPage from '../AboutPage';
import UseCasesPage from '../UseCasesPage';
import TestimonialsPage from '../TestimonialsPage';
import ContactForm from '../ContactForm';
import TermsOfService from '../TermsOfService';
import PrivacyPolicy from '../PrivacyPolicy';

const AfricaNetwork3D = lazy(() => import('./AfricaNetwork3D'));

interface OlhoLandingPageProps {
  initialView?: View;
  currentView?: View;
  isAuthenticated?: boolean;
  onNavigateView?: (view: View) => void;
  onStartStudio: (view?: View, authMode?: 'signin' | 'signup') => void;
}

const OlhoLandingPage: React.FC<OlhoLandingPageProps> = ({
  initialView = 'home',
  currentView: controlledView,
  isAuthenticated = false,
  onNavigateView,
  onStartStudio,
}) => {
  const [internalView, setInternalView] = useState<View>(controlledView ?? initialView);
  const currentView = controlledView ?? internalView;
  const [scrolled, setScrolled] = useState(false);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [activeRegion, setActiveRegion] = useState<AfricaRegion>('West Africa');
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    if (controlledView) {
      setInternalView(controlledView);
    }
  }, [controlledView]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const onScroll = () => {
      const top = el.scrollTop;
      setScrolled(top > 32);
      const heroThreshold = Math.max(window.innerHeight * 1.05, 700);
      setScrolledPastHero(top > heroThreshold);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  const scrollToTop = () => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const setViewAndNotify = (view: View) => {
    if (onNavigateView) {
      onNavigateView(view);
    } else {
      setInternalView(view);
    }
  };

  const handleScrollToSection = (sectionId: string) => {
    if (currentView !== 'home') {
      setViewAndNotify('home');
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
    } else {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleOpenPage = (view: View) => {
    setViewAndNotify(view);
    scrollToTop();
  };

  const renderPublicSubpage = () => {
    switch (currentView) {
      case 'about':
        return (
          <div className="pt-24 pb-16">
            <AboutPage />
          </div>
        );
      case 'useCases':
        return (
          <div className="pt-24 pb-16">
            <UseCasesPage onGetStarted={() => onStartStudio('chat')} />
          </div>
        );
      case 'testimonials':
        return (
          <div className="pt-24 pb-16">
            <TestimonialsPage />
          </div>
        );
      case 'contact':
        return (
          <div className="pt-28 pb-20 px-4">
            <ContactForm />
          </div>
        );
      case 'terms':
        return (
          <div className="pt-28 pb-20 px-4">
            <TermsOfService />
          </div>
        );
      case 'privacy':
        return (
          <div className="pt-28 pb-20 px-4">
            <PrivacyPolicy />
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div
      ref={scrollContainerRef}
      className="h-screen w-full bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#F2EFE8] overflow-x-hidden overflow-y-auto custom-scrollbar flex flex-col transition-colors duration-300"
    >
      <div
        className={`transition-all duration-300 ${
          currentView !== 'home' || scrolledPastHero
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none'
        }`}
      >
        <OlhoNavbar
          scrolled={scrolled || currentView !== 'home'}
          isAuthenticated={isAuthenticated}
          onNavigateHome={() => {
            setViewAndNotify('home');
            scrollToTop();
          }}
          onScrollToSection={handleScrollToSection}
          onOpenPage={handleOpenPage}
          onOpenStudio={() => onStartStudio('chat', 'signin')}
          onGetStarted={() => onStartStudio('chat', 'signup')}
        />
      </div>

      <main className="flex-1">
        {currentView !== 'home' ? (
          renderPublicSubpage()
        ) : (
          <>
            {/* SECTION 1–4: ARCHITECTURAL CHAMPAGNE-GOLD DUAL-FRAME HERO */}
            <OlhoArchitecturalHero
              scrollContainerRef={scrollContainerRef}
              onOpenPage={handleOpenPage}
              onScrollToSection={handleScrollToSection}
              onGetStarted={() => onStartStudio('chat', 'signup')}
              onBackToTop={scrollToTop}
            />

            {/* Smooth atmospheric bridge from #171B1C dark architectural stage to light/dark sections */}
            <div className="h-16 bg-gradient-to-b from-[#171B1C] to-[#F2EFE8] dark:to-[#171B1C] pointer-events-none" />

            {/* SECTION 5: DISCOVERY — THE WORLD IS CHANGING */}
            <section id="discovery-section" className="py-24 sm:py-32">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <ScrollReveal className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end mb-14">
                  <div className="lg:col-span-7">
                    <p className="text-xs font-semibold tracking-wider text-[#896A39] dark:text-[#DDBB82] mb-3">
                      The World Is Changing
                    </p>
                    <h2 className="text-3xl sm:text-5xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight leading-tight text-balance">
                      The next frontier of global growth is Africa.
                    </h2>
                  </div>
                  <div className="lg:col-span-5 space-y-3">
                    <p className="text-sm sm:text-base text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
                      With 54 countries, thousands of languages and extraordinary cultural diversity, Africa represents one of the world's most important opportunities for global business. But reaching these markets requires more than translation. It requires understanding.
                    </p>
                    <p className="text-xs text-[#896A39] dark:text-[#DDBB82] font-medium">
                      One continent. Thousands of cultural nuances. One intelligent infrastructure.
                    </p>
                  </div>
                </ScrollReveal>

                <InteractiveAfricaMap />
              </div>
            </section>

            {/* SECTION 6: THE PROBLEM — LANGUAGE IS ONLY THE BEGINNING */}
            <ProblemSection />

            {/* SECTION 7: THE OLHO AI INTELLIGENCE ENGINE */}
            <IntelligenceEngine />

            {/* SECTION 8: EXPERIENCE THE PLATFORM */}
            <PlatformShowcase onLaunchStudio={() => onStartStudio('chat')} />

            {/* SECTION 9: GLOBAL REACH — 54 COUNTRIES. ONE INTELLIGENCE NETWORK. */}
            <section id="network-section" className="py-24 sm:py-32">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <ScrollReveal className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6 mb-14">
                  <div className="max-w-3xl">
                    <p className="text-xs font-semibold tracking-wider text-[#896A39] dark:text-[#DDBB82] mb-3">
                      54 Countries · One Intelligence Network
                    </p>
                    <h2 className="text-3xl sm:text-5xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight leading-tight text-balance">
                      Built for Africa. Designed for the world.
                    </h2>
                  </div>
                  <p className="text-sm sm:text-base text-[#5C5447] dark:text-[#B5AEA0] max-w-md leading-relaxed">
                    From Lagos to Nairobi. From Johannesburg to Cairo. Olho AI is designed to help businesses navigate the complexity of African markets with greater intelligence, relevance and confidence.
                  </p>
                </ScrollReveal>

                <Suspense fallback={<div className="h-[460px]" />}>
                  <AfricaNetwork3D
                    activeRegion={activeRegion}
                    onSelectRegion={setActiveRegion}
                  />
                </Suspense>

                <ScrollReveal className="mt-10 flex justify-start">
                  <button
                    type="button"
                    onClick={() => onStartStudio('chat')}
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[#896A39] dark:text-[#DDBB82] hover:underline underline-offset-4 transition-colors"
                  >
                    <span>Explore the African intelligence network</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </ScrollReveal>
              </div>
            </section>

            {/* SECTION 10: WHO WE EMPOWER */}
            <WhoWeEmpower />

            {/* SECTION 11: WHY OLHO AI */}
            <WhyOlhoSection />

            {/* SECTION 12: FINAL CTA — THE NEXT FRONTIER */}
            <section className="relative py-24 sm:py-32 overflow-hidden">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                  <ScrollReveal className="lg:col-span-5 space-y-6 text-left">
                    <p className="text-xs font-mono-tabular tracking-[0.2em] text-[#896A39] dark:text-[#DDBB82]">
                      THE NEXT FRONTIER
                    </p>
                    <h2 className="text-3xl sm:text-5xl font-brand font-extrabold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight leading-[1.08] text-balance">
                      The world is connected.
                      <br />
                      Now make it understood.
                    </h2>
                    <p className="text-base text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
                      Discover how Olho AI bridges global enterprise languages with Africa&apos;s linguistic diversity so your organisation can connect authentically across 54 countries.
                    </p>
                    <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-4 sm:gap-6">
                      {isAuthenticated ? (
                        <button
                          type="button"
                          onClick={() => onStartStudio('chat')}
                          className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-lg bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-sm font-semibold text-[#F2EFE8] dark:text-[#171B1C] transition-colors whitespace-nowrap"
                        >
                          <span>Open Olho Studio</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onStartStudio('chat', 'signup')}
                            className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-lg bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-sm font-semibold text-[#F2EFE8] dark:text-[#171B1C] transition-colors whitespace-nowrap"
                          >
                            <span>Get Started</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartStudio('chat', 'signin')}
                            className="inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8] hover:text-[#896A39] dark:hover:text-[#DDBB82] transition-colors whitespace-nowrap"
                          >
                            <span>Sign In to Workspace</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] pt-1">
                      Understand Africa. Connect with people. Scale without boundaries.
                    </p>
                  </ScrollReveal>

                  <ScrollReveal delay={0.12} className="lg:col-span-7">
                    <GlobalAfricaLanguageGraphic />
                  </ScrollReveal>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      <OlhoFooter
        onScrollToSection={handleScrollToSection}
        onOpenPage={handleOpenPage}
        onGetStarted={() => onStartStudio('chat', 'signup')}
      />

      {/* Persistent Borderless Light / Dark Mode Switch */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#F2EFE8]/95 dark:bg-[#1B1F20]/95 backdrop-blur-md text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] shadow-lg hover:scale-105 transition-all"
      >
        {theme === 'dark' ? (
          <>
            <Sun className="w-3.5 h-3.5 text-[#DDBB82]" />
            <span>Light</span>
          </>
        ) : (
          <>
            <Moon className="w-3.5 h-3.5 text-[#896A39]" />
            <span>Dark</span>
          </>
        )}
      </button>
    </div>
  );
};

export default OlhoLandingPage;
