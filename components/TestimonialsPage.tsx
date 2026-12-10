import React from 'react';
import DemoSection from './DemoSection';
import ScrollReveal from './olho/ScrollReveal';

interface PerspectiveCardProps {
  sector: string;
  region: string;
  title: string;
  insight: string;
  delay: number;
}

const PerspectiveCard: React.FC<PerspectiveCardProps> = ({ sector, region, title, insight, delay }) => (
  <ScrollReveal delay={delay}>
    <article className="py-4 flex flex-col justify-between space-y-3">
      <div className="flex items-center gap-2 text-xs text-[#896A39] dark:text-[#DDBB82]">
        <span className="font-semibold">{sector}</span>
        <span aria-hidden="true">·</span>
        <span className="text-[#5C5447] dark:text-[#B5AEA0]">{region}</span>
      </div>
      <h3 className="text-lg font-bold text-[#171B1C] dark:text-[#F2EFE8] leading-snug">{title}</h3>
      <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">{insight}</p>
    </article>
  </ScrollReveal>
);

const TestimonialsPage: React.FC = () => {
  const insights = [
    {
      sector: 'Financial Services',
      region: 'Lusophone & Southern Africa',
      title: 'Why Luanda Portuguese requires distinct market framing',
      insight:
        'Direct European or Brazilian Portuguese templates often miss formal respect cues and local expressions in Angola. Cultural calibration transforms product onboarding into trusted engagement.',
    },
    {
      sector: 'Enterprise Commerce',
      region: 'West Africa',
      title: 'Navigating multilingual superdiversity in Lagos and Kano',
      insight:
        'Effective regional growth recognizes the interplay between English, Nigerian Pidgin, Yoruba, Igbo, and Hausa—adapting tone and cadence for each audience segment.',
    },
    {
      sector: 'Digital Platforms',
      region: 'East Africa',
      title: 'Swahili clarity and urban Sheng code-switching',
      insight:
        'Mobile-first adoption in Kenya blends standard Swahili trust signals with contemporary urban expression—requiring AI that understands real-world usage rather than textbook phrasing.',
    },
    {
      sector: 'Media & Streaming',
      region: 'Pan-African',
      title: 'Preserving subtext and proverb structure in localization',
      insight:
        'Literal translation flattens humor and cultural tension in scripts. Context-aware adaptation retains the emotional intent of dialogue across borders.',
    },
    {
      sector: 'Public Institutions',
      region: 'North & East Africa',
      title: 'Balancing institutional authority with regional accessibility',
      insight:
        'From Egyptian Arabic and Moroccan Darija to Amharic and Oromo, public outreach succeeds when formal accuracy meets everyday comprehension.',
    },
    {
      sector: 'Cross-Border Operations',
      region: 'Central Africa',
      title: 'Bridging Francophone and Bantu commercial corridors',
      insight:
        'Connecting teams across Kinshasa, Douala, and regional trade partners demands unified workflows that respect both Lingala cultural vitality and French administrative clarity.',
    },
  ];

  return (
    <div className="max-w-6xl mx-auto py-12 px-4 sm:px-6 lg:px-8 space-y-20">
      <ScrollReveal className="text-center max-w-3xl mx-auto space-y-4">
        <p className="text-xs font-semibold tracking-wider text-[#896A39] dark:text-[#DDBB82]">
          Cultural Intelligence Insights
        </p>
        <h1 className="text-4xl sm:text-5xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">
          Understanding Africa's Linguistic Reality
        </h1>
        <p className="text-base sm:text-lg text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
          Perspectives on regional communication, linguistic diversity, and why cultural intelligence is foundational to scaling across the continent.
        </p>
      </ScrollReveal>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-8">
        {insights.map((item, idx) => (
          <PerspectiveCard key={item.title} {...item} delay={idx * 0.04} />
        ))}
      </div>

      <ScrollReveal className="pt-4">
        <h2 className="text-2xl sm:text-3xl font-bold text-center text-[#171B1C] dark:text-[#F2EFE8] mb-6">
          Explore the Intelligence Engine
        </h2>
        <DemoSection />
      </ScrollReveal>

      <ScrollReveal className="text-center pt-6 space-y-4">
        <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0]">Interested in partnering with Olho AI?</p>
        <a
          href="mailto:contact@olho.ai"
          className="inline-block px-7 py-3 bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-[#F2EFE8] dark:text-[#171B1C] text-sm font-semibold rounded-lg transition-colors"
        >
          Contact Our Research & Enterprise Team
        </a>
      </ScrollReveal>
    </div>
  );
};

export default TestimonialsPage;
