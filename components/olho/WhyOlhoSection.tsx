import React from 'react';
import ScrollReveal from './ScrollReveal';

const DIFFERENTIATORS = [
  {
    num: '01',
    title: 'Africa-first intelligence architecture',
    desc: 'Designed around African linguistic structures—tonality, noun-class morphology, oral proverbs, and regional dialects—rather than treating Africa as a post-hoc language pack.',
  },
  {
    num: '02',
    title: 'Multilingual and culturally aware AI',
    desc: 'Evaluates social register, formality, and cultural nuance alongside semantic fidelity across 2,000+ indexed languages and dialects.',
  },
  {
    num: '03',
    title: 'Market-specific communication',
    desc: 'Tailors campaigns, customer support, and executive correspondence to local commercial realities from Luanda to Nairobi.',
  },
  {
    num: '04',
    title: 'Scalable enterprise infrastructure',
    desc: 'Structured to support high-volume localization across documents, scripts, audio streams, and customer touchpoints.',
  },
  {
    num: '05',
    title: 'Integrated AI automation',
    desc: 'Unifies translation, transcription, voice conversation, and cultural analysis within one cohesive operational environment.',
  },
  {
    num: '06',
    title: 'Designed for cross-border business expansion',
    desc: 'Built for organizations operating simultaneously across North, West, East, Central, and Southern Africa.',
  },
];

const ARCHITECTURAL_SCOPE = [
  { value: '54', label: 'African countries in continental scope' },
  { value: '5', label: 'Interconnected regional networks' },
  { value: '2,000+', label: 'Languages & dialects indexed' },
  { value: '6', label: 'Unified intelligence capabilities' },
];

const WhyOlhoSection: React.FC = () => {
  return (
    <section className="py-24 sm:py-32">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left 5 Cols: Editorial Thesis & Grounded Scope Figures */}
          <ScrollReveal className="lg:col-span-5 lg:sticky lg:top-24 space-y-10">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#0891B2] dark:text-[#4DE4E8] mb-3">
                Why Olho AI
              </p>
              <h2 className="text-3xl sm:text-5xl font-bold text-[#0B1424] dark:text-[#F5F7FA] tracking-tight leading-tight text-balance">
                Beyond artificial intelligence. Towards cultural intelligence.
              </h2>
              <p className="mt-5 text-base text-[#475569] dark:text-[#A7B0C0] leading-relaxed">
                Generic language models optimize for statistical probability across global English text. Olho AI is architected to understand cultural context, regional diversity, and human nuance across the African continent.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-6 pt-2">
              {ARCHITECTURAL_SCOPE.map((item) => (
                <div key={item.label}>
                  <p className="text-2xl sm:text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA] font-mono-tabular">
                    {item.value}
                  </p>
                  <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-1 leading-snug">
                    {item.label}
                  </p>
                </div>
              ))}
            </div>
          </ScrollReveal>

          {/* Right 7 Cols: Borderless Editorial Differentiator List */}
          <div className="lg:col-span-7 space-y-10">
            {DIFFERENTIATORS.map((item, idx) => (
              <ScrollReveal
                key={item.num}
                delay={idx * 0.05}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6 items-baseline"
              >
                <div className="sm:col-span-1 text-xs font-mono-tabular text-[#0891B2] dark:text-[#4DE4E8] font-semibold">
                  {item.num}
                </div>
                <div className="sm:col-span-11 space-y-1.5">
                  <h3 className="text-lg sm:text-xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">
                    {item.title}
                  </h3>
                  <p className="text-sm sm:text-base text-[#475569] dark:text-[#A7B0C0] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default WhyOlhoSection;
