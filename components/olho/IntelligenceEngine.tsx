import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Globe, Sparkles, Megaphone, MessageSquareHeart, Compass, Workflow } from 'lucide-react';
import { OlhoMark } from './OlhoLogo';
import { useTheme } from '../../contexts/ThemeContext';
import ScrollReveal from './ScrollReveal';

interface Capability {
  id: string;
  num: string;
  title: string;
  shortDesc: string;
  deepDesc: string;
  outcomes: string[];
  icon: React.FC<{ className?: string }>;
  angleDeg: number;
}

const CAPABILITIES: Capability[] = [
  {
    id: 'translation',
    num: '01',
    title: 'AI Translation Intelligence',
    shortDesc: 'Culturally aware multilingual communication.',
    deepDesc:
      'Preserves tonality, idioms, honorifics, and noun-class grammar across global and African languages rather than flattening meaning through literal word substitution.',
    outcomes: ['Dialect & register selection', 'Phonetic & linguistic structure awareness', 'Consistent multilingual terminology'],
    icon: Globe,
    angleDeg: -90,
  },
  {
    id: 'cultural',
    num: '02',
    title: 'Cultural Intelligence',
    shortDesc: 'Understand local meaning, expressions, context and consumer behaviour.',
    deepDesc:
      'Maps social norms, communication etiquette, and regional nuances so organizations understand not just what words mean, but how messages are received.',
    outcomes: ['Social norm & taboo detection', 'Regional expression mapping', 'Formal vs. conversational calibration'],
    icon: Sparkles,
    angleDeg: -30,
  },
  {
    id: 'marketing',
    num: '03',
    title: 'AI Marketing Intelligence',
    shortDesc: 'Create and adapt marketing communications for diverse markets.',
    deepDesc:
      'Transforms global brand campaigns into culturally resonant narratives tailored for Lagos, Nairobi, Luanda, Johannesburg, or Cairo without losing brand identity.',
    outcomes: ['Campaign transcreation across markets', 'Local value-proposition framing', 'Cross-channel brand voice coherence'],
    icon: Megaphone,
    angleDeg: 30,
  },
  {
    id: 'cx',
    num: '04',
    title: 'Customer Experience Intelligence',
    shortDesc: 'Enable culturally intelligent customer support and engagement.',
    deepDesc:
      'Equips support, advisory, and service teams to respond with empathy, clarity, and appropriate social register across voice, chat, and email.',
    outcomes: ['Real-time multilingual customer support', 'Tone-aligned executive correspondence', 'Audio & meeting comprehension'],
    icon: MessageSquareHeart,
    angleDeg: 90,
  },
  {
    id: 'expansion',
    num: '05',
    title: 'Business Expansion Intelligence',
    shortDesc: 'Support organisations entering and operating across African markets.',
    deepDesc:
      'Provides linguistic and market context intelligence for organizations structuring regional launches, partner communications, and multi-country operations.',
    outcomes: ['Market linguistic readiness', 'Regional hub context profiles', 'Cross-border communication workflows'],
    icon: Compass,
    angleDeg: 150,
  },
  {
    id: 'automation',
    num: '06',
    title: 'Enterprise AI Automation',
    shortDesc: 'Connect workflows, systems and intelligent agents.',
    deepDesc:
      'Integrates cultural intelligence directly into enterprise workflows—linking document pipelines, media localization, meetings, and operational tooling.',
    outcomes: ['Multi-format document & brief workflows', 'Conversational & voice AI agents', 'Unified enterprise workspace'],
    icon: Workflow,
    angleDeg: 210,
  },
];

