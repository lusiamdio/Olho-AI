import React from 'react';
import { Globe, Zap, Users, Brain } from 'lucide-react';
import DemoSection from './DemoSection';
import ScrollReveal from './olho/ScrollReveal';
import imgAfricanBusinesses from '../src/assets/images/empower_african_businesses_1796749096920.jpg';

const AboutPage: React.FC<{ isLandingSection?: boolean }> = ({ isLandingSection = false }) => {
  const containerClasses = isLandingSection ? 'py-0 max-w-6xl mx-auto' : 'max-w-6xl mx-auto py-12 px-4 sm:px-6 lg:px-8';

  return (
    <div className={`${containerClasses} space-y-24`}>
      {/* Mission Header */}
      <ScrollReveal className="text-center max-w-3xl mx-auto space-y-5">
        <p className="text-xs font-semibold tracking-wider text-[#0891B2] dark:text-[#4DE4E8]">
          About Olho AI
        </p>
        <h1 className="text-4xl sm:text-5xl font-bold text-[#0B1424] dark:text-[#F5F7FA] tracking-tight leading-tight text-balance">
          Beyond artificial intelligence. Towards cultural intelligence.
        </h1>
        <p className="text-base sm:text-lg text-[#475569] dark:text-[#A7B0C0] leading-relaxed">
          Olho AI is the next-generation evolution of AfriTranslate Studio—building the cultural and linguistic intelligence layer that enables organizations to understand Africa, connect authentically, and scale across 54 countries.
        </p>
      </ScrollReveal>

      {/* Visual Context Split */}
      <ScrollReveal className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-6 space-y-5">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">
            Closing the Cultural Context Gap
          </h2>
          <p className="text-sm sm:text-base text-[#475569] dark:text-[#A7B0C0] leading-relaxed">
            Conventional language engines process words in isolation, stripping away regional idioms, age and status honorifics, and social context. Olho AI models cultural nuance alongside linguistic structure so global enterprises and African organizations communicate with clarity and respect.
          </p>
          <div className="space-y-3 pt-2">
            <div className="text-sm text-[#475569] dark:text-[#A7B0C0]">
              <strong className="text-[#0B1424] dark:text-[#F5F7FA]">Literal Systems:</strong> Flat word-for-word substitution that overlooks regional nuance.
            </div>
            <div className="text-sm text-[#0891B2] dark:text-[#4DE4E8]">
              <strong className="text-[#0B1424] dark:text-[#F5F7FA]">Olho AI Infrastructure:</strong> Context, social register, and market relevance unified in one layer.
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 relative h-72 sm:h-80 rounded-2xl overflow-hidden">
          <img
            src={imgAfricanBusinesses}
            alt="Olho AI continental intelligence network"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#080B12]/90 via-transparent to-transparent" />
          <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between text-xs text-[#F5F7FA]">
            <span className="font-semibold flex items-center gap-2">
              <Brain className="w-4 h-4 text-[#4DE4E8]" />
              Cultural Intelligence Layer
            </span>
            <span className="font-mono-tabular text-[#4DE4E8]">54 Countries</span>
          </div>
        </div>
      </ScrollReveal>

      {/* Three Core Pillars */}
      <div className="space-y-10">
        <ScrollReveal>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA] text-center">
            Architectural Pillars
          </h2>
        </ScrollReveal>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
          <ScrollReveal delay={0.04} className="space-y-3">
            <div className="w-10 h-10 rounded-lg bg-[#2563EB]/10 dark:bg-[#397BFF]/15 text-[#2563EB] dark:text-[#4DE4E8] flex items-center justify-center">
              <Globe className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA]">Linguistic Depth</h3>
            <p className="text-sm text-[#475569] dark:text-[#A7B0C0] leading-relaxed">
              Indexed across 2,000+ languages and dialects, preserving tonality, morphology, and regional idioms beyond colonial lingua francas.
            </p>
          </ScrollReveal>
          <ScrollReveal delay={0.1} className="space-y-3">
            <div className="w-10 h-10 rounded-lg bg-[#2563EB]/10 dark:bg-[#397BFF]/15 text-[#2563EB] dark:text-[#4DE4E8] flex items-center justify-center">
              <Zap className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA]">Adaptive Operations</h3>
            <p className="text-sm text-[#475569] dark:text-[#A7B0C0] leading-relaxed">
              Built to unify marketing transcreation, customer engagement, and executive localization within a single enterprise workspace.
            </p>
          </ScrollReveal>
          <ScrollReveal delay={0.16} className="space-y-3">
            <div className="w-10 h-10 rounded-lg bg-[#2563EB]/10 dark:bg-[#397BFF]/15 text-[#2563EB] dark:text-[#4DE4E8] flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA]">Human-Centered Alignment</h3>
            <p className="text-sm text-[#475569] dark:text-[#A7B0C0] leading-relaxed">
              Grounded in ethical cultural representation—respecting local communities, oral traditions, and authentic commercial voices.
            </p>
          </ScrollReveal>
        </div>
      </div>

      {!isLandingSection && (
        <ScrollReveal className="pt-4">
          <h2 className="text-2xl sm:text-3xl font-bold text-center text-[#0B1424] dark:text-[#F5F7FA] mb-6">
            Test the Cultural Nuance Engine
          </h2>
          <DemoSection />
        </ScrollReveal>
      )}
    </div>
  );
};

export default AboutPage;
