import React, { useState, useRef, useMemo } from 'react';
import { Download, Filter, Trash2, FileUp } from 'lucide-react';
import { SearchIcon, AttachmentIcon, MicrophoneIcon } from './Icons';

interface CorpusItem {
  id: string;
  title: string;
  category: string;
  region: string;
  type: 'text' | 'image' | 'audio';
  text?: string;
  mimeType?: string;
  base64Data?: string;
}

interface SearchResultItem extends CorpusItem {
  similarity: number;
  dimensions: number;
}

const DEFAULT_CORPUS: CorpusItem[] = [
  {
    id: 'c-1',
    title: 'Ubuntu & Consensus Governance',
    category: 'Business Etiquette',
    region: 'Southern Africa',
    type: 'text',
    text: 'Enterprise partnerships in South Africa and Zimbabwe value collective consensus, relational trust before signing, and respectful opening acknowledgements.',
  },
  {
    id: 'c-2',
    title: 'Swahili Commercial Hospitality (Karibu)',
    category: 'Market Communication',
    region: 'East Africa',
    type: 'text',
    text: 'In Kenya and Tanzania, warm interpersonal greetings (Habari, Karibu sana) establish goodwill before moving into contractual pricing or mobile money integration.',
  },
  {
    id: 'c-3',
    title: 'Yoruba Respect Honorifics (Ẹ kú)',
    category: 'Linguistic Protocol',
    region: 'West Africa',
    type: 'text',
    text: 'Yoruba executive correspondence uses plural honorifics and age-appropriate greetings to convey institutional authority and humility across Lagos corporate networks.',
  },
  {
    id: 'c-4',
    title: 'Francophone West Africa Legal Localization',
    category: 'Compliance & Trade',
    region: 'West & Central Africa',
    type: 'text',
    text: 'OHADA commercial contracts in Senegal, Côte d’Ivoire, and Cameroon require formal French legal register paired with clear CFA franc settlement disclosures.',
  },
  {
    id: 'c-5',
    title: 'Amharic Calendar & Holiday Scheduling',
    category: 'Operations',
    region: 'Horn of Africa',
    type: 'text',
    text: 'Operations in Addis Ababa account for the 13-month Ethiopian calendar and local time conventions when scheduling cross-border executive briefings.',
  },
  {
    id: 'c-6',
    title: 'Maghreb Bilingual Commerce',
    category: 'Market Communication',
    region: 'North Africa',
    type: 'text',
    text: 'Enterprise launches across Casablanca, Tunis, and Algiers blend Modern Standard Arabic compliance documents with French commercial pitch decks.',
  },
];

