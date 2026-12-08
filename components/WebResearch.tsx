import React, { useState, useEffect } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { Download, History, ArrowRight } from 'lucide-react';
import { GlobeIcon, SearchIcon } from './Icons';

interface GroundedSource {
  uri: string;
  title: string;
}

interface ResearchResponse {
  report: string;
  sources: GroundedSource[];
  searchQueries: string[];
}

interface SavedBrief {
  id: string;
  query: string;
  region: string;
  playbook: string;
  timestamp: string;
  result: ResearchResponse;
}

const PLAYBOOKS = [
  { id: 'market_entry', label: 'Market Entry & Payments' },
  { id: 'regulatory', label: 'Regulatory & AfCFTA' },
  { id: 'competitor_audit', label: 'Competitor Localization Audit' },
  { id: 'telecom_reach', label: 'Telecom & Dialect Reach' },
  { id: 'general', label: 'General Brief' },
];

const SAMPLE_PROMPTS = [
  {
    label: 'East Africa Mobile Payments',
    region: 'East Africa',
    playbook: 'market_entry',
    query: 'Compare enterprise mobile money interoperability and B2B payment licensing timelines across Kenya, Tanzania, and Uganda in 2025-2026.',
  },
  {
    label: 'AfCFTA Cross-Border Trade',
    region: 'Pan-African',
    playbook: 'regulatory',
    query: 'Analyze current AfCFTA Guided Trade Initiative adoption corridors, customs digitization, and multilingual trade documentation requirements.',
  },
  {
    label: 'West Africa AI & Telecom Reach',
    region: 'West Africa',
    playbook: 'telecom_reach',
    query: 'Survey multilingual WhatsApp, USSD, and customer voice AI adoption trends in Nigeria and Ghana banking and telecom sectors.',
  },
];

