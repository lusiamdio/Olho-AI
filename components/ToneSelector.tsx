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
      <label htmlFor={id} className="text-[10px] font-semibold text-[#5C5447] dark:text-[#B5AEA0] mb-1 block">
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
          className="w-full py-2 pl-8 pr-7 rounded-lg text-xs font-medium focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none transition text-[#171B1C] dark:text-[#F2EFE8] appearance-none"
        >
          {tones.map((tone) => (
            <option key={tone.name} value={tone.name} className="bg-[#F2EFE8] dark:bg-[#1B1F20] text-[#171B1C] dark:text-[#F2EFE8]">
              {tone.name}
            </option>
          ))}
        </select>
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-[#5C5447] dark:text-[#B5AEA0]">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3.5 h-3.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
          </svg>
        </div>
      </div>
    </div>
  );
};

export default ToneSelector;