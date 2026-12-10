import React, { useState } from 'react';
import ScrollReveal from './ScrollReveal';

const CHALLENGES = [
  {
    number: '01',
    title: 'Language fragmentation',
    summary: 'Communication across diverse African languages remains complex.',
    detail:
      'Over 2,000 living languages and regional dialects coexist with official colonial-era business languages, creating vast gaps between formal translation and everyday speech.',
    exampleLiteral: 'Direct word-for-word rendering loses tonality, honorifics, and regional idiom.',
    exampleCultural: 'Context-aware localization adapts register, dialect, and local cadence.',
  },
  {
    number: '02',
    title: 'Cultural disconnect',
    summary: 'Literal translations often fail to capture local meaning, context and consumer behaviour.',
    detail:
      'A campaign or support message that lands warmly in London or Lisbon can read as cold, abrupt, or tone-deaf in Luanda, Lagos, or Nairobi without social calibration.',
    exampleLiteral: 'Translating idioms verbatim strips away humor, respect markers, and intent.',
    exampleCultural: 'Preserving meaning, cultural reference points, and social norms builds trust.',
  },
  {
    number: '03',
    title: 'Operational fragmentation',
    summary: 'Businesses struggle to coordinate marketing, support and customer engagement across multiple markets.',
    detail:
      'Enterprises rely on disconnected agencies, ad-hoc tools, and siloed teams—making consistent multi-country scaling slow and brittle.',
    exampleLiteral: 'Fragmented workflows create inconsistent brand voice across regions.',
    exampleCultural: 'One unified cultural intelligence layer synchronizes every market channel.',
  },
];

const ProblemSection: React.FC = () => {
  const [activeChallenge, setActiveChallenge] = useState(0);

  return (
    <section className="py-24 sm:py-32 relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <ScrollReveal className="max-w-3xl mb-16">
          <p className="text-xs font-semibold tracking-wider text-[#896A39] dark:text-[#DDBB82] mb-3">
            The Context Gap
          </p>
          <h2 className="text-3xl sm:text-5xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight leading-tight text-balance">
            Speaking the language isn't enough.
          </h2>
        </ScrollReveal>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 lg:gap-10">
          {CHALLENGES.map((item, idx) => {
            const isActive = activeChallenge === idx;
            return (
              <ScrollReveal key={item.number} delay={idx * 0.08}>
                <button
                  type="button"
                  onClick={() => setActiveChallenge(idx)}
                  onMouseEnter={() => setActiveChallenge(idx)}
                  className={`text-left w-full transition-opacity duration-200 flex flex-col justify-between space-y-6 ${
                    isActive ? 'opacity-100' : 'opacity-80 hover:opacity-100'
                  }`}
                >
                  <div className="space-y-4">
                    <span className="inline-block text-xs font-mono-tabular font-semibold text-[#896A39] dark:text-[#DDBB82]">
                      {item.number}
                    </span>
                    <h3
                      className={`text-xl sm:text-2xl font-bold transition-colors ${
                        isActive
                          ? 'text-[#896A39] dark:text-[#DDBB82]'
                          : 'text-[#171B1C] dark:text-[#F2EFE8]'
                      }`}
                    >
                      {item.title}
                    </h3>
                    <p className="text-sm font-medium text-[#171B1C]/90 dark:text-[#F2EFE8]/90 leading-relaxed">
                      {item.summary}
                    </p>
                    <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
                      {item.detail}
                    </p>
                  </div>

                  <div className="pt-2 space-y-2">
                    <div className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                      <span className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Without context: </span>
                      {item.exampleLiteral}
                    </div>
                    <div className="text-xs text-[#896A39] dark:text-[#DDBB82]">
                      <span className="font-semibold">With cultural AI: </span>
                      {item.exampleCultural}
                    </div>
                  </div>
                </button>
              </ScrollReveal>
            );
          })}
        </div>

        {/* Transition Statement */}
        <ScrollReveal
          delay={0.1}
          className="mt-20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <p className="text-xl sm:text-2xl font-brand font-semibold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">
            Global expansion requires cultural intelligence.
          </p>
          <span className="text-xs font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
            01 · 02 · 03 Unified in Olho AI
          </span>
        </ScrollReveal>
      </div>
    </section>
  );
};

export default ProblemSection;
