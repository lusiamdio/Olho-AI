import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, ArrowRight, Globe2, MessageSquare, Megaphone } from 'lucide-react';
import * as geminiService from '../../services/geminiService';
import ScrollReveal from './ScrollReveal';

type MarketKey = 'angola' | 'nigeria' | 'south-africa' | 'kenya';
type WorkspaceTab = 'marketing' | 'support' | 'conversation';

interface MarketExample {
  name: string;
  hub: string;
  languageLabel: string;
  langCode: string;
  register: string;
  literalTranslation: string;
  culturallyAdapted: string;
  culturalRationale: string;
  marketingHeadline: string;
  marketingBody: string;
  supportReply: string;
}

const MARKET_DATA: Record<MarketKey, MarketExample> = {
  angola: {
    name: 'Angola',
    hub: 'Luanda',
    languageLabel: 'Angolan Portuguese',
    langCode: 'pt',
    register: 'Formal & Trust-Centered',
    literalTranslation: 'Descubra a nossa nova plataforma de serviços financeiros.',
    culturallyAdapted: 'Conheça a nova solução pensada para impulsionar os seus negócios e proteger o seu futuro financeiro em Angola.',
    culturalRationale:
      'Angolan business communication favors respectful, relational framing ("pensada para" — designed for your reality) rather than direct imperative product slogans.',
    marketingHeadline: 'Mais segurança e proximidade para os seus objectivos financeiros.',
    marketingBody: 'Uma plataforma digital construída com respeito pela realidade económica de Angola e pelo crescimento das famílias e empresas.',
    supportReply: 'Bom dia. Agradecemos o seu contacto. Estamos inteiramente à disposição para acompanhar o seu processo passo a passo.',
  },
  nigeria: {
    name: 'Nigeria',
    hub: 'Lagos · Abuja',
    languageLabel: 'Nigerian English & Cultural Cadence',
    langCode: 'yo',
    register: 'Confident, Warm & Action-Oriented',
    literalTranslation: 'Discover our new financial services platform.',
    culturallyAdapted: 'Step into smarter financial growth—built to move at your pace, support your hustle, and secure tomorrow.',
    culturalRationale:
      'In Nigeria’s high-velocity commercial landscape, messaging resonates strongest when it affirms ambition, reliability, and tangible forward momentum.',
    marketingHeadline: 'Built for the ambition that moves Nigeria forward.',
    marketingBody: 'From daily business settlements to long-term wealth building, manage every financial step with speed and confidence.',
    supportReply: 'Welcome! We appreciate your patience—let’s get your transaction resolved right away and keep you moving.',
  },
  'south-africa': {
    name: 'South Africa',
    hub: 'Johannesburg · Cape Town',
    languageLabel: 'South African English · isiZulu Context',
    langCode: 'zu',
    register: 'Inclusive, Grounded & Transparent',
    literalTranslation: 'Thola inkundla yethu entsha yezinsizakalo zezezimali.',
    culturallyAdapted: 'Siyakwamukela endleleni entsha yokuphatha izimali zakho ngokuzethemba nangokubambisana (Built for shared prosperity and financial clarity).',
    culturalRationale:
      'Effective South African enterprise communication pairs transparent clarity with Ubuntu-grounded community reassurance across multilingual audiences.',
    marketingHeadline: 'Financial clarity designed for how South Africa builds together.',
    marketingBody: 'Transparent tools for individuals, growing enterprises, and cross-border teams operating across SADC.',
    supportReply: 'Sawubona — thank you for reaching out. Our specialist team is reviewing your request and will confirm every detail clearly.',
  },
  kenya: {
    name: 'Kenya',
    hub: 'Nairobi · Mombasa',
    languageLabel: 'Swahili · East African English',
    langCode: 'sw',
    register: 'Relational, Mobile-First & Clear',
    literalTranslation: 'Gundua jukwaa letu jipya la huduma za kifedha.',
    culturallyAdapted: 'Karibu kwenye njia rahisi na ya kuaminika ya kukuza fedha zako na biashara yako kila siku.',
    culturalRationale:
      'Kenyan Swahili communication emphasizes warmth ("Karibu"), everyday ease ("rahisi"), and verifiable trust ("ya kuaminika") for mobile-first financial adoption.',
    marketingHeadline: 'Huduma za kifedha zilizo karibu nawe, kwa kila hatua ya biashara.',
    marketingBody: 'Fanya malipo, dhibiti akiba, na ukuze biashara yako kwa uwazi na usalama wa hali ya juu.',
    supportReply: 'Hujambo! Asante kwa kuwasiliana nasi. Tumepokea ujumbe wako na tunashughulikia ombi lako mara moja.',
  },
};

