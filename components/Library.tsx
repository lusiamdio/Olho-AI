import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Bookmark,
  Plus,
  Trash2,
  Volume2,
  Copy,
  Check,
  ArrowUpRight,
  Download,
  BookOpen,
  X,
} from 'lucide-react';
import type { LibraryItem, LibraryItemType, CustomLibraryEntry } from '../types';
import {
  fetchLibraryWorkspace,
  toggleLibraryBookmark,
  createCustomLibraryEntry,
  deleteCustomLibraryEntry,
} from '../services/tokenClient';

interface LibraryProps {
  libraryItems: LibraryItem[];
  onSelectExample: (item: LibraryItem) => void;
}

const CURATED_CORPUS: LibraryItem[] = [
  {
    id: 'curated-1',
    type: 'Proverb',
    text: 'Haraka haraka haina baraka',
    source: 'Swahili',
    target: 'English',
    tone: 'Diplomatic',
    region: 'East Africa',
    domain: 'Executive Advisory',
    exampleTranslation: 'Haste has no blessing; measured execution preserves trust.',
    meaning:
      'Used in boardrooms and partnership negotiations across Kenya and Tanzania to signal that rushing due diligence undermines long-term outcomes.',
    etymology: 'Coastal Swahili mercantile tradition emphasizing deliberate consensus before closing trade agreements.',
  },
  {
    id: 'curated-2',
    type: 'Proverb',
    text: 'Ìwà lẹwà ọmọ ènìyàn',
    source: 'Yoruba',
    target: 'English',
    tone: 'Formal',
    region: 'Nigeria (Lagos)',
    domain: 'Brand & Governance',
    exampleTranslation: 'Character is the true beauty and credibility of a person.',
    meaning:
      'Captures Yoruba ethical philosophy (Ọmọlúàbí): brand reputation and corporate integrity outweigh flashy marketing claims.',
    etymology: 'Rooted in classical Ifá oral philosophy on moral character and public trust.',
  },
  {
    id: 'curated-3',
    type: 'Idiom',
    text: 'Umuntu ngumuntu ngabantu',
    source: 'Zulu',
    target: 'English',
    tone: 'Inspirational',
    region: 'South Africa',
    domain: 'People & Community',
    exampleTranslation: 'A person is a person through other people.',
    meaning:
      'Core expression of Ubuntu philosophy; essential when framing stakeholder value, employee culture, or fintech mutual-aid products.',
    etymology: 'Nguni Bantu ethical maxim shared across Zulu and Xhosa communities.',
  },
  {
    id: 'curated-4',
    type: 'Business',
    text: 'Akwaba — Karibu sana katika ushirikiano wetu mpya',
    source: 'Swahili',
    target: 'English',
    tone: 'Business',
    region: 'Kenya & Tanzania',
    domain: 'Partner Onboarding',
    exampleTranslation: 'Warm welcome into our new commercial partnership.',
    meaning:
      'Balanced hospitality opening for East African enterprise onboarding emails and kickoff decks without sounding overly transactional.',
    etymology: 'Combines pan-African welcoming etiquette with formal Swahili corporate register.',
  },
  {
    id: 'curated-5',
    type: 'Proverb',
    text: 'Haɗin kai ƙarfi ne',
    source: 'Hausa',
    target: 'English',
    tone: 'Persuasive',
    region: 'Nigeria (Kano)',
    domain: 'Operations',
    exampleTranslation: 'Unity of purpose is strength.',
    meaning:
      'Frequently invoked in Northern Nigerian trade networks and supplier summits to align regional distributors around a shared quota.',
    etymology: 'Trans-Saharan commercial Hausa idiom emphasizing collective bargaining power.',
  },
  {
    id: 'curated-6',
    type: 'Idiom',
    text: 'ድር ቢያብር አንበሳ ያስር',
    source: 'Amharic',
    target: 'English',
    tone: 'Diplomatic',
    region: 'Ethiopia',
    domain: 'Leadership',
    exampleTranslation: 'When spider webs unite, they can tie up a lion.',
    meaning:
      'Signals the power of coordinated institutional alliances across ministries, NGOs, or distributed engineering teams.',
    etymology: 'Traditional Ethiopian Amharic proverb (Dir biyabir anbesa yasir).',
  },
  {
    id: 'curated-7',
    type: 'Business',
    text: 'Nous restons à votre entière disposition pour finaliser l’accord cadre',
    source: 'French',
    target: 'English',
    tone: 'Formal',
    region: 'Senegal & Ivory Coast',
    domain: 'B2B Agreements',
    exampleTranslation: 'We remain at your complete disposal to finalize the framework agreement.',
    meaning:
      'Standard West African Francophone closing etiquette; abrupt English-style sign-offs often read as cold in Dakar or Abidjan executive correspondence.',
    etymology: 'OHADA commercial correspondence register adapted to Francophone West Africa.',
  },
  {
    id: 'curated-8',
    type: 'Legal',
    text: 'Kwa mujibu wa masharti ya mkataba huu na sheria za nchi',
    source: 'Swahili',
    target: 'English',
    tone: 'Formal',
    region: 'Tanzania & Kenya',
    domain: 'Legal & Compliance',
    exampleTranslation: 'Pursuant to the terms of this agreement and applicable national law.',
    meaning:
      'Standardized statutory preamble phrasing for bilingual Swahili/English commercial terms of service and NDAs.',
    etymology: 'East African Community harmonized statutory drafting style.',
  },
  {
    id: 'curated-9',
    type: 'Proverb',
    text: 'Onye aghana nwanne ya',
    source: 'Igbo',
    target: 'English',
    tone: 'Inspirational',
    region: 'Nigeria (Southeast)',
    domain: 'Financial Inclusion',
    exampleTranslation: 'Leave no brother or sister behind.',
    meaning:
      'Resonates strongly in cooperative savings, diaspora remittance, and inclusive health campaigns across Eastern Nigeria.',
    etymology: 'Igbo communal solidarity principle.',
  },
  {
    id: 'curated-10',
    type: 'Phrase',
    text: 'Ndiyo maana tunaboresha huduma zetu kila siku',
    source: 'Swahili',
    target: 'English',
    tone: 'Friendly',
    region: 'General (Standard)',
    domain: 'Customer Support',
    exampleTranslation: 'That is why we improve our services every single day.',
    meaning:
      'Polite, accountability-forward customer care response explaining product improvements without defensive phrasing.',
    etymology: 'Modern East African service-center register.',
  },
  {
    id: 'curated-11',
    type: 'Business',
    text: 'Estamos comprometidos com a transparência em cada transação',
    source: 'Portuguese',
    target: 'English',
    tone: 'Business',
    region: 'Angola & Mozambique',
    domain: 'Fintech Trust',
    exampleTranslation: 'We are committed to transparency in every transaction.',
    meaning:
      'Preferred Lusophone African phrasing for banking disclosures, remittance confirmations, and compliance banners.',
    etymology: 'Lusophone financial communications convention.',
  },
  {
    id: 'curated-12',
    type: 'Idiom',
    text: 'Nit, nit ay garabam',
    source: 'Wolof',
    target: 'English',
    tone: 'Diplomatic',
    region: 'Senegal',
    domain: 'Customer Care',
    exampleTranslation: 'Human beings are each other’s medicine.',
    meaning:
      'Deeply resonant Wolof maxim used in healthcare outreach, community banking, and conflict mediation across Senegal and The Gambia.',
    etymology: 'Classical Wolof proverb celebrating mutual care and social cohesion.',
  },
];

