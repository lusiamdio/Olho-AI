import React from 'react';
import { Briefcase, Tv, GraduationCap, HeartPulse, Check } from 'lucide-react';
import DemoSection from './DemoSection';
import ScrollReveal from './olho/ScrollReveal';
import imgGlobalEnterprises from '../src/assets/images/empower_global_enterprises_1796749095839.jpg';
import imgGovernments from '../src/assets/images/empower_governments_public_1796749096032.jpg';
import imgMarketingAgencies from '../src/assets/images/empower_marketing_agencies_1796749096857.jpg';
import imgTechPlatforms from '../src/assets/images/empower_tech_platforms_1796749097845.jpg';

const UseCaseSection: React.FC<{
  title: string;
  subtitle: string;
  description: string;
  points: string[];
  icon: React.ReactNode;
  isReversed?: boolean;
  imageUrl: string;
}> = ({ title, subtitle, description, points, icon, isReversed = false, imageUrl }) => (
  <ScrollReveal
    className={`flex flex-col ${
      isReversed ? 'md:flex-row-reverse' : 'md:flex-row'
    } gap-12 items-center py-14`}
  >
    <div className="flex-1 space-y-4">
      <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl text-[#896A39] dark:text-[#DDBB82]">
        {icon}
      </div>
      <div>
        <p className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] mb-1.5">{subtitle}</p>
        <h2 className="text-2xl sm:text-3xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">{title}</h2>
      </div>
      <p className="text-[#5C5447] dark:text-[#B5AEA0] text-sm sm:text-base leading-relaxed">{description}</p>
      <ul className="space-y-2.5 pt-2">
        {points.map((point) => (
          <li key={point} className="flex items-start gap-2.5">
            <Check className="w-4 h-4 mt-0.5 text-[#896A39] dark:text-[#DDBB82] shrink-0" />
            <span className="text-[#171B1C]/90 dark:text-[#F2EFE8]/90 text-sm">{point}</span>
          </li>
        ))}
      </ul>
    </div>
    <div className="flex-1 w-full">
      <div className="aspect-[4/3] rounded-2xl overflow-hidden relative group">
        <img
          src={imageUrl}
          alt={title}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#171B1C]/70 via-transparent to-transparent" />
      </div>
    </div>
  </ScrollReveal>
);

interface UseCasesPageProps {
  onGetStarted?: () => void;
}

const UseCasesPage: React.FC<UseCasesPageProps> = ({ onGetStarted }) => {
  return (
    <div className="max-w-6xl mx-auto py-12 px-4 sm:px-6 lg:px-8 space-y-20">
      <ScrollReveal className="text-center max-w-3xl mx-auto space-y-4">
        <p className="text-xs font-semibold tracking-wider text-[#896A39] dark:text-[#DDBB82]">
          Industry Solutions
        </p>
        <h1 className="text-4xl sm:text-5xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">
          Cultural Intelligence for Every Sector
        </h1>
        <p className="text-base sm:text-lg text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
          From pan-African financial institutions to creative studios and public sector initiatives, Olho AI adapts communications to the exact register and cultural context of each market.
        </p>
      </ScrollReveal>

      <div>
        <UseCaseSection
          title="Enterprise & Financial Services"
          subtitle="Global Business"
          description="Trust anchors commercial relationships across Africa. Olho AI ensures institutional communications, product messaging, and customer support respect regional formality and local expectations."
          points={[
            'Market-specific campaign adaptation across 54 African countries',
            'Formal executive correspondence tuned to regional etiquette',
            'Multilingual meeting insights and decision tracking',
          ]}
          icon={<Briefcase className="w-5 h-5" />}
          imageUrl={imgGlobalEnterprises}
        />

        <UseCaseSection
          title="Media, Film & Entertainment"
          subtitle="Creative Arts"
          description="Storytelling depends on subtext, rhythm, and humor. Our script and literary tools help writers and studios preserve emotional depth when adapting content across borders."
          points={[
            'Script localization preserving idioms and regional cadence',
            'Character voice consistency across multilingual dubbing',
            'Culturally calibrated subtitle adaptation',
          ]}
          icon={<Tv className="w-5 h-5" />}
          isReversed
          imageUrl={imgMarketingAgencies}
        />

        <UseCaseSection
          title="Public Institutions & Healthcare"
          subtitle="Civic & Social Impact"
          description="In public health and civic outreach, clarity builds community trust. Communicate critical guidance in terms that feel natural, accessible, and culturally grounded."
          points={[
            'Accessible public health localization across dialects',
            'Culturally sensitive community outreach materials',
            'Offline-capable reference packs for remote operations',
          ]}
          icon={<HeartPulse className="w-5 h-5" />}
          imageUrl={imgGovernments}
        />

        <UseCaseSection
          title="Technology, Research & Education"
          subtitle="Knowledge & Digital Platforms"
          description="Make complex technical documentation, academic research, and digital interfaces understandable in local languages without losing conceptual precision."
          points={[
            'Technical terminology adaptation and indigenous coinage awareness',
            'Cross-border academic and institutional collaboration',
            'Multilingual digital product workflows',
          ]}
          icon={<GraduationCap className="w-5 h-5" />}
          isReversed
          imageUrl={imgTechPlatforms}
        />
      </div>

      <ScrollReveal className="pt-4">
        <h2 className="text-2xl sm:text-3xl font-bold text-center text-[#171B1C] dark:text-[#F2EFE8] mb-6">
          Interactive Demonstration
        </h2>
        <DemoSection />
      </ScrollReveal>

      {onGetStarted && (
        <ScrollReveal className="py-10 text-center space-y-4">
          <h2 className="text-2xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">Ready to explore Olho AI?</h2>
          <p className="text-sm sm:text-base text-[#5C5447] dark:text-[#B5AEA0] max-w-xl mx-auto">
            Launch Olho Studio to test multilingual cultural adaptation across your target African markets.
          </p>
          <button
            onClick={onGetStarted}
            className="px-7 py-3 bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-[#F2EFE8] dark:text-[#171B1C] text-sm font-semibold rounded-lg transition-colors"
          >
            Launch Olho Studio
          </button>
        </ScrollReveal>
      )}
    </div>
  );
};

export default UseCasesPage;