const QUICK_INPUTS = [
  'Discover our new financial services platform.',
  'We are committed to supporting local enterprise growth.',
  'Thank you for choosing our platform—our team is ready to assist.',
];

interface PlatformShowcaseProps {
  onLaunchStudio: () => void;
}

const PlatformShowcase: React.FC<PlatformShowcaseProps> = ({ onLaunchStudio }) => {
  const [selectedMarket, setSelectedMarket] = useState<MarketKey>('angola');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('marketing');
  const [inputText, setInputText] = useState('Discover our new financial services platform.');
  const [liveResult, setLiveResult] = useState<{
    direct: string;
    adapted: string;
    explanation: string;
    market: MarketKey;
    prompt: string;
  } | null>(null);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [synthError, setSynthError] = useState<string | null>(null);

  const market = MARKET_DATA[selectedMarket];
  const isDefaultPrompt = inputText.trim() === 'Discover our new financial services platform.';
  const showLiveResult = liveResult && liveResult.market === selectedMarket && liveResult.prompt === inputText.trim();

  const handleRunLiveAI = async () => {
    if (!inputText.trim()) return;
    setIsSynthesizing(true);
    setSynthError(null);
    try {
      const res = await geminiService.getNuancedTranslation(
        inputText,
        'en',
        market.langCode,
        'Business'
      );
      setLiveResult({
        direct: res.directTranslation,
        adapted: res.culturallyAwareTranslation,
        explanation: res.explanation,
        market: selectedMarket,
        prompt: inputText.trim(),
      });
    } catch (err) {
      setSynthError(
        err instanceof Error
          ? err.message
          : 'Live synthesis requires an active AI service key. Showing illustrative market output below.'
      );
    } finally {
      setIsSynthesizing(false);
    }
  };

  return (
    <section id="showcase-section" className="py-24 sm:py-32">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <ScrollReveal className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold tracking-wider text-[#896A39] dark:text-[#DDBB82] mb-3">
              Experience the Platform
            </p>
            <h2 className="text-3xl sm:text-5xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight leading-tight text-balance">
              See what intelligent expansion looks like.
            </h2>
          </div>
          <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] max-w-sm leading-relaxed">
            Interactive previews below show <strong className="text-[#171B1C] dark:text-[#F2EFE8]">illustrative demonstrations</strong> of cultural adaptation across four African markets, distinct from validated market research or live production API outputs.
          </p>
        </ScrollReveal>

        {/* Open Borderless Workspace Controls */}
        <ScrollReveal className="space-y-8">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2" role="tablist">
              <button
                role="tab"
                aria-selected={activeTab === 'marketing'}
                onClick={() => setActiveTab('marketing')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'marketing'
                    ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                    : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5" />
                <span>Marketing Adaptation</span>
              </button>
              <button
                role="tab"
                aria-selected={activeTab === 'support'}
                onClick={() => setActiveTab('support')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'support'
                    ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                    : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Customer Support</span>
              </button>
              <button
                role="tab"
                aria-selected={activeTab === 'conversation'}
                onClick={() => setActiveTab('conversation')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'conversation'
                    ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                    : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                }`}
              >
                <Globe2 className="w-3.5 h-3.5" />
                <span>Conversational Intelligence</span>
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mr-1">Target Market:</span>
              {(['angola', 'nigeria', 'south-africa', 'kenya'] as MarketKey[]).map((key) => {
                const active = selectedMarket === key;
                return (
                  <button
                    key={key}
                    onClick={() => setSelectedMarket(key)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-[#896A39] dark:text-[#DDBB82] underline underline-offset-4'
                        : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                    }`}
                  >
                    {MARKET_DATA[key].name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14">
            {/* Left 5 Cols: Borderless Input & Sample Prompts */}
            <div className="lg:col-span-5 space-y-5">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label htmlFor="showcase-input" className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                    Source Message (Global English)
                  </label>
                  <span className="text-xs text-[#5C5447] dark:text-[#B5AEA0] font-mono-tabular">
                    {market.hub}
                  </span>
                </div>
                <textarea
                  id="showcase-input"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  rows={3}
                  className="w-full p-4 rounded-xl text-sm text-[#171B1C] dark:text-[#F2EFE8] placeholder-[#5C5447]/60 dark:placeholder-[#B5AEA0]/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A66B] transition-colors resize-none"
                  placeholder="Enter a campaign message or customer prompt..."
                />
              </div>

              <div className="space-y-1.5">
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Sample prompts:</p>
                <div className="flex flex-col gap-1">
                  {QUICK_INPUTS.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setInputText(sample)}
                      className={`text-left text-xs py-1.5 transition-colors ${
                        inputText === sample
                          ? 'text-[#896A39] dark:text-[#DDBB82] font-semibold'
                          : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                      }`}
                    >
                      "{sample}"
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-5">
                <button
                  type="button"
                  onClick={handleRunLiveAI}
                  disabled={isSynthesizing}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-60 text-xs font-semibold text-[#F2EFE8] dark:text-[#171B1C] transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isSynthesizing ? 'Synthesizing...' : 'Run Live AI Synthesis'}</span>
                </button>
                <button
                  type="button"
                  onClick={onLaunchStudio}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] hover:text-[#896A39] dark:hover:text-[#DDBB82] transition-colors"
                >
                  <span>Open Full Studio</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {synthError && (
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">{synthError}</p>
              )}
            </div>

            {/* Right 7 Cols: Borderless Comparison & Cultural Context */}
            <div className="lg:col-span-7 space-y-6">
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${selectedMarket}-${activeTab}-${showLiveResult ? 'live' : 'demo'}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                    <div className="flex items-center gap-2">
                      <span className="text-[#896A39] dark:text-[#DDBB82] font-semibold">{market.name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{market.languageLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{market.register}</span>
                    </div>
                    <span className="font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8]">
                      {showLiveResult ? 'Live AI Output' : 'Illustrative Demonstration'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0]">
                        Literal Translation
                      </p>
                      <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0]/90 leading-relaxed italic">
                        "{showLiveResult
                          ? liveResult.direct
                          : isDefaultPrompt
                          ? market.literalTranslation
                          : inputText}"
                      </p>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82]">
                        Culturally Adapted Communication
                      </p>
                      <p className="text-base font-medium text-[#171B1C] dark:text-[#F2EFE8] leading-relaxed">
                        "{showLiveResult
                          ? liveResult.adapted
                          : activeTab === 'support'
                          ? market.supportReply
                          : market.culturallyAdapted}"
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4 pt-2">
                    <div>
                      <h4 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-1">
                        Cultural Adaptation Context
                      </h4>
                      <p className="text-xs sm:text-sm text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
                        {showLiveResult ? liveResult.explanation : market.culturalRationale}
                      </p>
                    </div>

                    {activeTab === 'marketing' && (
                      <div className="pt-2">
                        <p className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] mb-1">
                          Market-Specific Campaign Preview ({market.name})
                        </p>
                        <p className="text-lg font-bold text-[#171B1C] dark:text-[#F2EFE8]">
                          {market.marketingHeadline}
                        </p>
                        <p className="text-xs sm:text-sm text-[#5C5447] dark:text-[#B5AEA0] mt-1 leading-relaxed">
                          {market.marketingBody}
                        </p>
                      </div>
                    )}
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
};

export default PlatformShowcase;
