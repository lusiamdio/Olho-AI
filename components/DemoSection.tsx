import React, { useState } from 'react';
import * as geminiService from '../services/geminiService';
import type { TranslationResult } from '../types';
import ScrollReveal from './olho/ScrollReveal';

interface DemoSectionProps {
  isLandingSection?: boolean;
}

const DemoSection: React.FC<DemoSectionProps> = ({ isLandingSection = false }) => {
  const [sourceText, setSourceText] = useState('A roaring lion kills no game.');
  const [translationResult, setTranslationResult] = useState<TranslationResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [targetLang, setTargetLang] = useState('sw');

  const handleTranslate = async () => {
    if (!sourceText) return;
    setIsLoading(true);
    setError(null);
    setTranslationResult(null);
    try {
      const result = await geminiService.getNuancedTranslation(sourceText, 'en', targetLang, 'Poetic');
      setTranslationResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section id="demo" className={isLandingSection ? 'py-20 sm:py-24' : ''}>
      <ScrollReveal className={isLandingSection ? 'container mx-auto px-4 sm:px-6 lg:px-8' : ''}>
        {isLandingSection && (
          <div className="text-center max-w-3xl mx-auto">
            <h2 className="text-3xl sm:text-4xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">
              Experience Olho AI Intelligence
            </h2>
            <p className="mt-4 text-[#475569] dark:text-[#A7B0C0]">
              Compare literal translation against culturally adapted communication across African linguistic contexts.
            </p>
          </div>
        )}
        <div className="mt-8 max-w-4xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] mb-2 block">
                Source Expression (English)
              </label>
              <textarea
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                rows={3}
                className="w-full p-3.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-sm text-[#0B1424] dark:text-[#F5F7FA] focus:outline-none focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] transition resize-none"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] mb-2 block">
                Target Language
              </label>
              <select
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="w-full p-3.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-sm text-[#0B1424] dark:text-[#F5F7FA] focus:outline-none focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] transition"
              >
                <option value="sw" className="bg-white dark:bg-[#080B12]">Swahili</option>
                <option value="yo" className="bg-white dark:bg-[#080B12]">Yoruba</option>
                <option value="zu" className="bg-white dark:bg-[#080B12]">Zulu</option>
                <option value="ha" className="bg-white dark:bg-[#080B12]">Hausa</option>
                <option value="pt" className="bg-white dark:bg-[#080B12]">Portuguese (Angola / Mozambique)</option>
              </select>
            </div>
          </div>
          <div className="mt-6 text-center">
            <button
              onClick={handleTranslate}
              disabled={isLoading}
              className="px-7 py-2.5 bg-[#2563EB] dark:bg-[#397BFF] hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] text-[#F5F7FA] text-sm font-semibold rounded-lg disabled:opacity-50 disabled:cursor-wait transition-colors"
            >
              {isLoading ? 'Translating...' : 'Run Cultural Translation'}
            </button>
          </div>
          {error && <p className="text-center text-red-500 dark:text-red-400 text-sm mt-4">{error}</p>}
          {translationResult && (
            <div className="mt-10 animate-fade-in">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div>
                  <h4 className="text-xs font-semibold text-[#0891B2] dark:text-[#4DE4E8]">
                    Culturally Adapted Output
                  </h4>
                  <p className="mt-2 text-[#0B1424] dark:text-[#F5F7FA] text-lg italic">
                    "{translationResult.culturallyAwareTranslation}"
                  </p>
                </div>
                <div className="text-sm space-y-3">
                  <div>
                    <h4 className="text-xs font-semibold text-[#475569] dark:text-[#A7B0C0]">Literal Translation</h4>
                    <p className="mt-1 text-[#475569] dark:text-[#A7B0C0]/80 italic">
                      "{translationResult.directTranslation}"
                    </p>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-[#475569] dark:text-[#A7B0C0]">Cultural Context</h4>
                    <p className="mt-1 text-[#475569] dark:text-[#A7B0C0]">{translationResult.explanation}</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </ScrollReveal>
    </section>
  );
};

export default DemoSection;