function escapeCsv(val: string) {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const SmartSearchMatch: React.FC = () => {
  const [corpus, setCorpus] = useState<CorpusItem[]>(DEFAULT_CORPUS);
  const [queryType, setQueryType] = useState<'text' | 'image' | 'audio'>('text');
  const [queryText, setQueryText] = useState('');
  const [queryMedia, setQueryMedia] = useState<{ name: string; mimeType: string; base64Data: string } | null>(null);

  const [regionFilter, setRegionFilter] = useState('All Regions');
  const [minSimilarity, setMinSimilarity] = useState(0);

  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Operations');
  const [newRegion, setNewRegion] = useState('Pan-African');
  const [newText, setNewText] = useState('');
  const [newMedia, setNewMedia] = useState<{ name: string; type: 'image' | 'audio'; mimeType: string; base64Data: string } | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [dimensions, setDimensions] = useState<number | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const queryFileRef = useRef<HTMLInputElement>(null);
  const addMediaRef = useRef<HTMLInputElement>(null);
  const bulkFileRef = useRef<HTMLInputElement>(null);

  const readBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onloadend = () => {
        const s = String(r.result || '');
        resolve(s.includes(',') ? s.split(',')[1] : s);
      };
      r.onerror = () => reject(new Error('Failed to read file.'));
      r.readAsDataURL(file);
    });

  const handleQueryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const base64Data = await readBase64(file);
    setQueryMedia({ name: file.name, mimeType: file.type, base64Data });
  };

  const handleBulkImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      let imported: CorpusItem[] = [];
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          imported = parsed.slice(0, 20).map((entry: any, idx: number) => ({
            id: `imp-${Date.now()}-${idx}`,
            title: String(entry.title || `Entry ${idx + 1}`),
            category: String(entry.category || 'Imported Policy'),
            region: String(entry.region || 'Pan-African'),
            type: 'text',
            text: String(entry.text || entry.content || JSON.stringify(entry)),
          }));
        }
      } else {
        const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 20);
        imported = lines.map((line, idx) => ({
          id: `imp-${Date.now()}-${idx}`,
          title: line.slice(0, 48) + (line.length > 48 ? '...' : ''),
          category: 'Imported Record',
          region: 'Pan-African',
          type: 'text',
          text: line,
        }));
      }
      if (imported.length > 0) {
        setCorpus((prev) => [...imported, ...prev]);
        setResults([]);
      }
    } catch {
      setError('Could not parse bulk knowledge index file.');
    }
    e.target.value = '';
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || (!newText.trim() && !newMedia)) return;
    const item: CorpusItem = {
      id: `custom-${Date.now()}`,
      title: newTitle.trim(),
      category: newMedia ? `Custom ${newMedia.type}` : newCategory.trim() || 'Operations',
      region: newRegion.trim() || 'Pan-African',
      type: newMedia ? newMedia.type : 'text',
      text: newText.trim() || undefined,
      mimeType: newMedia?.mimeType,
      base64Data: newMedia?.base64Data,
    };
    setCorpus((prev) => [item, ...prev]);
    setNewTitle('');
    setNewText('');
    setNewMedia(null);
    setShowAddForm(false);
    setResults([]);
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    if (queryType === 'text' && !queryText.trim()) {
      setError('Enter a semantic search query.');
      return;
    }
    if (queryType !== 'text' && !queryMedia) {
      setError(`Upload a ${queryType} file to search by similarity.`);
      return;
    }

    const activeCorpus =
      regionFilter === 'All Regions' ? corpus : corpus.filter((item) => item.region === regionFilter);
    if (activeCorpus.length === 0) {
      setError('No indexed items match the selected region filter.');
      return;
    }

    setIsSearching(true);
    try {
      const res = await fetch('/api/search/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query:
            queryType === 'text'
              ? { type: 'text', text: queryText.trim() }
              : {
                  type: queryType,
                  text: queryText.trim() || undefined,
                  mimeType: queryMedia?.mimeType,
                  base64Data: queryMedia?.base64Data,
                },
          corpus: activeCorpus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Search failed (${res.status}).`);
      setResults(data.results || []);
      setDimensions(data.dimensions || null);
    } catch (err: any) {
      setError(err?.message || 'Embedding similarity search failed.');
    } finally {
      setIsSearching(false);
    }
  };

  const availableRegions = useMemo(() => {
    const set = new Set(corpus.map((c) => c.region));
    return ['All Regions', ...Array.from(set)];
  }, [corpus]);

  const displayedItems = useMemo(() => {
    if (results.length > 0) {
      return results.filter((r) => r.similarity * 100 >= minSimilarity);
    }
    const base = regionFilter === 'All Regions' ? corpus : corpus.filter((c) => c.region === regionFilter);
    return base.map((c) => ({ ...c, similarity: null as number | null }));
  }, [results, corpus, regionFilter, minSimilarity]);

  const handleExportCsv = () => {
    if (results.length === 0) return;
    const header = ['Rank', 'Title', 'Region', 'Category', 'Similarity %', 'Content'];
    const rows = displayedItems.map((item, idx) => [
      String(idx + 1),
      escapeCsv(item.title),
      escapeCsv(item.region),
      escapeCsv(item.category),
      item.similarity !== null ? (item.similarity * 100).toFixed(1) : '-',
      escapeCsv(item.text || ''),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olho-semantic-match-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full animate-fade-in p-4 sm:p-6 max-w-6xl mx-auto w-full overflow-y-auto custom-scrollbar space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/10">
        <div>
          <h1 className="font-brand text-2xl font-bold text-[#0B1424] dark:text-[#F5F7FA] tracking-tight">
            Smart Search &amp; Match
          </h1>
          <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-1">
            Cross-modal semantic search across regional playbooks, policies, images, and audio using vector similarity
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => bulkFileRef.current?.click()}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] hover:border-[#2563EB] flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5" /> Bulk Import (.txt/.json)
          </button>
          <input ref={bulkFileRef} type="file" accept=".txt,.csv,.json" className="hidden" onChange={handleBulkImport} />

          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] hover:border-[#2563EB] whitespace-nowrap"
          >
            {showAddForm ? 'Close Index Form' : 'Add Entry to Index'}
          </button>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddItem}
          className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Title (e.g., Lagos FinTech Regulatory Brief)"
              className="px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
            />
            <input
              type="text"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="Category (e.g., Compliance & Trade)"
              className="px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
            />
            <input
              type="text"
              value={newRegion}
              onChange={(e) => setNewRegion(e.target.value)}
              placeholder="Region (e.g., West Africa)"
              className="px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
            />
          </div>
          <textarea
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            rows={2}
            placeholder="Text description or operational rule to embed..."
            className="w-full p-3 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => addMediaRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-slate-900/[0.05] dark:bg-white/[0.06] text-xs text-[#475569] dark:text-[#A7B0C0] flex items-center gap-1.5 whitespace-nowrap"
              >
                <AttachmentIcon className="w-3.5 h-3.5" />
                {newMedia ? newMedia.name : 'Attach Image or Audio (Optional)'}
              </button>
              <input
                ref={addMediaRef}
                type="file"
                accept="image/*,audio/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const base64Data = await readBase64(file);
                  setNewMedia({
                    name: file.name,
                    type: file.type.startsWith('audio/') ? 'audio' : 'image',
                    mimeType: file.type,
                    base64Data,
                  });
                }}
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#2563EB] dark:bg-[#397BFF] text-white text-xs font-semibold hover:bg-[#1D4ED8] whitespace-nowrap"
            >
              Add to Index ({corpus.length})
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Bar */}
      <form
        onSubmit={handleSearch}
        className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04]">
            {(
              [
                { id: 'text', label: 'Text Query' },
                { id: 'image', label: 'Image Query' },
                { id: 'audio', label: 'Audio Query' },
              ] as const
            ).map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => {
                  setQueryType(q.id);
                  setQueryMedia(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  queryType === q.id
                    ? 'bg-[#2563EB] dark:bg-[#397BFF] text-white'
                    : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569] dark:text-[#A7B0C0]">
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5" />
              <select
                value={regionFilter}
                onChange={(e) => {
                  setRegionFilter(e.target.value);
                  setResults([]);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900/[0.04] dark:bg-white/[0.05] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
              >
                {availableRegions.map((reg) => (
                  <option key={reg} value={reg} className="bg-white dark:bg-[#0B1424]">
                    {reg}
                  </option>
                ))}
              </select>
            </div>

            {results.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="whitespace-nowrap">Min Match:</span>
                <input
                  type="range"
                  min={0}
                  max={85}
                  step={5}
                  value={minSimilarity}
                  onChange={(e) => setMinSimilarity(Number(e.target.value))}
                  className="w-20 accent-[#2563EB]"
                />
                <span className="font-mono-tabular text-[#0B1424] dark:text-[#F5F7FA]">{minSimilarity}%</span>
              </div>
            )}

            <span className="font-mono-tabular">
              Indexed: {corpus.length}
              {dimensions ? ` · ${dimensions}d` : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          {queryType !== 'text' && (
            <button
              type="button"
              onClick={() => queryFileRef.current?.click()}
              className="px-4 py-2.5 rounded-xl bg-slate-900/[0.05] dark:bg-white/[0.06] text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] flex items-center gap-2 whitespace-nowrap"
            >
              {queryType === 'audio' ? <MicrophoneIcon className="w-4 h-4" /> : <AttachmentIcon className="w-4 h-4" />}
              {queryMedia ? queryMedia.name : `Choose ${queryType} file`}
            </button>
          )}
          <input
            ref={queryFileRef}
            type="file"
            accept={queryType === 'audio' ? 'audio/*' : 'image/*'}
            className="hidden"
            onChange={handleQueryFile}
          />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={
              queryType === 'text'
                ? 'Search by operational intent (e.g., "OHADA legal compliance and West African settlement")'
                : 'Optional caption or context to combine with your media query...'
            }
            className="flex-1 px-4 py-2.5 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-sm text-[#0B1424] dark:text-[#F5F7FA] outline-none focus:ring-1 focus:ring-[#2563EB]"
          />
          <button
            type="submit"
            disabled={isSearching}
            className="px-5 py-2.5 rounded-xl bg-[#2563EB] dark:bg-[#397BFF] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50 flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <SearchIcon className="w-4 h-4" />
            {isSearching ? 'Ranking...' : 'Rank Matches'}
          </button>
          {results.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] hover:border-[#2563EB] flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          )}
        </div>
        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      </form>

      {/* Ranked Results */}
      <div className="space-y-3">
        {displayedItems.map((item, idx) => (
          <div
            key={item.id}
            className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#A7B0C0]">
                <span className="font-mono-tabular">#{idx + 1}</span>
                <span aria-hidden="true">·</span>
                <span>{item.region}</span>
                <span aria-hidden="true">·</span>
                <span>{item.category}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{item.type}</span>
              </div>
              <h3 className="text-sm font-semibold text-[#0B1424] dark:text-[#F5F7FA]">{item.title}</h3>
              {item.text && <p className="text-xs text-[#475569] dark:text-[#A7B0C0] leading-relaxed">{item.text}</p>}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {item.similarity !== null && (
                <div className="sm:text-right space-y-1 min-w-[120px]">
                  <div className="text-sm font-bold font-mono-tabular text-[#2563EB] dark:text-[#4DE4E8]">
                    {(item.similarity * 100).toFixed(1)}% match
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] dark:bg-[#397BFF]"
                      style={{ width: `${Math.max(4, Math.min(100, Math.round(item.similarity * 100)))}%` }}
                    />
                  </div>
                </div>
              )}

              {!DEFAULT_CORPUS.some((d) => d.id === item.id) && (
                <button
                  type="button"
                  onClick={() => {
                    setCorpus((prev) => prev.filter((c) => c.id !== item.id));
                    setResults((prev) => prev.filter((r) => r.id !== item.id));
                  }}
                  className="p-1.5 text-[#475569] dark:text-[#A7B0C0] hover:text-red-500 transition-colors"
                  title="Remove custom entry"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default SmartSearchMatch;
