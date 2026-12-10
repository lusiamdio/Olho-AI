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
            <h2 className="text-3xl sm:text-4xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">
              Experience Olho AI Intelligence
            </h2>
            <p className="mt-4 text-[#5C5447] dark:text-[#B5AEA0]">
              Compare literal translation against culturally adapted communication across African linguistic contexts.
            </p>
          </div>
        )}
        <div className="mt-8 max-w-4xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0] mb-2 block">
                Source Expression (English)
              </label>
              <textarea
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                rows={3}
                className="w-full p-3.5 rounded-xl text-sm text-[#171B1C] dark:text-[#F2EFE8] focus:outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] transition resize-none"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0] mb-2 block">
                Target Language
              </label>
              <select
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="w-full p-3.5 rounded-xl text-sm text-[#171B1C] dark:text-[#F2EFE8] focus:outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] transition"
              >
                <option value="sw" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Swahili</option>
                <option value="yo" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Yoruba</option>
                <option value="zu" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Zulu</option>
                <option value="ha" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Hausa</option>
                <option value="pt" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Portuguese (Angola / Mozambique)</option>
              </select>
            </div>
          </div>
          <div className="mt-6 text-center">
            <button
              onClick={handleTranslate}
              disabled={isLoading}
              className="px-7 py-2.5 bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-[#F2EFE8] dark:text-[#171B1C] text-sm font-semibold rounded-lg disabled:opacity-50 disabled:cursor-wait transition-colors"
            >
              {isLoading ? 'Translating...' : 'Run Cultural Translation'}
            </button>
          </div>
          {error && <p className="text-center text-red-500 dark:text-red-400 text-sm mt-4">{error}</p>}
          {translationResult && (
            <div className="mt-10 animate-fade-in">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div>
                  <h4 className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82]">
                    Culturally Adapted Output
                  </h4>
                  <p className="mt-2 text-[#171B1C] dark:text-[#F2EFE8] text-lg italic">
                    "{translationResult.culturallyAwareTranslation}"
                  </p>
                </div>
                <div className="text-sm space-y-3">
                  <div>
                    <h4 className="text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Literal Translation</h4>
                    <p className="mt-1 text-[#5C5447] dark:text-[#B5AEA0]/80 italic">
                      "{translationResult.directTranslation}"
                    </p>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Cultural Context</h4>
                    <p className="mt-1 text-[#5C5447] dark:text-[#B5AEA0]">{translationResult.explanation}</p>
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
