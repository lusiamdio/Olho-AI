import React, { useState, useEffect, useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { jsPDF } from 'jspdf';
import {
  Play,
  Download,
  FileText,
  FileCode2,
  Trash2,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  CircleDot,
  Clock,
  ShieldCheck,
  Scale,
  BarChart3,
  BookOpen,
} from 'lucide-react';
import type { ResearchPipelineRun, ResearchAgentFinding } from '../types';
import {
  fetchResearchPipelineRuns,
  deleteResearchPipelineRunRecord,
  streamResearchPipeline,
  safeHttpUrl,
} from '../services/tokenClient';

const REGIONS = [
  'Pan-African',
  'West Africa (ECOWAS)',
  'East Africa (EAC)',
  'Southern Africa (SADC)',
  'North Africa',
  'Central Africa (CEMAC)',
];

const DISCIPLINARY_LENSES = [
  'Economics, Policy & Digital Infrastructure',
  'Law, Trade Compliance & Governance',
  'Telecommunications, AI & Sociolinguistics',
  'Financial Regulation & Central Banking',
  'Public Health & Institutional Systems',
];

const PRESET_QUESTIONS = [
  {
    label: 'AfCFTA Cross-Border Settlement',
    region: 'Pan-African',
    lens: 'Financial Regulation & Central Banking',
    question:
      'What empirical bottlenecks, central bank regulatory divergences, and multilingual compliance barriers slow PAPSS and cross-border B2B mobile money settlement under AfCFTA between 2023 and 2026?',
  },
  {
    label: 'African Sovereign AI & Language Data',
    region: 'Pan-African',
    lens: 'Telecommunications, AI & Sociolinguistics',
    question:
      'How do national data residency mandates, low-resource African language corpus scarcity, and regional compute deficits affect sovereign enterprise AI adoption across Nigeria, Kenya, South Africa, and Morocco?',
  },
  {
    label: 'EAC Digital Customs Harmonization',
    region: 'East Africa (EAC)',
    lens: 'Law, Trade Compliance & Governance',
    question:
      'To what extent have Single Customs Territory electronic portals and harmonized certificates of origin reduced non-tariff barriers along the Northern and Central EAC trade corridors?',
  },
];

const ResearchPipeline: React.FC = () => {
  const [question, setQuestion] = useState(PRESET_QUESTIONS[0].question);
  const [region, setRegion] = useState(PRESET_QUESTIONS[0].region);
  const [disciplinaryLens, setDisciplinaryLens] = useState(PRESET_QUESTIONS[0].lens);
  const [seedUrlsText, setSeedUrlsText] = useState('');

  const [runs, setRuns] = useState<ResearchPipelineRun[]>([]);
  const [activeRun, setActiveRun] = useState<ResearchPipelineRun | null>(null);
  const [selectedStage, setSelectedStage] = useState<number>(1);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);

  useEffect(() => {
    let mounted = true;
    fetchResearchPipelineRuns()
      .then((list) => {
        if (!mounted) return;
        setRuns(list);
        if (list.length > 0 && !activeRun) {
          setActiveRun(list[0]);
          setSelectedStage(list[0].status === 'completed' ? 7 : list[0].currentStage || 1);
        }
      })
      .catch(() => {
        // ignore initial fetch failure if unauthenticated
      })
      .finally(() => {
        if (mounted) setLoadingHistory(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const estimatedTokenCost = useMemo(() => {
    const urls = seedUrlsText
      .split(/[\n,]/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u));
    return Math.max(12, 12 + Math.min(8, urls.length) * 2);
  }, [seedUrlsText]);

  const upsertRunInHistory = (updated: ResearchPipelineRun) => {
    setRuns((prev) => {
      const idx = prev.findIndex((r) => r.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  };

  const handleLaunchPipeline = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 10) {
      setError('Enter a complex research question (at least 10 characters) to begin.');
      return;
    }

    const seedUrls = seedUrlsText
      .split(/[\n,]/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u))
      .slice(0, 8);

    setIsRunning(true);
    setError(null);
    setSelectedStage(1);

    try {
      await streamResearchPipeline(
        { question: trimmed, region, disciplinaryLens, seedUrls },
        {
          onRunUpdate: (run) => {
            setActiveRun(run);
            upsertRunInHistory(run);
            setSelectedStage(run.currentStage || 1);
          },
          onComplete: (run) => {
            setActiveRun(run);
            upsertRunInHistory(run);
            setSelectedStage(7);
          },
          onError: (msg, partialRun) => {
            setError(msg);
            if (partialRun) {
              setActiveRun(partialRun);
              upsertRunInHistory(partialRun);
              setSelectedStage(partialRun.currentStage || 1);
            }
          },
        }
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to execute research pipeline.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleDeleteRun = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await deleteResearchPipelineRunRecord(id);
      setRuns((prev) => prev.filter((r) => r.id !== id));
      if (activeRun?.id === id) {
        setActiveRun(null);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to delete research run.');
    }
  };

  const handleExportMarkdown = () => {
    if (!activeRun?.finalReport) return;
    const blob = new Blob([activeRun.finalReport.fullMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olho-research-report-${activeRun.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    if (!activeRun) return;
    const blob = new Blob([JSON.stringify(activeRun, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olho-research-trace-${activeRun.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    if (!activeRun?.finalReport) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 48;
    const maxWidth = pageWidth - margin * 2;
    let y = 56;

    const ensureSpace = (needed = 24) => {
      if (y + needed > pageHeight - 48) {
        doc.addPage();
        y = 52;
      }
    };

    const writeWrapped = (text: string, fontSize: number, style: 'normal' | 'bold' = 'normal', gap = 6) => {
      doc.setFont('helvetica', style);
      doc.setFontSize(fontSize);
      const lines = doc.splitTextToSize(String(text || ''), maxWidth) as string[];
      for (const line of lines) {
        ensureSpace(fontSize + 6);
        doc.text(line, margin, y);
        y += fontSize * 1.35;
      }
      y += gap;
    };

    const rpt = activeRun.finalReport;
    writeWrapped(rpt.title, 16, 'bold', 4);
    writeWrapped(
      `${rpt.subtitle}  |  Region: ${activeRun.region}  |  Run ID: ${activeRun.id}`,
      9,
      'normal',
      14
    );

    writeWrapped('Executive Summary', 12, 'bold', 4);
    writeWrapped(rpt.executiveSummary, 10, 'normal', 10);

    writeWrapped('Methodology & Traceability', 12, 'bold', 4);
    writeWrapped(rpt.methodologySection, 10, 'normal', 10);

    for (const sec of rpt.sections || []) {
      writeWrapped(sec.heading, 12, 'bold', 4);
      const cleanBody = String(sec.bodyMarkdown || '').replace(/[*#`]/g, '');
      writeWrapped(cleanBody, 10, 'normal', 10);
    }

    if (rpt.policyAndStrategicRecommendations?.length) {
      writeWrapped('Strategic & Policy Recommendations', 12, 'bold', 4);
      for (const rec of rpt.policyAndStrategicRecommendations) {
        writeWrapped(
          `[${rec.priority}] (${rec.stakeholder}) ${rec.recommendation}${
            rec.supportingCitations?.length ? ` [${rec.supportingCitations.join(', ')}]` : ''
          }`,
          10,
          'normal',
          6
        );
      }
    }

    if (rpt.bibliography?.length) {
      writeWrapped('Bibliography', 12, 'bold', 4);
      for (const bib of rpt.bibliography) {
        writeWrapped(`[${bib.index}] ${bib.title} — ${bib.publisher}. ${bib.uri}`, 9, 'normal', 4);
      }
    }

    doc.save(`olho-research-report-${activeRun.id}.pdf`);
  };

  const renderAgentIcon = (agentId: ResearchAgentFinding['agentId']) => {
    if (agentId === 'empirical_analyst') return <BarChart3 className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />;
    if (agentId === 'institutional_policy') return <Scale className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />;
    return <ShieldCheck className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />;
  };

  const stageLabelForEmpty = (stageNum: number) => {
    const map: Record<number, string> = {
      1: 'Submit a complex research question above to initialize Stage 1.',
      2: 'Research Planning will decompose your question into objectives, sub-questions, and search queries.',
      3: 'Source Discovery will search academic publications, central bank datasets, and institutional reports.',
      4: 'Evidence Extraction will process, index, and rank claim-level excerpts from discovered sources.',
      5: 'Multi-Agent Investigation dispatches 3 independent verification agents in parallel.',
      6: 'Research Synthesis consolidates findings, citations, contradictions, and methodological limitations.',
      7: 'Final Research Report generates an exportable PDF, Markdown, and traceable JSON dossier.',
    };
    return map[stageNum] || '';
  };

  return (
    <div className="flex flex-col h-full animate-fade-in p-4 sm:p-6 lg:px-8 max-w-6xl mx-auto w-full overflow-y-auto custom-scrollbar space-y-8 bg-transparent">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-brand text-2xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">
            Traceable Research Pipeline
          </h1>
          <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-1 max-w-2xl">
            End-to-end 7-stage evidence workflow: question scoping, research planning, academic source discovery,
            ranked evidence extraction, parallel multi-agent verification, synthesis, and exportable report.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-[#5C5447] dark:text-[#B5AEA0] font-mono-tabular whitespace-nowrap shrink-0">
          <span>Estimated Run Cost:</span>
          <span className="font-semibold text-[#896A39] dark:text-[#DDBB82]">
            {estimatedTokenCost} tokens
          </span>
        </div>
      </div>

      {/* Stage 1: Question Submission Form */}
      <form onSubmit={handleLaunchPipeline} className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <span className="text-[#5C5447] dark:text-[#B5AEA0] font-medium">Sample Inquiries:</span>
          {PRESET_QUESTIONS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setQuestion(preset.question);
                setRegion(preset.region);
                setDisciplinaryLens(preset.lens);
              }}
              className="text-xs font-medium text-[#896A39] dark:text-[#DDBB82] hover:underline whitespace-nowrap shrink-0"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            rows={3}
            placeholder="Pose a complex, multi-faceted research question requiring cross-source verification..."
            className="w-full p-3 rounded-lg bg-transparent text-sm text-[#171B1C] dark:text-[#F2EFE8] placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50 focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none resize-y"
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">Regional Scope</label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-transparent text-xs text-[#171B1C] dark:text-[#F2EFE8] focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none"
              >
                {REGIONS.map((r) => (
                  <option key={r} value={r} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">Disciplinary Lens</label>
              <select
                value={disciplinaryLens}
                onChange={(e) => setDisciplinaryLens(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-transparent text-xs text-[#171B1C] dark:text-[#F2EFE8] focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none"
              >
                {DISCIPLINARY_LENSES.map((lens) => (
                  <option key={lens} value={lens} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                    {lens}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">
                Optional Institutional Seed URLs (comma-separated)
              </label>
              <input
                type="text"
                value={seedUrlsText}
                onChange={(e) => setSeedUrlsText(e.target.value)}
                placeholder="https://au.int/..., https://worldbank.org/..."
                className="h-9 px-2.5 rounded-lg bg-transparent text-xs text-[#171B1C] dark:text-[#F2EFE8] placeholder:text-[#5C5447]/50 dark:placeholder:text-[#B5AEA0]/40 focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 pt-1">
            {error ? (
              <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </p>
            ) : (
              <span className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">
                Every stage saves traceable intermediate evidence and citations before proceeding.
              </span>
            )}

            <button
              type="submit"
              disabled={isRunning}
              className="h-9 px-4 rounded-lg bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isRunning ? 'Executing Pipeline...' : 'Run 7-Stage Pipeline'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Past Saved Runs Strip */}
      {!loadingHistory && runs.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">
            Traceable Research History ({runs.length})
          </div>
          <div className="flex items-center gap-4 overflow-x-auto pb-1 custom-scrollbar">
            {runs.slice(0, 8).map((r) => {
              const isSelected = activeRun?.id === r.id;
              return (
                <div
                  key={r.id}
                  onClick={() => {
                    setActiveRun(r);
                    setError(r.errorMessage);
                    setSelectedStage(r.status === 'completed' ? 7 : r.currentStage || 1);
                  }}
                  className={`flex items-center gap-2.5 py-1.5 px-2.5 rounded-lg cursor-pointer transition-colors shrink-0 max-w-[280px] ${
                    isSelected
                      ? 'text-[#896A39] dark:text-[#DDBB82] font-semibold'
                      : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      r.status === 'completed'
                        ? 'bg-emerald-500'
                        : r.status === 'failed'
                        ? 'bg-rose-500'
                        : 'bg-amber-500 animate-pulse'
                    }`}
                  />
                  <span className="text-xs truncate">{r.question}</span>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteRun(r.id, e)}
                    className="opacity-60 hover:opacity-100 hover:text-rose-500 shrink-0"
                    title="Delete saved run"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 7-Stage Interactive Stepper */}
      {activeRun && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {activeRun.stages.map((st) => {
              const isViewing = selectedStage === st.stageNumber;
              return (
                <button
                  key={st.stageNumber}
                  type="button"
                  onClick={() => setSelectedStage(st.stageNumber)}
                  className={`flex flex-col items-start text-left p-2.5 rounded-lg transition-colors ${
                    isViewing
                      ? 'text-[#896A39] dark:text-[#DDBB82]'
                      : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 w-full">
                    {st.status === 'completed' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    ) : st.status === 'running' ? (
                      <Loader2 className="w-3.5 h-3.5 text-[#896A39] dark:text-[#DDBB82] animate-spin shrink-0" />
                    ) : st.status === 'failed' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 opacity-40 shrink-0" />
                    )}
                    <span className="text-[11px] font-mono-tabular font-semibold">
                      Stage {st.stageNumber}
                    </span>
                  </div>
                  <span className={`text-xs mt-1 leading-snug ${isViewing ? 'font-semibold' : 'font-medium'}`}>
                    {st.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Stage Inspection Canvas */}
          <div className="space-y-6 pt-2">
            {/* STAGE 1 */}
            {selectedStage === 1 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-brand text-base font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                    1. Research Question Intake
                  </h2>
                  <span className="text-xs font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                    Run {activeRun.id}
                  </span>
                </div>
                <p className="text-sm text-[#171B1C] dark:text-[#F2EFE8] leading-relaxed">{activeRun.question}</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <div className="text-[#5C5447] dark:text-[#B5AEA0]">Region</div>
                    <div className="font-semibold text-[#171B1C] dark:text-[#F2EFE8] mt-0.5">{activeRun.region}</div>
                  </div>
                  <div>
                    <div className="text-[#5C5447] dark:text-[#B5AEA0]">Disciplinary Lens</div>
                    <div className="font-semibold text-[#171B1C] dark:text-[#F2EFE8] mt-0.5">
                      {activeRun.disciplinaryLens}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#5C5447] dark:text-[#B5AEA0]">Validated Seed URLs</div>
                    <div className="font-semibold font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8] mt-0.5">
                      {activeRun.seedUrls.length}
                    </div>
                  </div>
                </div>
                {activeRun.seedUrls.length > 0 && (
                  <div className="space-y-1 text-xs">
                    <div className="text-[#5C5447] dark:text-[#B5AEA0] font-medium">Seed References</div>
                    {activeRun.seedUrls.map((u) => {
                      const safeSeed = safeHttpUrl(u);
                      if (!safeSeed) {
                        return (
                          <span key={u} className="block text-[#5C5447] dark:text-[#B5AEA0] truncate">
                            {u}
                          </span>
                        );
                      }
                      return (
                        <a
                          key={u}
                          href={safeSeed}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 text-[#896A39] dark:text-[#DDBB82] hover:underline truncate"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{safeSeed}</span>
                        </a>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* STAGE 2 */}
            {selectedStage === 2 && (
              <section className="space-y-5">
                <h2 className="font-brand text-base font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                  2. Research Planning & Decomposition
                </h2>
                {!activeRun.plan ? (
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">{stageLabelForEmpty(2)}</p>
                ) : (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Normalized Question</div>
                        <p className="text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
                          {activeRun.plan.normalizedQuestion}
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Scope & Methodology</div>
                        <p className="text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
                          {activeRun.plan.scopeAndAssumptions} {activeRun.plan.methodology}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                        Research Objectives & Sub-Questions ({activeRun.plan.objectives.length})
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {activeRun.plan.objectives.map((obj) => (
                          <div key={obj.id} className="space-y-2">
                            <div className="flex items-baseline gap-2">
                              <span className="text-xs font-mono-tabular font-bold text-[#896A39] dark:text-[#DDBB82]">
                                {obj.id}
                              </span>
                              <span className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                                {obj.objective}
                              </span>
                            </div>
                            <ul className="space-y-1 pl-4 text-xs text-[#5C5447] dark:text-[#B5AEA0] list-disc">
                              {obj.subQuestions.map((sq, i) => (
                                <li key={i}>{sq}</li>
                              ))}
                            </ul>
                            <div className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">
                              <span className="font-medium text-[#171B1C] dark:text-[#F2EFE8]">Search Queries: </span>
                              {obj.searchQueries.join(' · ')}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* STAGE 3 */}
            {selectedStage === 3 && (
              <section className="space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="font-brand text-base font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                    3. Academic & Institutional Source Discovery
                  </h2>
                  <span className="text-xs font-mono-tabular text-[#896A39] dark:text-[#DDBB82]">
                    {activeRun.sources.length} Sources Indexed
                  </span>
                </div>
                {activeRun.sources.length === 0 ? (
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">{stageLabelForEmpty(3)}</p>
                ) : (
                  <div className="space-y-4">
                    {activeRun.searchQueriesExecuted.length > 0 && (
                      <div className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                        <span className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Executed Queries: </span>
                        {activeRun.searchQueriesExecuted.join('  |  ')}
                      </div>
                    )}
                    <div className="space-y-3">
                      {activeRun.sources.map((src) => (
                        <div key={src.id} className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 py-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-mono-tabular font-bold text-[#896A39] dark:text-[#DDBB82]">
                                [{src.index}]
                              </span>
                              {(() => {
                                const safeSrcUri = safeHttpUrl(src.uri);
                                if (!safeSrcUri) {
                                  return (
                                    <span className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                                      {src.title}
                                    </span>
                                  );
                                }
                                return (
                                  <a
                                    href={safeSrcUri}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] hover:text-[#896A39] dark:hover:text-[#DDBB82] inline-flex items-center gap-1.5"
                                  >
                                    <span>{src.title}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                );
                              })()}
                            </div>
                            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">{src.relevanceNote}</p>
                          </div>
                          <div className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] sm:text-right shrink-0 space-y-0.5">
                            <div className="font-medium text-[#171B1C] dark:text-[#F2EFE8]">
                              {src.publisherOrInstitution}
                            </div>
                            <div>
                              {src.sourceType} · {src.authorityTier}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* STAGE 4 */}
            {selectedStage === 4 && (
              <section className="space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="font-brand text-base font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                    4. Evidence Extraction, Indexing & Ranking
                  </h2>
                  <span className="text-xs font-mono-tabular text-[#896A39] dark:text-[#DDBB82]">
                    {activeRun.evidence.length} Ranked Units
                  </span>
                </div>
                {activeRun.evidence.length === 0 ? (
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">{stageLabelForEmpty(4)}</p>
                ) : (
                  <div className="space-y-4">
                    {activeRun.evidence.map((ev) => (
                      <div key={ev.id} className="space-y-1.5 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono-tabular font-bold text-[#896A39] dark:text-[#DDBB82]">
                              {ev.id}
                            </span>
                            <span className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">
                              {ev.objectiveId} · {ev.evidenceType} · Citation [{ev.sourceIndex}]
                            </span>
                          </div>
                          <div className="text-xs font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8]">
                            Rank <span className="font-bold text-[#896A39] dark:text-[#DDBB82]">{ev.compositeRankScore}</span>/100
                            <span className="text-[#5C5447] dark:text-[#B5AEA0] ml-2">
                              (Rel {ev.relevanceScore} / Auth {ev.authorityScore})
                            </span>
                          </div>
                        </div>
                        <div className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                          {ev.claimOrFinding}
                        </div>
                        <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
                          “{ev.groundedExcerpt}”
                        </p>
                        <div className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">
                          Limitation: {ev.limitations}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* STAGE 5 */}
            {selectedStage === 5 && (
              <section className="space-y-5">
                <h2 className="font-brand text-base font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                  5. Multi-Agent Independent Investigation
                </h2>
                {activeRun.agentFindings.length === 0 ? (
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">{stageLabelForEmpty(5)}</p>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {activeRun.agentFindings.map((agent) => (
                      <div key={agent.agentId} className="space-y-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            {renderAgentIcon(agent.agentId)}
                            <h3 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                              {agent.agentName}
                            </h3>
                          </div>
                          <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">{agent.specialty}</p>
                        </div>

                        <p className="text-xs text-[#171B1C] dark:text-[#F2EFE8] leading-relaxed">
                          {agent.executiveSummary}
                        </p>

                        <div className="space-y-2.5">
                          <div className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">
                            Claim Verification Ledger
                          </div>
                          {agent.claimVerifications.map((cv, idx) => (
                            <div key={idx} className="space-y-1 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`font-semibold ${
                                    cv.verdict === 'Corroborated'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : cv.verdict === 'Contested' || cv.verdict === 'Insufficient Evidence'
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {cv.verdict}
                                </span>
                                <span className="font-mono-tabular text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">
                                  {cv.confidence}% · {cv.evidenceIds.join(', ')} [{cv.sourceCitations.join(',')}]
                                </span>
                              </div>
                              <div className="font-medium text-[#171B1C] dark:text-[#F2EFE8]">{cv.claim}</div>
                              <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">{cv.rationale}</p>
                            </div>
                          ))}
                        </div>

                        {agent.gapsIdentified.length > 0 && (
                          <div className="space-y-1 text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">
                            <div className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Gaps Flagged</div>
                            <ul className="list-disc pl-4 space-y-0.5">
                              {agent.gapsIdentified.map((g, idx) => (
                                <li key={idx}>{g}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* STAGE 6 */}
            {selectedStage === 6 && (
              <section className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <h2 className="font-brand text-base font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                    6. Research Synthesis, Contradictions & Limitations
                  </h2>
                  {activeRun.synthesis && (
                    <div className="flex items-center gap-5 text-xs font-mono-tabular">
                      <span>
                        Confidence:{' '}
                        <strong className="text-[#896A39] dark:text-[#DDBB82]">
                          {activeRun.synthesis.overallConfidence}%
                        </strong>
                      </span>
                      <span>
                        Evidence Coverage:{' '}
                        <strong className="text-[#896A39] dark:text-[#DDBB82]">
                          {activeRun.synthesis.evidenceCoveragePct}%
                        </strong>
                      </span>
                    </div>
                  )}
                </div>

                {!activeRun.synthesis ? (
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">{stageLabelForEmpty(6)}</p>
                ) : (
                  <div className="space-y-6">
                    <div className="space-y-3">
                      <div className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                        Consolidated Cross-Agent Themes
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        {activeRun.synthesis.consolidatedThemes.map((t, idx) => (
                          <div key={idx} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                                {t.theme}
                              </span>
                              <span className="text-[11px] font-mono-tabular text-[#896A39] dark:text-[#DDBB82]">
                                {t.confidence} · [{t.citations.join(', ')}]
                              </span>
                            </div>
                            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">{t.summary}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {activeRun.synthesis.contradictions.length > 0 && (
                      <div className="space-y-3">
                        <div className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                          Explicit Contradictions Across Sources
                        </div>
                        <div className="space-y-3">
                          {activeRun.synthesis.contradictions.map((c, idx) => (
                            <div key={idx} className="space-y-1.5 text-xs">
                              <div className="font-semibold text-amber-600 dark:text-amber-400">{c.topic}</div>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[#5C5447] dark:text-[#B5AEA0]">
                                <div>
                                  <span className="font-medium text-[#171B1C] dark:text-[#F2EFE8]">
                                    Position A [{c.citationsA.join(', ')}]:{' '}
                                  </span>
                                  {c.positionA}
                                </div>
                                <div>
                                  <span className="font-medium text-[#171B1C] dark:text-[#F2EFE8]">
                                    Position B [{c.citationsB.join(', ')}]:{' '}
                                  </span>
                                  {c.positionB}
                                </div>
                              </div>
                              <div className="text-[11px] text-[#171B1C] dark:text-[#F2EFE8]">
                                Resolution Assessment: {c.resolutionAssessment}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                          Methodological Limitations
                        </div>
                        <ul className="list-disc pl-4 space-y-1 text-[#5C5447] dark:text-[#B5AEA0]">
                          {activeRun.synthesis.methodologicalLimitations.map((lim, i) => (
                            <li key={i}>{lim}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Remaining Evidence Gaps</div>
                        <ul className="list-disc pl-4 space-y-1 text-[#5C5447] dark:text-[#B5AEA0]">
                          {activeRun.synthesis.evidenceGaps.map((gap, i) => (
                            <li key={i}>{gap}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* STAGE 7 */}
            {selectedStage === 7 && (
              <section className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                    <h2 className="font-brand text-base font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                      7. Final Evidence-Backed Research Document
                    </h2>
                  </div>

                  {activeRun.finalReport && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleExportPdf}
                        className="h-8 px-3 rounded-lg bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportMarkdown}
                        className="h-8 px-3 rounded-lg text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] hover:text-[#896A39] dark:hover:text-[#DDBB82] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Export Markdown</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportJson}
                        className="h-8 px-3 rounded-lg text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <FileCode2 className="w-3.5 h-3.5" />
                        <span>Trace JSON</span>
                      </button>
                    </div>
                  )}
                </div>

                {!activeRun.finalReport ? (
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">{stageLabelForEmpty(7)}</p>
                ) : (
                  <article className="space-y-6 max-w-4xl">
                    <header className="space-y-1.5">
                      <h3 className="font-brand text-xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">
                        {activeRun.finalReport.title}
                      </h3>
                      <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                        {activeRun.finalReport.subtitle} · Charged{' '}
                        <span className="font-mono-tabular font-semibold">{activeRun.tokensCharged}</span> tokens
                      </p>
                    </header>

                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-[#896A39] dark:text-[#DDBB82]">
                        Executive Summary
                      </h4>
                      <p className="text-sm text-[#171B1C] dark:text-[#F2EFE8] leading-relaxed">
                        {activeRun.finalReport.executiveSummary}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-[#896A39] dark:text-[#DDBB82]">
                        Methodology & Verification Architecture
                      </h4>
                      <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
                        {activeRun.finalReport.methodologySection}
                      </p>
                    </div>

                    {activeRun.finalReport.sections.map((sec, idx) => {
                      const safeHtml = DOMPurify.sanitize(
                        marked.parse(sec.bodyMarkdown || '', { async: false }) as string
                      );
                      return (
                        <div key={idx} className="space-y-2">
                          <div className="flex items-baseline justify-between gap-2">
                            <h4 className="font-brand text-base font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                              {sec.heading}
                            </h4>
                            {sec.citations?.length > 0 && (
                              <span className="text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                                Citations [{sec.citations.join(', ')}]
                              </span>
                            )}
                          </div>
                          <div
                            className="prose prose-sm dark:prose-invert max-w-none text-[#171B1C] dark:text-[#F2EFE8]"
                            dangerouslySetInnerHTML={{ __html: safeHtml }}
                          />
                        </div>
                      );
                    })}

                    {activeRun.finalReport.policyAndStrategicRecommendations.length > 0 && (
                      <div className="space-y-3">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-[#896A39] dark:text-[#DDBB82]">
                          Strategic & Policy Recommendations
                        </h4>
                        <div className="space-y-2.5">
                          {activeRun.finalReport.policyAndStrategicRecommendations.map((rec, idx) => (
                            <div key={idx} className="text-xs space-y-0.5">
                              <div className="flex items-center gap-2">
                                <CircleDot className="w-3 h-3 text-[#896A39] dark:text-[#DDBB82] shrink-0" />
                                <span className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                                  {rec.priority} — {rec.stakeholder}
                                </span>
                                {rec.supportingCitations?.length > 0 && (
                                  <span className="font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                                    [{rec.supportingCitations.join(', ')}]
                                  </span>
                                )}
                              </div>
                              <p className="pl-5 text-[#5C5447] dark:text-[#B5AEA0]">{rec.recommendation}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {activeRun.finalReport.bibliography.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-[#896A39] dark:text-[#DDBB82]">
                          Traceable Bibliography
                        </h4>
                        <ol className="space-y-1.5 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                          {activeRun.finalReport.bibliography.map((bib) => (
                            <li key={bib.index} className="flex items-start gap-2">
                              <span className="font-mono-tabular font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                                [{bib.index}]
                              </span>
                              <div className="min-w-0">
                                <span className="text-[#171B1C] dark:text-[#F2EFE8] font-medium">{bib.title}</span>
                                {' — '}
                                <span>{bib.publisher} ({bib.sourceType}). </span>
                                {(() => {
                                  const safeBibUri = safeHttpUrl(bib.uri);
                                  if (!safeBibUri) return null;
                                  return (
                                    <a
                                      href={safeBibUri}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[#896A39] dark:text-[#DDBB82] hover:underline break-all"
                                    >
                                      {safeBibUri}
                                    </a>
                                  );
                                })()}
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </article>
                )}
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ResearchPipeline;