const WebResearch: React.FC = () => {
  const [query, setQuery] = useState(SAMPLE_PROMPTS[0].query);
  const [region, setRegion] = useState('East Africa');
  const [playbook, setPlaybook] = useState('market_entry');
  const [urlsText, setUrlsText] = useState('');
  const [followUpQuery, setFollowUpQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResearchResponse | null>(null);
  const [history, setHistory] = useState<SavedBrief[]>(() => {
    try {
      const saved = localStorage.getItem('olho_research_history');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('olho_research_history', JSON.stringify(history.slice(0, 8)));
    } catch {
      // ignore
    }
  }, [history]);

  const executeResearch = async (activeQuery: string, followUpContext = '') => {
    if (!activeQuery.trim()) {
      setError('Enter a research question to investigate.');
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const urls = urlsText
        .split(/[\n,]/)
        .map((u) => u.trim())
        .filter((u) => /^https?:\/\//i.test(u));

      const res = await fetch('/api/research/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: activeQuery.trim(),
          urls,
          region,
          playbook,
          followUpContext,
        }),
      });
      const data: ResearchResponse & { error?: string } = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Research request failed (${res.status}).`);
      }
      setResult(data);
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          query: activeQuery.trim(),
          region,
          playbook,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          result: data,
        },
        ...prev.slice(0, 7),
      ]);
    } catch (err: any) {
      setError(err?.message || 'Unable to complete web research.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRunResearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    executeResearch(query);
  };

  const handleFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpQuery.trim() || !result) return;
    const drill = followUpQuery.trim();
    setQuery(drill);
    setFollowUpQuery('');
    executeResearch(drill, result.report);
  };

  const handleExportBrief = () => {
    if (!result) return;
    const md = [
      `# Olho AI Grounded Research Brief`,
      `Region: ${region} | Operational Playbook: ${PLAYBOOKS.find((p) => p.id === playbook)?.label || playbook}`,
      `Query: ${query}`,
      ``,
      result.report,
      ``,
      `## Verified Sources`,
      ...(result.sources || []).map((s) => `- [${s.title}](${s.uri})`),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olho-research-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderedHtml = result?.report
    ? DOMPurify.sanitize(marked.parse(result.report, { async: false }) as string)
    : '';

  return (
    <div className="flex flex-col h-full animate-fade-in p-4 sm:p-6 max-w-6xl mx-auto w-full overflow-y-auto custom-scrollbar space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/10">
        <div>
          <h1 className="font-brand text-2xl font-bold text-[#0B1424] dark:text-[#F5F7FA] tracking-tight">
            Operational Web Research
          </h1>
          <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-1">
            Live Google Search and URL context intelligence synthesis with verified citations, risk matrices, and follow-up drilldowns
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] flex-wrap">
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                setQuery(sample.query);
                setRegion(sample.region);
                setPlaybook(sample.playbook);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] whitespace-nowrap transition-colors"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      <form
        onSubmit={handleRunResearch}
        className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-8">
            <label className="block text-xs font-medium text-[#475569] dark:text-[#A7B0C0] mb-1.5">Research Question</label>
            <textarea
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              rows={3}
              placeholder="Ask a market entry, licensing, linguistic demographics, or regulatory compliance question..."
              className="w-full p-3 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-sm text-[#0B1424] dark:text-[#F5F7FA] outline-none focus:ring-1 focus:ring-[#2563EB]"
            />
          </div>
          <div className="md:col-span-4 flex flex-col justify-between gap-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#A7B0C0] mb-1.5">Regional Scope</label>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
                >
                  {['Pan-African', 'West Africa', 'East Africa', 'Southern Africa', 'North Africa', 'Central Africa', 'Global'].map((r) => (
                    <option key={r} value={r} className="bg-white dark:bg-[#0B1424]">
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#A7B0C0] mb-1.5">Ops Playbook</label>
                <select
                  value={playbook}
                  onChange={(e) => setPlaybook(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
                >
                  {PLAYBOOKS.map((p) => (
                    <option key={p.id} value={p.id} className="bg-white dark:bg-[#0B1424]">
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={isLoading || !query.trim()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] dark:bg-[#397BFF] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50 flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <SearchIcon className="w-4 h-4" />
              {isLoading ? 'Researching...' : 'Run Grounded Brief'}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#475569] dark:text-[#A7B0C0] mb-1.5">
            Reference URLs (Optional, comma or line separated)
          </label>
          <input
            type="text"
            value={urlsText}
            onChange={(e) => setUrlsText(e.target.value)}
            placeholder="https://au.int/... or central bank / industry report URL"
            className="w-full px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none focus:ring-1 focus:ring-[#2563EB]"
          />
        </div>

        {error && <p className="text-xs text-red-600 dark:text-red-400 bg-red-500/10 p-3 rounded-xl">{error}</p>}
      </form>

      {isLoading && (
        <div className="p-12 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/40 flex flex-col items-center justify-center gap-3">
          <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
          <span className="text-xs text-[#475569] dark:text-[#A7B0C0]">Querying live web sources and structuring operational action plan...</span>
        </div>
      )}

      {!isLoading && result && (
        <div className="space-y-5">
          {/* Follow-Up Drilldown */}
          <form onSubmit={handleFollowUp} className="flex items-center gap-2">
            <input
              type="text"
              value={followUpQuery}
              onChange={(e) => setFollowUpQuery(e.target.value)}
              placeholder="Ask a follow-up drilldown question carrying forward this brief's findings..."
              className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none focus:ring-1 focus:ring-[#2563EB]"
            />
            <button
              type="submit"
              disabled={!followUpQuery.trim() || isLoading}
              className="px-4 py-2.5 rounded-xl bg-[#2563EB] dark:bg-[#397BFF] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>Drill Down</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 p-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-4">
              <div className="flex items-center justify-between text-xs text-[#475569] dark:text-[#A7B0C0] pb-3 border-b border-slate-200 dark:border-white/10">
                <span className="font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                  Research Synthesis · {region}
                </span>
                <button
                  type="button"
                  onClick={handleExportBrief}
                  className="px-3 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] hover:border-[#2563EB] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" /> Export Brief (.md)
                </button>
              </div>
              <div
                className="prose max-w-none text-sm text-[#0B1424] dark:text-[#F5F7FA] leading-relaxed"
                dangerouslySetInnerHTML={{ __html: renderedHtml }}
              />
            </div>

            <div className="lg:col-span-4 space-y-5">
              <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                  <GlobeIcon className="w-4 h-4 text-[#2563EB] dark:text-[#4DE4E8]" />
                  <span>Verified Sources ({result.sources.length})</span>
                </div>
                {result.sources.length > 0 ? (
                  <ul className="space-y-2.5">
                    {result.sources.map((src, idx) => (
                      <li key={idx} className="text-xs">
                        <a
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#2563EB] dark:text-[#4DE4E8] hover:underline font-medium block truncate"
                        >
                          {src.title}
                        </a>
                        <span className="text-[11px] text-[#475569] dark:text-[#A7B0C0] block truncate">{src.uri}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#475569] dark:text-[#A7B0C0]">No external source links returned for this query.</p>
                )}
              </div>

              {result.searchQueries?.length > 0 && (
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-2.5">
                  <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Search Queries Executed</h3>
                  <ul className="space-y-1.5 text-xs text-[#475569] dark:text-[#A7B0C0]">
                    {result.searchQueries.map((sq, i) => (
                      <li key={i} className="truncate">
                        · {sq}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Saved Session Research History */}
      {history.length > 0 && (
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#0B1424] dark:text-[#F5F7FA] flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#4DE4E8]" />
              Recent Briefs ({history.length})
            </span>
            <button
              type="button"
              onClick={() => setHistory([])}
              className="text-[#475569] dark:text-[#A7B0C0] hover:text-red-500"
            >
              Clear History
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setQuery(item.query);
                  setRegion(item.region);
                  setPlaybook(item.playbook);
                  setResult(item.result);
                }}
                className="text-left p-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-[#2563EB] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between text-[11px] text-[#475569] dark:text-[#A7B0C0]">
                  <span>{item.region}</span>
                  <span className="font-mono-tabular">{item.timestamp}</span>
                </div>
                <p className="text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] truncate">{item.query}</p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default WebResearch;
