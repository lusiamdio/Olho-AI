import React from 'react';
import { Building2, Globe, Landmark, Megaphone, Cpu } from 'lucide-react';
import ScrollReveal from './ScrollReveal';

import imgGlobalEnterprises from '../../src/assets/images/empower_global_enterprises_1796749095839.jpg';
import imgAfricanBusinesses from '../../src/assets/images/empower_african_businesses_1796749096920.jpg';
import imgGovernments from '../../src/assets/images/empower_governments_public_1796749096032.jpg';
import imgMarketingAgencies from '../../src/assets/images/empower_marketing_agencies_1796749096857.jpg';
import imgTechPlatforms from '../../src/assets/images/empower_tech_platforms_1796749097845.jpg';

interface AudienceCard {
  title: string;
  description: string;
  image: string;
  icon: React.FC<{ className?: string }>;
}

const AUDIENCES: AudienceCard[] = [
  {
    title: 'Global Enterprises',
    description:
      'Enter African markets with consistent brand authority—adapting product messaging, executive communications, and support to regional expectations.',
    image: imgGlobalEnterprises,
    icon: Building2,
  },
  {
    title: 'African Businesses',
    description:
      'Scale regionally across borders and connect internationally while preserving authentic linguistic identity and local commercial fluency.',
    image: imgAfricanBusinesses,
    icon: Globe,
  },
  {
    title: 'Governments & Public Institutions',
    description:
      'Deliver clear, culturally respectful civic communications, public health guidance, and multilingual policy outreach across diverse populations.',
    image: imgGovernments,
    icon: Landmark,
  },
  {
    title: 'Marketing & Communication Agencies',
    description:
      'Transcreate multi-market campaigns that honor local idioms, humor, and cultural context instead of relying on flat literal copy.',
    image: imgMarketingAgencies,
    icon: Megaphone,
  },
  {
    title: 'Technology & Digital Platforms',
    description:
      'Embed culturally aware language workflows, conversational assistants, and voice intelligence directly into digital products and ecosystems.',
    image: imgTechPlatforms,
    icon: Cpu,
  },
];

const WhoWeEmpower: React.FC = () => {
  return (
    <section id="empower-section" className="py-24 sm:py-32">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <ScrollReveal className="max-w-3xl mb-14">
          <p className="text-xs font-semibold tracking-wider text-[#896A39] dark:text-[#DDBB82] mb-3">
            Who We Empower
          </p>
          <h2 className="text-3xl sm:text-5xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight leading-tight text-balance">
            Intelligence for organisations building beyond borders.
          </h2>
        </ScrollReveal>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-6">
          {AUDIENCES.map((card, idx) => {
            const Icon = card.icon;
            const colSpan = idx < 2 ? 'lg:col-span-3' : 'lg:col-span-2';
            return (
              <ScrollReveal key={card.title} delay={idx * 0.06} className={colSpan}>
                <article className="group relative rounded-2xl overflow-hidden flex flex-col justify-end min-h-[320px] h-full">
                  <div className="absolute inset-0 bg-gradient-to-br from-[#202526] via-[#2A261E] to-[#171B1C]">
                    <img
                      src={card.image}
                      alt={card.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-700"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#171B1C]/95 via-[#171B1C]/60 to-transparent" />
                  </div>

                  <div className="relative z-10 p-6 sm:p-7 space-y-2.5">
                    <Icon className="w-5 h-5 text-[#DDBB82]" />
                    <h3 className="text-lg sm:text-xl font-bold text-[#F2EFE8]">
                      {card.title}
                    </h3>
                    <p className="text-sm text-[#D7CFC2] leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                </article>
              </ScrollReveal>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default WhoWeEmpower;
