import React, { useState, useMemo } from 'react';
import type { LibraryItem } from '../types';
import { SearchIcon, TranslateIcon, VolumeUpIcon } from './Icons';

interface LibraryProps {
  libraryItems: LibraryItem[];
  onSelectExample: (item: LibraryItem) => void;
}

const Library: React.FC<LibraryProps> = ({ libraryItems, onSelectExample }) => {
  const [searchTerm, setSearchTerm] = useState('');

  const filteredItems = useMemo(() => {
    if (!searchTerm.trim()) {
      return libraryItems;
    }
    const lowercasedTerm = searchTerm.toLowerCase();
    return libraryItems.filter(item =>
      item.text.toLowerCase().includes(lowercasedTerm) ||
      item.meaning.toLowerCase().includes(lowercasedTerm)
    );
  }, [searchTerm, libraryItems]);

  const handlePlayAudio = (audioUrl: string) => {
    try {
      const audio = new Audio(audioUrl);
      audio.play().catch(e => console.error("Error playing audio:", e));
    } catch (e) {
      console.error("Failed to create or play audio:", e);
    }
  };

  return (
    <div className="flex flex-col animate-fade-in max-w-6xl mx-auto py-4 px-4">
      <div className="text-center mb-8">
        <h1 className="font-brand text-2xl md:text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA] tracking-tight">Content Library</h1>
        <p className="text-sm text-[#475569] dark:text-[#A7B0C0] mt-1 max-w-xl mx-auto">
          Discover wisdom across African languages. Search proverbs, idioms, and regional phrases.
        </p>
      </div>

      <div className="mb-8 sticky top-0 z-10">
        <div className="relative max-w-xl mx-auto">
          <div className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none">
            <SearchIcon className="w-4 h-4 text-[#475569] dark:text-[#A7B0C0]" />
          </div>
          <input
            type="text"
            placeholder="Search library..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full p-2.5 pl-10 bg-slate-900/[0.04] dark:bg-white/[0.04] backdrop-blur-md rounded-xl text-sm focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none transition placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50 text-[#0B1424] dark:text-[#F5F7FA]"
          />
        </div>
      </div>

      {filteredItems.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => (
            <div key={item.id} className="bg-slate-900/[0.03] dark:bg-white/[0.03] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.05] p-5 rounded-2xl flex flex-col group relative transition-all">
              <div className="flex-grow">
                <div className="flex justify-between items-start mb-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#2563EB] dark:text-[#4DE4E8]">{item.type}</span>
                </div>
                <blockquote className="text-sm font-semibold text-[#0B1424] dark:text-[#F5F7FA] leading-snug">
                  "{item.text}"
                </blockquote>
                <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-2.5 leading-relaxed line-clamp-3">{item.meaning}</p>
              </div>
              <div className="mt-4 pt-3 flex items-center justify-between">
                <p className="text-[11px] font-mono-tabular text-[#475569] dark:text-[#A7B0C0] uppercase">{item.source} → {item.target}</p>
                <div className="flex items-center gap-2">
                  {item.audioUrl && (
                    <button
                      onClick={() => handlePlayAudio(item.audioUrl!)}
                      className="p-1.5 bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#475569] dark:text-[#A7B0C0] rounded-lg hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors"
                      title="Play audio"
                    >
                      <VolumeUpIcon className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => onSelectExample(item)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-[#2563EB]/10 dark:bg-[#397BFF]/15 text-[#2563EB] dark:text-[#4DE4E8] font-semibold rounded-lg text-xs hover:bg-[#2563EB]/20 dark:hover:bg-[#397BFF]/25 transition-colors"
                    title="Translate"
                  >
                    <TranslateIcon className="w-3.5 h-3.5" />
                    <span>Use</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-12">
          <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA]">No items found.</p>
          <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-1">Try a different keyword.</p>
        </div>
      )}
    </div>
  );
};

export default Library;