type FilterTab = 'All' | 'Proverb' | 'Idiom' | 'Business' | 'Legal' | 'Phrase' | 'Saved';

const CATEGORY_TABS: FilterTab[] = ['All', 'Proverb', 'Idiom', 'Business', 'Legal', 'Phrase', 'Saved'];

function escapeCsvCell(val: string) {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const Library: React.FC<LibraryProps> = ({ libraryItems, onSelectExample }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState<FilterTab>('All');
  const [languageFilter, setLanguageFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'default' | 'alpha' | 'lang'>('default');

  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [customItems, setCustomItems] = useState<CustomLibraryEntry[]>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);

  const [selectedDetail, setSelectedDetail] = useState<LibraryItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Add Custom Entry Drawer/Form
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newType, setNewType] = useState<LibraryItemType>('Business');
  const [newSource, setNewSource] = useState('Swahili');
  const [newTarget, setNewTarget] = useState('English');
  const [newTone, setNewTone] = useState('Business');
  const [newDomain, setNewDomain] = useState('Operations');
  const [newText, setNewText] = useState('');
  const [newMeaning, setNewMeaning] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [isSavingCustom, setIsSavingCustom] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setWorkspaceLoading(true);
    fetchLibraryWorkspace()
      .then((res) => {
        if (!cancelled) {
          setBookmarks(res.bookmarks || []);
          setCustomItems(res.customItems || []);
        }
      })
      .catch(() => {
        // fallback cleanly
      })
      .finally(() => {
        if (!cancelled) setWorkspaceLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const combinedItems = useMemo<LibraryItem[]>(() => {
    const mappedCustom: LibraryItem[] = customItems.map((c) => ({
      id: c.id,
      type: (c.type as LibraryItemType) || 'Phrase',
      text: c.text,
      source: c.source,
      target: c.target,
      tone: c.tone,
      meaning: c.meaning,
      domain: c.domain || 'Workspace Custom',
      isCustom: true,
    }));

    const seenTexts = new Set<string>();
    const merged: LibraryItem[] = [];
    for (const item of [...mappedCustom, ...libraryItems, ...CURATED_CORPUS]) {
      const dedupeKey = `${item.source}:${item.text.toLowerCase()}`;
      if (!seenTexts.has(dedupeKey)) {
        seenTexts.add(dedupeKey);
        merged.push(item);
      }
    }
    return merged;
  }, [customItems, libraryItems]);

  const availableLanguages = useMemo(() => {
    const set = new Set<string>();
    combinedItems.forEach((i) => {
      if (i.source) set.add(i.source);
    });
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [combinedItems]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = combinedItems.filter((item) => {
      const key = String(item.id);
      if (activeCategory === 'Saved' && !bookmarks.includes(key)) return false;
      if (activeCategory !== 'All' && activeCategory !== 'Saved' && item.type !== activeCategory) return false;
      if (languageFilter !== 'All' && item.source !== languageFilter) return false;
      if (!q) return true;
      return (
        item.text.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q) ||
        (item.domain || '').toLowerCase().includes(q) ||
        (item.exampleTranslation || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'alpha') {
      return [...list].sort((a, b) => a.text.localeCompare(b.text));
    }
    if (sortBy === 'lang') {
      return [...list].sort((a, b) => a.source.localeCompare(b.source));
    }
    return list;
  }, [combinedItems, activeCategory, languageFilter, searchTerm, sortBy, bookmarks]);

  const handleToggleBookmark = async (item: LibraryItem) => {
    const key = String(item.id);
    const prevBookmarks = bookmarks;
    const optimistic = bookmarks.includes(key) ? bookmarks.filter((b) => b !== key) : [...bookmarks, key];
    setBookmarks(optimistic);
    try {
      const res = await toggleLibraryBookmark(key);
      setBookmarks(res.bookmarks);
    } catch {
      setBookmarks(prevBookmarks);
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    if (!newText.trim() || !newMeaning.trim()) {
      setAddError('Enter both the phrase text and usage/meaning context.');
      return;
    }
    setIsSavingCustom(true);
    try {
      const created = await createCustomLibraryEntry({
        type: newType,
        text: newText.trim(),
        source: newSource.trim() || 'English',
        target: newTarget.trim() || 'Swahili',
        tone: newTone,
        meaning: newMeaning.trim(),
        domain: newDomain.trim() || 'Operations',
      });
      setCustomItems((prev) => [created, ...prev]);
      setNewText('');
      setNewMeaning('');
      setIsAddOpen(false);
    } catch (err: any) {
      setAddError(err?.message || 'Unable to save entry.');
    } finally {
      setIsSavingCustom(false);
    }
  };

  const handleDeleteCustom = async (id: string) => {
    try {
      await deleteCustomLibraryEntry(id);
      setCustomItems((prev) => prev.filter((c) => c.id !== id));
      if (selectedDetail && String(selectedDetail.id) === id) {
        setSelectedDetail(null);
      }
    } catch {
      // ignore
    }
  };

  const handlePlayAudio = (item: LibraryItem) => {
    if (item.audioUrl) {
      try {
        const audio = new Audio(item.audioUrl);
        audio.play().catch(() => {});
        return;
      } catch {
        // fallback to speech synthesis
      }
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(item.text);
      utter.rate = 0.92;
      window.speechSynthesis.speak(utter);
    }
  };

  const handleCopy = (item: LibraryItem) => {
    const payload = item.exampleTranslation ? `${item.text}\n(${item.exampleTranslation})` : item.text;
    navigator.clipboard.writeText(payload);
    const id = String(item.id);
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
  };

  const handleExportCsv = () => {
    const header = ['Type', 'Source', 'Target', 'Tone', 'Domain', 'Text', 'Meaning', 'Example Translation'].join(',');
    const rows = filteredItems.map((i) =>
      [
        escapeCsvCell(i.type),
        escapeCsvCell(i.source),
        escapeCsvCell(i.target),
        escapeCsvCell(i.tone),
        escapeCsvCell(i.domain || ''),
        escapeCsvCell(i.text),
        escapeCsvCell(i.meaning),
        escapeCsvCell(i.exampleTranslation || ''),
      ].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olho-cultural-library-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col animate-fade-in max-w-6xl mx-auto py-4 px-4 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5">
        <div>
          <h1 className="font-brand text-2xl md:text-3xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">
            Cultural &amp; Operational Library
          </h1>
          <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0] mt-1 max-w-2xl">
            Curated African proverbs, diplomatic idioms, legal templates, and your team’s approved phrases — ready to inspect or open directly in Localization Studio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredItems.length === 0}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV ({filteredItems.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setIsAddOpen((v) => !v)}
            className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Workspace Phrase</span>
          </button>
        </div>
      </div>

      {/* Add Custom Phrase Drawer */}
      {isAddOpen && (
        <form
          onSubmit={handleCreateCustom}
          className="rounded-xl p-5 space-y-4 animate-fade-in"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-brand text-sm font-bold">Add Custom Phrase or Approved Template</h2>
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
              className="text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as LibraryItemType)}
              className="px-3 py-2 rounded-lg text-xs outline-none"
            >
              <option value="Business" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Business</option>
              <option value="Proverb" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Proverb</option>
              <option value="Idiom" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Idiom</option>
              <option value="Legal" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Legal</option>
              <option value="Phrase" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Phrase</option>
            </select>
            <input
              type="text"
              value={newSource}
              onChange={(e) => setNewSource(e.target.value)}
              placeholder="Source language"
              className="px-3 py-2 rounded-lg text-xs outline-none"
            />
            <input
              type="text"
              value={newTarget}
              onChange={(e) => setNewTarget(e.target.value)}
              placeholder="Target language"
              className="px-3 py-2 rounded-lg text-xs outline-none"
            />
            <input
              type="text"
              value={newTone}
              onChange={(e) => setNewTone(e.target.value)}
              placeholder="Tone (e.g. Diplomatic)"
              className="px-3 py-2 rounded-lg text-xs outline-none"
            />
            <input
              type="text"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="Domain (e.g. Fintech)"
              className="px-3 py-2 rounded-lg text-xs outline-none"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <textarea
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              rows={2}
              placeholder="Source phrase, proverb, or approved copy..."
              className="w-full p-3 rounded-lg text-xs outline-none resize-none"
            />
            <textarea
              value={newMeaning}
              onChange={(e) => setNewMeaning(e.target.value)}
              rows={2}
              placeholder="Cultural meaning, stakeholder etiquette, or translation guidance..."
              className="w-full p-3 rounded-lg text-xs outline-none resize-none"
            />
          </div>
          {addError && <p className="text-xs text-red-500">{addError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
              className="px-3.5 py-2 text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSavingCustom}
              className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-50"
            >
              {isSavingCustom ? 'Saving...' : 'Save to Library'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl w-fit">
          {CATEGORY_TABS.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeCategory === cat
                  ? 'text-[#896A39] dark:text-[#DDBB82]'
                  : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
              }`}
            >
              {cat === 'Saved' ? `Saved (${bookmarks.length})` : cat}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#5C5447] dark:text-[#B5AEA0]" />
            <input
              type="text"
              placeholder="Search phrase, domain, meaning..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl text-xs outline-none"
            />
          </div>

          <select
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value)}
            className="px-3 py-2 rounded-xl text-xs outline-none"
          >
            {availableLanguages.map((lang) => (
              <option key={lang} value={lang} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                {lang === 'All' ? 'All Languages' : lang}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'default' | 'alpha' | 'lang')}
            className="px-3 py-2 rounded-xl text-xs outline-none"
          >
            <option value="default" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Curated Order</option>
            <option value="alpha" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">A → Z</option>
            <option value="lang" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">By Language</option>
          </select>
        </div>
      </div>

      {/* Library Grid */}
      {workspaceLoading && combinedItems.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-48 rounded-xl animate-pulse"
            />
          ))}
        </div>
      ) : filteredItems.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => {
            const key = String(item.id);
            const isBookmarked = bookmarks.includes(key);
            return (
              <div
                key={key}
                className="p-5 rounded-xl flex flex-col justify-between transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mb-2.5">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="font-semibold text-[#896A39] dark:text-[#DDBB82]">{item.type}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.domain || item.tone}</span>
                      {item.isCustom && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Custom</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleBookmark(item)}
                        className={`p-1 rounded-md transition-colors ${
                          isBookmarked
                            ? 'text-[#896A39] dark:text-[#DDBB82]'
                            : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                        }`}
                        title={isBookmarked ? 'Remove bookmark' : 'Save to bookmarks'}
                      >
                        <Bookmark className="w-3.5 h-3.5" fill={isBookmarked ? 'currentColor' : 'none'} />
                      </button>
                      {item.isCustom && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustom(key)}
                          className="p-1 text-[#5C5447] dark:text-[#B5AEA0] hover:text-red-500 transition-colors"
                          title="Delete custom phrase"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedDetail(item)}
                    className="text-left w-full group"
                  >
                    <blockquote className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8] leading-snug group-hover:text-[#896A39] dark:group-hover:text-[#DDBB82] transition-colors">
                      &ldquo;{item.text}&rdquo;
                    </blockquote>
                  </button>

                  {item.exampleTranslation && (
                    <p className="text-xs italic text-[#171B1C]/75 dark:text-[#F2EFE8]/75 mt-1.5">
                      {item.exampleTranslation}
                    </p>
                  )}

                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-2.5 leading-relaxed line-clamp-3">
                    {item.meaning}
                  </p>
                </div>

                <div className="mt-4 pt-3 flex items-center justify-between gap-2">
                  <div className="text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] truncate">
                    {item.source} → {item.target}
                    {item.region ? ` · ${item.region}` : ''}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePlayAudio(item)}
                      className="p-1.5 text-[#5C5447] dark:text-[#B5AEA0] rounded-lg hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors"
                      title="Listen pronunciation"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(item)}
                      className="p-1.5 text-[#5C5447] dark:text-[#B5AEA0] rounded-lg hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors"
                      title="Copy phrase"
                    >
                      {copiedId === key ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectExample(item)}
                      className="flex items-center gap-1 px-2.5 py-1.5 text-[#896A39] dark:text-[#DDBB82] font-semibold rounded-lg text-xs hover:bg-[#896A39] dark:hover:bg-[#C9A66B] hover:text-[#F2EFE8] dark:hover:text-[#171B1C] transition-colors whitespace-nowrap"
                      title="Load into Localization Studio"
                    >
                      <span>Open Studio</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="text-center py-14 rounded-xl space-y-3">
          <BookOpen className="w-7 h-7 mx-auto text-[#5C5447] dark:text-[#B5AEA0] opacity-60" />
          <div>
            <p className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">No matching library entries</p>
            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-1">
              {activeCategory === 'Saved'
                ? 'Bookmark any proverb or operational template to build your quick-access vault.'
                : 'Try adjusting your search query or add a custom phrase for your team.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSearchTerm('');
              setActiveCategory('All');
              setLanguageFilter('All');
            }}
            className="px-4 py-2 rounded-lg text-xs font-semibold"
          >
            Reset Filters
          </button>
        </div>
      )}

      {/* Detail Inspection Modal */}
      {selectedDetail && (
        <div
          className="fixed inset-0 z-50 bg-[#171B1C]/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedDetail(null)}
        >
          <div
            className="w-full max-w-xl bg-[#F2EFE8] dark:bg-[#1B1F20] rounded-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-4">
              <div>
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  <span className="font-semibold text-[#896A39] dark:text-[#DDBB82]">{selectedDetail.type}</span>
                  {' · '}
                  {selectedDetail.source} → {selectedDetail.target}
                  {selectedDetail.region ? ` · ${selectedDetail.region}` : ''}
                </p>
                <h2 className="font-brand text-xl font-bold text-[#171B1C] dark:text-[#F2EFE8] mt-1.5">
                  &ldquo;{selectedDetail.text}&rdquo;
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="p-1.5 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedDetail.exampleTranslation && (
              <div>
                <p className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Contextual Rendering</p>
                <p className="text-sm font-medium mt-1">{selectedDetail.exampleTranslation}</p>
              </div>
            )}

            <div>
              <p className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Cultural &amp; Operational Usage</p>
              <p className="text-xs text-[#171B1C]/85 dark:text-[#F2EFE8]/85 leading-relaxed mt-1">
                {selectedDetail.meaning}
              </p>
            </div>

            {selectedDetail.etymology && (
              <div>
                <p className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Linguistic Heritage</p>
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed mt-1">
                  {selectedDetail.etymology}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePlayAudio(selectedDetail)}
                  className="px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Listen</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(selectedDetail)}
                  className="px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedId === String(selectedDetail.id) ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const target = selectedDetail;
                  setSelectedDetail(null);
                  onSelectExample(target);
                }}
                className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] flex items-center gap-1.5"
              >
                <span>Open in Localization Studio</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Library;
