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
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3.5 h-3.5 text-[#5C5447] dark:text-[#B5AEA0]">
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
            <span key={i} className="font-bold text-[#896A39] dark:text-[#DDBB82] rounded-sm">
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
      <label htmlFor={id} className="text-[10px] font-semibold text-[#5C5447] dark:text-[#B5AEA0] mb-1">
        {label}
      </label>
      <button
        id={id}
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-2.5 py-2 flex items-center justify-between rounded-lg focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none transition text-[#171B1C] dark:text-[#F2EFE8] text-left text-xs font-medium"
      >
        <span className="truncate">{selectedLanguage?.name || 'Select'}</span>
        <ChevronDownIcon />
      </button>

      {isOpen && (
        <div className="absolute top-full mt-1.5 w-full min-w-[180px] bg-[#F2EFE8]/95 dark:bg-[#171B1C]/95 backdrop-blur-xl rounded-xl shadow-2xl z-50 animate-fade-in">
          <div className="p-2">
            <div className="relative">
              <div className="absolute inset-y-0 left-0 flex items-center pl-2.5 pointer-events-none">
                <SearchIcon className="w-3.5 h-3.5 text-[#5C5447] dark:text-[#B5AEA0]" />
              </div>
              <input
                type="text"
                placeholder="Search..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full py-1.5 pl-8 pr-2 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none transition placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50"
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
                    ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] font-semibold'
                    : 'text-[#171B1C] dark:text-[#F2EFE8]'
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