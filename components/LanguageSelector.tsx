import React, { useState, useMemo, useRef, useEffect } from 'react';
import type { Language } from '../types';
import { SearchIcon, CheckIcon } from './Icons';

interface LanguageSelectorProps {
  label: string;
  languages: Language[];
  value: string;
  onChange: (value: string) => void;
}

const ChevronDownIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3.5 h-3.5 text-[#475569] dark:text-[#A7B0C0]">
    <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
  </svg>
);

const LanguageSelector: React.FC<LanguageSelectorProps> = ({ label, languages, value, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selectedLanguage = useMemo(() => languages.find((lang) => lang.code === value) || null, [languages, value]);

  const filteredLanguages = useMemo(() => {
    if (!searchTerm) return languages;
    return languages.filter((lang) => lang.name.toLowerCase().includes(searchTerm.toLowerCase()));
  }, [languages, searchTerm]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleSelect = (code: string) => {
    onChange(code);
    setIsOpen(false);
    setSearchTerm('');
  };

  const getHighlightedText = (text: string, highlight: string) => {
    if (!highlight.trim()) {
      return <span>{text}</span>;
    }
    const parts = text.split(new RegExp(`(${highlight})`, 'gi'));
    return (
      <span>
        {parts.map((part, i) =>
          part.toLowerCase() === highlight.toLowerCase() ? (
            <span key={i} className="font-bold text-[#2563EB] dark:text-[#4DE4E8] bg-[#2563EB]/15 rounded-sm">
              {part}
            </span>
          ) : (
            part
          )
        )}
      </span>
    );
  };

  const id = `lang-selector-${label.toLowerCase()}`;

  return (
    <div className="flex flex-col w-full relative" ref={dropdownRef}>
      <label htmlFor={id} className="text-[10px] font-semibold text-[#475569] dark:text-[#A7B0C0] mb-1">
        {label}
      </label>
      <button
        id={id}
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-2.5 py-2 flex items-center justify-between bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-lg focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none transition text-[#0B1424] dark:text-[#F5F7FA] text-left text-xs font-medium"
      >
        <span className="truncate">{selectedLanguage?.name || 'Select'}</span>
        <ChevronDownIcon />
      </button>

      {isOpen && (
        <div className="absolute top-full mt-1.5 w-full min-w-[180px] bg-white/95 dark:bg-[#0B1424]/95 backdrop-blur-xl rounded-xl shadow-2xl z-50 animate-fade-in">
          <div className="p-2">
            <div className="relative">
              <div className="absolute inset-y-0 left-0 flex items-center pl-2.5 pointer-events-none">
                <SearchIcon className="w-3.5 h-3.5 text-[#475569] dark:text-[#A7B0C0]" />
              </div>
              <input
                type="text"
                placeholder="Search..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full py-1.5 pl-8 pr-2 bg-slate-900/[0.05] dark:bg-white/[0.05] rounded-lg text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none transition placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50"
                autoFocus
              />
            </div>
          </div>
          <ul className="max-h-52 overflow-y-auto p-1.5 custom-scrollbar">
            {filteredLanguages.map((lang) => (
              <li
                key={lang.code}
                onClick={() => handleSelect(lang.code)}
                className={`px-2.5 py-1.5 text-xs rounded-lg cursor-pointer flex items-center justify-between transition-colors ${
                  value === lang.code
                    ? 'bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] font-semibold'
                    : 'hover:bg-slate-900/5 dark:hover:bg-white/5 text-[#0B1424] dark:text-[#F5F7FA]'
                }`}
              >
                {getHighlightedText(lang.name, searchTerm)}
                {value === lang.code && <CheckIcon className="w-3.5 h-3.5" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default LanguageSelector;