const IntelligenceEngine: React.FC = () => {
  const [selectedId, setSelectedId] = useState<string>('translation');
  const activeCap = CAPABILITIES.find((c) => c.id === selectedId) || CAPABILITIES[0];
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <section id="engine-section" className="py-24 sm:py-32 relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <ScrollReveal className="max-w-3xl mb-16">
          <p className="text-xs font-semibold tracking-wider text-[#896A39] dark:text-[#DDBB82] mb-3">
            The Olho AI Intelligence Engine
          </p>
          <h2 className="text-3xl sm:text-5xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight leading-tight text-balance">
            One intelligence layer. Infinite possibilities.
          </h2>
          <p className="mt-4 text-base text-[#5C5447] dark:text-[#B5AEA0] max-w-2xl leading-relaxed">
            Six interconnected capabilities unified around a single cultural intelligence core—built to move organizations from literal translation to genuine market understanding.
          </p>
        </ScrollReveal>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Left 7 Cols: Open Borderless Ecosystem Orbit Diagram */}
          <div className="lg:col-span-7">
            <div className="relative mx-auto max-w-[560px] aspect-square flex items-center justify-center">
              <svg
                viewBox="0 0 500 500"
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden="true"
              >
                <defs>
                  <radialGradient id="core-glow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor={isDark ? '#C9A66B' : '#896A39'} stopOpacity={isDark ? '0.24' : '0.14'} />
                    <stop offset="60%" stopColor={isDark ? '#DDBB82' : '#7C6236'} stopOpacity="0.06" />
                    <stop offset="100%" stopColor={isDark ? '#171B1C' : '#F2EFE8'} stopOpacity="0" />
                  </radialGradient>
                </defs>
                <circle cx="250" cy="250" r="220" fill="url(#core-glow)" />
                <circle
                  cx="250"
                  cy="250"
                  r="175"
                  fill="none"
                  stroke={isDark ? 'rgba(242,239,232,0.1)' : 'rgba(23,27,28,0.12)'}
                  strokeDasharray="4 6"
                />
                <circle
                  cx="250"
                  cy="250"
                  r="110"
                  fill="none"
                  stroke={isDark ? 'rgba(201,166,107,0.28)' : 'rgba(137,106,57,0.22)'}
                />

                {CAPABILITIES.map((cap) => {
                  const rad = (cap.angleDeg * Math.PI) / 180;
                  const nx = 250 + Math.cos(rad) * 175;
                  const ny = 250 + Math.sin(rad) * 175;
                  const isSelected = cap.id === selectedId;
                  return (
                    <g key={cap.id}>
                      <line
                        x1="250"
                        y1="250"
                        x2={nx}
                        y2={ny}
                        stroke={
                          isSelected
                            ? isDark
                              ? '#DDBB82'
                              : '#896A39'
                            : isDark
                            ? 'rgba(201,166,107,0.28)'
                            : 'rgba(137,106,57,0.22)'
                        }
                        strokeWidth={isSelected ? 2.2 : 1.2}
                      />
                      {isSelected && (
                        <circle r="3.5" fill={isDark ? '#DDBB82' : '#896A39'}>
                          <animateMotion dur="1.8s" repeatCount="indefinite" path={`M 250 250 L ${nx} ${ny}`} />
                        </circle>
                      )}
                    </g>
                  );
                })}
              </svg>

              {/* Central Olho AI Intelligence Core (No box border) */}
              <div className="relative z-10 w-32 h-32 sm:w-36 sm:h-36 rounded-full flex flex-col items-center justify-center text-center p-3">
                <OlhoMark className="w-8 h-8 mb-1.5" />
                <span className="text-xs font-brand font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">
                  OLHO AI
                </span>
                <span className="text-[11px] text-[#896A39] dark:text-[#DDBB82]">Intelligence Core</span>
              </div>

              {/* Six Interconnected Orbital Nodes (No borders, no solid backgrounds) */}
              {CAPABILITIES.map((cap) => {
                const rad = (cap.angleDeg * Math.PI) / 180;
                const leftPct = 50 + Math.cos(rad) * 35;
                const topPct = 50 + Math.sin(rad) * 35;
                const isSelected = cap.id === selectedId;
                const Icon = cap.icon;

                return (
                  <button
                    key={cap.id}
                    type="button"
                    onClick={() => setSelectedId(cap.id)}
                    onMouseEnter={() => setSelectedId(cap.id)}
                    style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                    aria-label={`${cap.num}. ${cap.title}`}
                    aria-pressed={isSelected}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 w-28 sm:w-36 p-2.5 text-left transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A66B] rounded-lg ${
                      isSelected ? 'scale-105 opacity-100' : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <Icon
                        className={`w-4 h-4 ${
                          isSelected
                            ? 'text-[#896A39] dark:text-[#DDBB82]'
                            : 'text-[#7C6236] dark:text-[#C9A66B]'
                        }`}
                      />
                      <span className="text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                        {cap.num}
                      </span>
                    </div>
                    <p
                      className={`text-xs font-semibold leading-snug ${
                        isSelected
                          ? 'text-[#896A39] dark:text-[#DDBB82]'
                          : 'text-[#171B1C] dark:text-[#F2EFE8]'
                      }`}
                    >
                      {cap.title}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 5 Cols: Open Borderless Capability Inspection */}
          <ScrollReveal className="lg:col-span-5 space-y-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeCap.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono-tabular text-[#896A39] dark:text-[#DDBB82]">
                    Module {activeCap.num}
                  </span>
                  <activeCap.icon className="w-5 h-5 text-[#896A39] dark:text-[#C9A66B]" />
                </div>

                <div>
                  <h3 className="text-2xl sm:text-3xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">
                    {activeCap.title}
                  </h3>
                  <p className="text-sm font-medium text-[#896A39] dark:text-[#DDBB82] mt-1.5">
                    {activeCap.shortDesc}
                  </p>
                </div>

                <p className="text-sm sm:text-base text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
                  {activeCap.deepDesc}
                </p>

                <div className="pt-2 space-y-2.5">
                  <p className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                    Core Capabilities
                  </p>
                  <ul className="space-y-2">
                    {activeCap.outcomes.map((outcome) => (
                      <li
                        key={outcome}
                        className="text-sm text-[#5C5447] dark:text-[#B5AEA0] flex items-center gap-2.5"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-[#896A39] dark:bg-[#DDBB82] shrink-0" />
                        <span>{outcome}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </motion.div>
            </AnimatePresence>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2 pt-2">
              {CAPABILITIES.map((cap) => {
                const active = cap.id === selectedId;
                return (
                  <button
                    key={cap.id}
                    type="button"
                    onClick={() => setSelectedId(cap.id)}
                    className={`px-3 py-2 rounded-lg text-left text-xs transition-colors truncate ${
                      active
                        ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] font-semibold'
                        : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                    }`}
                  >
                    <span className={`font-mono-tabular mr-1.5 ${active ? 'text-[#F2EFE8] dark:text-[#171B1C]' : 'text-[#896A39] dark:text-[#DDBB82]'}`}>
                      {cap.num}.
                    </span>
                    {cap.title.replace(' Intelligence', '')}
                  </button>
                );
              })}
            </div>
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
};

export default IntelligenceEngine;
