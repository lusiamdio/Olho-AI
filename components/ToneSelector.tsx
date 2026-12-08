import React from 'react';
import type { Tone } from '../types';

interface ToneSelectorProps {
  label: string;
  tones: Tone[];
  value: string;
  onChange: (value: string) => void;
}

const ToneSelector: React.FC<ToneSelectorProps> = ({ label, tones, value, onChange }) => {
  const selectedTone = tones.find((t) => t.name === value);
  const id = `tone-selector-${label.toLowerCase().replace(/\s/g, '-')}`;

  return (
    <div className="w-full">
      <label htmlFor={id} className="text-[10px] font-semibold text-[#475569] dark:text-[#A7B0C0] mb-1 block">
        {label}
      </label>
      <div className="relative">
        {selectedTone && (
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[14px] pointer-events-none z-10">
            {selectedTone.emoji}
          </span>
        )}
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full py-2 pl-8 pr-7 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-lg text-xs font-medium focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none transition text-[#0B1424] dark:text-[#F5F7FA] appearance-none"
        >
          {tones.map((tone) => (
            <option key={tone.name} value={tone.name} className="bg-white dark:bg-[#080B12] text-[#0B1424] dark:text-[#F5F7FA]">
              {tone.name}
            </option>
          ))}
        </select>
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-[#475569] dark:text-[#A7B0C0]">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3.5 h-3.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
          </svg>
        </div>
      </div>
    </div>
  );
};

export default ToneSelector;