import React, { useState, useEffect, useRef, useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
  ArrowLeftRight,
  Download,
  FileUp,
  Plus,
  Trash2,
  BookOpen,
  ShieldCheck,
  Target,
  Layers,
  Check,
  Copy,
  ExternalLink,
} from 'lucide-react';
import type { TranslationResult, LinguisticAnalysis, LocalizationAuthenticityReport } from '../types';
import * as geminiService from '../services/geminiService';
import type { GlossaryTerm, LocalizationStrategyResponse } from '../services/geminiService';
import { getOfflineTranslation, getBatchOfflineTranslations } from '../services/offlineService';
import { LANGUAGES, LANGUAGE_REGIONS, TONES } from '../constants';
import LanguageSelector from './LanguageSelector';
import ToneSelector from './ToneSelector';
import { TranslateIcon, InfoIcon, ThinkingIcon, GlobeIcon } from './Icons';
import { safeHttpUrl, extractStudioDocumentText } from '../services/tokenClient';

interface StudioProps {
  isOffline: boolean;
  initialText?: string;
  initialSourceLang?: string;
  initialTargetLang?: string;
  initialTone?: string;
  initialTranslation?: TranslationResult | null;
  onSaveBrief?: (brief: {
    sourceText: string;
    sourceLang: string;
    targetLang: string;
    tone: string;
    translation: TranslationResult;
  }) => void;
}

type StudioTab = 'single' | 'rollout' | 'batch';

const ASSET_TYPES = [
  'Campaign Copy',
  'Product UI / UX Strings',
  'Executive & Board Brief',
  'Legal & Regulatory Policy',
  'Customer Support Script',
];

const DEFAULT_GLOSSARY: GlossaryTerm[] = [
  { source: 'Olho AI', target: 'Olho AI', lockVerbatim: true, notes: 'Brand wordmark' },
];

const QUICK_MARKETS = [
  { langCode: 'sw', langName: 'Swahili', region: 'Kenya (Sheng)' },
  { langCode: 'yo', langName: 'Yoruba', region: 'Nigeria (Lagos)' },
  { langCode: 'ha', langName: 'Hausa', region: 'Nigeria (Kano)' },
  { langCode: 'fr', langName: 'French', region: 'Senegal' },
  { langCode: 'zu', langName: 'Zulu', region: 'Gauteng (Urban)' },
  { langCode: 'am', langName: 'Amharic', region: 'General' },
  { langCode: 'ar', langName: 'Arabic', region: 'Morocco' },
  { langCode: 'pt', langName: 'Portuguese', region: 'Angola' },
];

const MarkdownRenderer: React.FC<{ content: string }> = ({ content }) => {
  const rawHtml = marked.parse(content, { gfm: true, breaks: true }) as string;
  const sanitizedHtml = DOMPurify.sanitize(rawHtml, { USE_PROFILES: { html: true } });
  return <div className="prose max-w-none text-sm" dangerouslySetInnerHTML={{ __html: sanitizedHtml }} />;
};

const LinguisticDeepDive: React.FC<{ analysis: LinguisticAnalysis }> = ({ analysis }) => (
  <div className="p-4 rounded-xl mt-4">
    <h4 className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] mb-3 flex items-center gap-2">
      <ThinkingIcon className="w-4 h-4" />
      <span>African Linguistic DNA</span>
    </h4>
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {analysis.glottolog && (
        <div className="space-y-1.5">
          <h5 className="text-[11px] font-semibold text-[#896A39] dark:text-[#DDBB82] flex items-center gap-1.5">
            <GlobeIcon className="w-3.5 h-3.5" />
            <span>Glottolog Classification</span>
          </h5>
          <ul className="space-y-1.5 text-xs text-[#171B1C] dark:text-[#F2EFE8]">
            <li>
              <span className="text-[#5C5447] dark:text-[#B5AEA0] block text-[10px]">Family Tree</span>
              {analysis.glottolog.family} &gt; {analysis.glottolog.parent}
            </li>
            <li>
              <span className="text-[#5C5447] dark:text-[#B5AEA0] block text-[10px]">Glottocode</span>
              <span className="font-mono-tabular text-[#896A39] dark:text-[#DDBB82]">{analysis.glottolog.glottocode}</span>
            </li>
            <li>
              <span className="text-[#5C5447] dark:text-[#B5AEA0] block text-[10px]">Typology</span>
              {analysis.glottolog.features}
            </li>
          </ul>
        </div>
      )}

      <div>
        <h5 className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0] mb-2">Structural Principles</h5>
        <ul className="space-y-2 text-xs text-[#171B1C] dark:text-[#F2EFE8]">
          {analysis.structural.tonality && <li><strong>Tonality:</strong> {analysis.structural.tonality}</li>}
          {analysis.structural.nounClasses && <li><strong>Noun Classes:</strong> {analysis.structural.nounClasses}</li>}
          {analysis.structural.phonetics && <li><strong>Phonetics:</strong> {analysis.structural.phonetics}</li>}
          {analysis.structural.grammarNotes && <li><strong>Grammar:</strong> {analysis.structural.grammarNotes}</li>}
        </ul>
      </div>
      <div>
        <h5 className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0] mb-2">Sociolinguistic Context</h5>
        <ul className="space-y-2 text-xs text-[#171B1C] dark:text-[#F2EFE8]">
          {analysis.sociolinguistic.intellectualization && (
            <li><strong>Intellectualization:</strong> {analysis.sociolinguistic.intellectualization}</li>
          )}
          {analysis.sociolinguistic.translanguaging && (
            <li><strong>Translanguaging:</strong> {analysis.sociolinguistic.translanguaging}</li>
          )}
          {analysis.sociolinguistic.culturalContext && (
            <li><strong>Cultural Context:</strong> {analysis.sociolinguistic.culturalContext}</li>
          )}
        </ul>
      </div>
    </div>
  </div>
);

const AuthenticityAuditPanel: React.FC<{
  report: LocalizationAuthenticityReport;
  onCopyUrl: (url: string) => void;
  copied: boolean;
}> = ({ report, onCopyUrl, copied }) => {
  const verdictTone =
    report.verdict === 'Verified Authentic'
      ? 'text-emerald-600 dark:text-emerald-400'
      : report.verdict === 'Conditional — Review Register'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-red-600 dark:text-red-400';

  const metrics = [
    { label: 'Cultural Authenticity', value: report.dimensions.culturalAuthenticity },
    { label: 'Linguistic Precision', value: report.dimensions.linguisticPrecision },
    { label: 'Meaning Fidelity', value: report.dimensions.meaningFidelity },
    { label: 'Grounding', value: report.dimensions.hallucinationResistance },
    { label: 'Glossary Lock', value: report.dimensions.glossaryCompliance },
  ];

  return (
    <div className="pt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className={`w-4 h-4 ${verdictTone}`} />
          <span className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
            Authenticity Audit
          </span>
          <span className={`text-xs font-semibold ${verdictTone}`}>{report.verdict}</span>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono-tabular">
          <span className="font-bold text-[#896A39] dark:text-[#DDBB82]">{report.overallScore}%</span>
          <span className="text-[#5C5447] dark:text-[#B5AEA0]">
            {report.hardwareTelemetry.generationLatencyMs}ms gen · {report.hardwareTelemetry.evaluationLatencyMs}ms eval ·{' '}
            {report.hardwareTelemetry.tokensPerSec} tok/s
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {metrics.map((m) => (
          <div key={m.label} className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#5C5447] dark:text-[#B5AEA0] truncate">{m.label}</span>
              <span className="font-mono-tabular font-semibold text-[#171B1C] dark:text-[#F2EFE8]">{m.value}%</span>
            </div>
            <div className="h-1 w-full rounded-full overflow-hidden bg-[#E8E2D5] dark:bg-[#202526]">
              <div
                className="h-full bg-[#896A39] dark:bg-[#C9A66B]"
                style={{ width: `${Math.min(100, Math.max(0, m.value))}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="space-y-1">
          <span className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0] block">
            Benchmark &amp; Auditor Assessment ({report.benchmarkPack})
          </span>
          <p className="text-[#171B1C]/85 dark:text-[#F2EFE8]/85 leading-relaxed">{report.auditorRationale}</p>
          {report.authenticityGaps && report.authenticityGaps !== 'No material authenticity gaps detected.' && (
            <p className="text-amber-600 dark:text-amber-400 text-[11px] mt-1">
              Note: {report.authenticityGaps}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0] block">
            Verified Checks &amp; Continuous Baseline
          </span>
          <ul className="space-y-0.5 text-[11px] text-[#171B1C]/80 dark:text-[#F2EFE8]/80">
            {report.matchedCriteria.map((c, idx) => (
              <li key={idx}>• {c}</li>
            ))}
          </ul>
          {report.continuousMonitoring.priorAverageScore !== null && (
            <p
              className={`text-[11px] font-mono-tabular ${
                report.continuousMonitoring.driftDetected
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-[#5C5447] dark:text-[#B5AEA0]'
              }`}
            >
              Rolling baseline: {report.continuousMonitoring.priorAverageScore}% (
              {report.continuousMonitoring.driftDelta >= 0 ? '+' : ''}
              {report.continuousMonitoring.driftDelta} pts)
              {report.continuousMonitoring.driftMessage ? ` — ${report.continuousMonitoring.driftMessage}` : ''}
            </p>
          )}
        </div>
      </div>

      {report.attestation && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
          <span className="truncate">
            Certificate {report.attestation.reportCode} · SHA-256 {report.attestation.payloadHash.slice(0, 14)}… ·{' '}
            ${report.hardwareTelemetry.estimatedCostPer1kUsd}/1k req ({report.hardwareTelemetry.hostCpuCores} vCPU)
          </span>
          {(() => {
            const safeVerifyUrl = safeHttpUrl(report.attestation.verifyUrl, true);
            if (!safeVerifyUrl) return null;
            return (
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => onCopyUrl(safeVerifyUrl)}
                  className="text-[#896A39] dark:text-[#DDBB82] hover:underline flex items-center gap-1"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'Link Copied' : 'Copy Verify Link'}</span>
                </button>
                <a
                  href={safeVerifyUrl}
                  className="text-[#896A39] dark:text-[#DDBB82] hover:underline flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Verify Certificate</span>
                </a>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeCsv(val: string) {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function resolveLanguageCode(input: string | undefined, fallback: string): string {
  if (!input) return fallback;
  const normalized = input.trim().toLowerCase();
  const byCode = LANGUAGES.find((l) => l.code.toLowerCase() === normalized);
  if (byCode) return byCode.code;
  const byName = LANGUAGES.find((l) => l.name.toLowerCase() === normalized);
  if (byName) return byName.code;
  const byPartial = LANGUAGES.find((l) => l.name.toLowerCase().includes(normalized));
  return byPartial ? byPartial.code : fallback;
}

const Studio: React.FC<StudioProps> = ({
  isOffline,
  initialText = '',
  initialSourceLang,
  initialTargetLang,
  initialTone,
  initialTranslation = null,
  onSaveBrief,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>('single');
  const [sourceText, setSourceText] = useState(initialText);
  const [sourceLang, setSourceLang] = useState(() => resolveLanguageCode(initialSourceLang, 'en'));
  const [targetLang, setTargetLang] = useState(() => resolveLanguageCode(initialTargetLang, 'sw'));
  const [targetRegion, setTargetRegion] = useState('General');
  const [tone, setTone] = useState(() => (initialTone && TONES.includes(initialTone) ? initialTone : 'Business'));
  const [assetType, setAssetType] = useState(ASSET_TYPES[0]);
  const [context, setContext] = useState('');
  const [includeBackTranslation, setIncludeBackTranslation] = useState(true);

  const [glossaryTerms, setGlossaryTerms] = useState<GlossaryTerm[]>(() => {
    try {
      const saved = localStorage.getItem('olho_studio_glossary');
      return saved ? JSON.parse(saved) : DEFAULT_GLOSSARY;
    } catch {
      return DEFAULT_GLOSSARY;
    }
  });
  const [showGlossary, setShowGlossary] = useState(false);
  const [newGlossarySource, setNewGlossarySource] = useState('');
  const [newGlossaryTarget, setNewGlossaryTarget] = useState('');
  const [newGlossaryVerbatim, setNewGlossaryVerbatim] = useState(false);

  const [selectedMarkets, setSelectedMarkets] = useState<
    { langCode: string; langName: string; region: string }[]
  >([QUICK_MARKETS[0], QUICK_MARKETS[1], QUICK_MARKETS[3]]);

  const [translationResult, setTranslationResult] = useState<TranslationResult | null>(initialTranslation);
  const [batchResults, setBatchResults] = useState<TranslationResult[]>([]);
  const [batchAuthenticity, setBatchAuthenticity] = useState<LocalizationAuthenticityReport | null>(null);
  const [strategyResult, setStrategyResult] = useState<LocalizationStrategyResponse | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedStates, setCopiedStates] = useState<Record<string, boolean>>({});
  const importFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialText) setSourceText(initialText);
  }, [initialText]);

  useEffect(() => {
    if (initialSourceLang) setSourceLang(resolveLanguageCode(initialSourceLang, 'en'));
  }, [initialSourceLang]);

  useEffect(() => {
    if (initialTargetLang) setTargetLang(resolveLanguageCode(initialTargetLang, 'sw'));
  }, [initialTargetLang]);

  useEffect(() => {
    if (initialTone && TONES.includes(initialTone)) setTone(initialTone);
  }, [initialTone]);

  useEffect(() => {
    setTranslationResult(initialTranslation ?? null);
  }, [initialTranslation]);

  useEffect(() => {
    try {
      localStorage.setItem('olho_studio_glossary', JSON.stringify(glossaryTerms));
    } catch {
      // ignore storage errors
    }
  }, [glossaryTerms]);

  const availableRegions = useMemo(() => {
    return LANGUAGE_REGIONS[targetLang] || ['General'];
  }, [targetLang]);

  useEffect(() => {
    if (!availableRegions.includes(targetRegion)) {
      setTargetRegion(availableRegions[0] || 'General');
    }
  }, [availableRegions, targetRegion]);

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedStates((prev) => ({ ...prev, [key]: true }));
    setTimeout(() => {
      setCopiedStates((prev) => ({ ...prev, [key]: false }));
    }, 2000);
  };

  const handleSwapLanguages = () => {
    setSourceLang(targetLang);
    setTargetLang(sourceLang);
  };

  const handleAddGlossaryTerm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGlossarySource.trim()) return;
    if (!newGlossaryVerbatim && !newGlossaryTarget.trim()) return;
    setGlossaryTerms((prev) => [
      ...prev,
      {
        source: newGlossarySource.trim(),
        target: newGlossaryVerbatim ? newGlossarySource.trim() : newGlossaryTarget.trim(),
        lockVerbatim: newGlossaryVerbatim,
      },
    ]);
    setNewGlossarySource('');
    setNewGlossaryTarget('');
    setNewGlossaryVerbatim(false);
  };

  const handleRemoveGlossaryTerm = (index: number) => {
    setGlossaryTerms((prev) => prev.filter((_, i) => i !== index));
  };

  const toggleMarket = (market: { langCode: string; langName: string; region: string }) => {
    setSelectedMarkets((prev) => {
      const exists = prev.some((m) => m.langCode === market.langCode && m.region === market.region);
      if (exists) {
        return prev.length > 1 ? prev.filter((m) => !(m.langCode === market.langCode && m.region === market.region)) : prev;
      }
      if (prev.length >= 6) return prev;
      return [...prev, market];
    });
  };

  const handleImportStrings = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setIsImporting(true);
    try {
      const lowerName = file.name.toLowerCase();
      const lowerType = (file.type || '').toLowerCase();
      const isPdfOrWord =
        lowerName.endsWith('.pdf') ||
        lowerName.endsWith('.docx') ||
        lowerName.endsWith('.doc') ||
        lowerType === 'application/pdf' ||
        lowerType === 'application/msword' ||
        lowerType.includes('wordprocessingml');

      if (isPdfOrWord) {
        if (isOffline) {
          throw new Error('Importing PDF or Word documents requires an active network connection.');
        }
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = String(reader.result || '');
            resolve(result.includes(',') ? result.split(',').pop() || '' : result);
          };
          reader.onerror = () => reject(new Error('Unable to read the selected document.'));
          reader.readAsDataURL(file);
        });
        const resolvedMime =
          file.type ||
          (lowerName.endsWith('.pdf')
            ? 'application/pdf'
            : lowerName.endsWith('.docx')
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : 'application/msword');
        const extracted = await extractStudioDocumentText(file.name, resolvedMime, base64Data);
        setSourceText(extracted.text);
      } else {
        const raw = await file.text();
        if (lowerName.endsWith('.json')) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setSourceText(parsed.map((item) => (typeof item === 'string' ? item : JSON.stringify(item))).join('\n'));
          } else if (typeof parsed === 'object' && parsed !== null) {
            setSourceText(Object.values(parsed).map(String).join('\n'));
          }
        } else {
          setSourceText(raw);
        }
        if (raw.includes('\n')) setActiveTab('batch');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse uploaded localization file.');
    } finally {
      setIsImporting(false);
      e.target.value = '';
    }
  };

  const handleRun = async () => {
    if (!sourceText.trim()) {
      setError('Enter source copy, operational strings, or campaign text.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      if (activeTab === 'batch') {
        const inputs = sourceText.split('\n').map((l) => l.trim()).filter(Boolean);
        if (inputs.length === 0) throw new Error('Provide at least one non-empty line.');
        setBatchResults([]);
        setBatchAuthenticity(null);
        if (isOffline) {
          const results = await getBatchOfflineTranslations(inputs, sourceLang, targetLang);
          setBatchResults(results);
        } else {
          const res = await geminiService.getBatchTranslations(inputs, sourceLang, targetLang, tone, context, targetRegion, {
            glossaryTerms,
            assetType,
          });
          setBatchResults(res.items);
          setBatchAuthenticity(res.authenticityEvaluation || null);
        }
      } else if (activeTab === 'rollout') {
        if (isOffline) {
          throw new Error('Multi-market strategy rollout requires an active network connection.');
        }
        setStrategyResult(null);
        const res = await geminiService.runLocalizationStrategy({
          text: sourceText.trim(),
          sourceLang,
          targetMarkets: selectedMarkets,
          tone,
          assetType,
          context,
          glossaryTerms,
          includeBackTranslation,
        });
        setStrategyResult(res);
      } else {
        setTranslationResult(null);
        const textToTranslate = context.trim()
          ? `OPERATIONAL CONTEXT: "${context.trim()}"\n\nSOURCE ASSET: "${sourceText.trim()}"`
          : sourceText.trim();

        const result = isOffline
          ? getOfflineTranslation(textToTranslate, sourceLang, targetLang)
          : await geminiService.getNuancedTranslation(textToTranslate, sourceLang, targetLang, tone, [], targetRegion, {
              glossaryTerms,
              assetType,
              includeBackTranslation,
            });
        setTranslationResult(result);
        onSaveBrief?.({
          sourceText: sourceText.trim(),
          sourceLang,
          targetLang,
          tone,
          translation: result,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Localization request failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleExport = (format: 'csv' | 'json' | 'md') => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (activeTab === 'batch' && batchResults.length > 0) {
      if (format === 'json') {
        downloadFile(`olho-batch-localization-${stamp}.json`, JSON.stringify(batchResults, null, 2), 'application/json');
      } else {
        const header = ['Original', 'Localized', 'Literal', 'Cultural Rationale', 'Pronunciation'];
        const rows = batchResults.map((r) => [
          escapeCsv(r.original || ''),
          escapeCsv(r.culturallyAwareTranslation),
          escapeCsv(r.directTranslation),
          escapeCsv(r.explanation),
          escapeCsv(r.pronunciation || ''),
        ]);
        const csv = [header.join(','), ...rows.map((row) => row.join(','))].join('\n');
        downloadFile(`olho-batch-localization-${stamp}.csv`, csv, 'text/csv');
      }
      return;
    }

    if (activeTab === 'rollout' && strategyResult) {
      if (format === 'json') {
        downloadFile(`olho-strategy-rollout-${stamp}.json`, JSON.stringify(strategyResult, null, 2), 'application/json');
      } else if (format === 'csv') {
        const header = ['Market', 'Region', 'Localized Copy', 'Back Translation', 'Glossary Compliance', 'Rationale'];
        const rows = strategyResult.marketVariants.map((v) => [
          escapeCsv(v.targetLang),
          escapeCsv(v.targetRegion),
          escapeCsv(v.localizedCopy),
          escapeCsv(v.literalBackTranslation),
          escapeCsv(v.glossaryCompliance),
          escapeCsv(v.culturalRationale),
        ]);
        downloadFile(`olho-market-matrix-${stamp}.csv`, [header.join(','), ...rows.map((r) => r.join(','))].join('\n'), 'text/csv');
      } else {
        const b = strategyResult.strategyBrief;
        const md = [
          `# Olho AI Localization Strategy Brief`,
          `Asset Type: ${assetType} | Register: ${tone}`,
          ``,
          `## Executive Framing`,
          b.executiveFraming,
          ``,
          `## Stakeholder Hierarchy & Etiquette`,
          b.stakeholderHierarchyNotes,
          ``,
          `## Launch Readiness`,
          b.launchReadinessSummary,
          ``,
          `## Channel Cadence`,
          ...b.channelCadence.map((c) => `- **${c.channel}** (${c.timing}): ${c.recommendation}`),
          ``,
          `## Risk Matrix`,
          ...b.culturalAndRegulatoryRisks.map((r) => `- **[${r.severity}] ${r.market}**: ${r.risk} — *Mitigation:* ${r.mitigation}`),
          ``,
          `## Market Variants`,
          ...strategyResult.marketVariants.map(
            (v) => `### ${v.targetLang} (${v.targetRegion})\n${v.localizedCopy}\n\n- **Back-translation:** ${v.literalBackTranslation}\n- **Rationale:** ${v.culturalRationale}`
          ),
        ].join('\n');
        downloadFile(`olho-localization-brief-${stamp}.md`, md, 'text/markdown');
      }
      return;
    }

    if (translationResult) {
      if (format === 'json') {
        downloadFile(`olho-localization-${stamp}.json`, JSON.stringify(translationResult, null, 2), 'application/json');
      } else {
        const auth = translationResult.authenticityEvaluation;
        const md = [
          `# Localization Output (${sourceLang} → ${targetLang} · ${targetRegion})`,
          `**Asset Type:** ${assetType} | **Persona:** ${tone}`,
          ``,
          `## Localized Copy`,
          translationResult.culturallyAwareTranslation,
          ``,
          `## Literal Reference`,
          translationResult.directTranslation,
          ``,
          `## Cultural & Strategic Rationale`,
          translationResult.explanation,
          ...(auth
            ? [
                ``,
                `## Authenticity Evaluation (${auth.verdict} · ${auth.overallScore}%)`,
                `- **Cultural Authenticity:** ${auth.dimensions.culturalAuthenticity}%`,
                `- **Linguistic Precision:** ${auth.dimensions.linguisticPrecision}%`,
                `- **Meaning Fidelity:** ${auth.dimensions.meaningFidelity}%`,
                `- **Assessment:** ${auth.auditorRationale}`,
                ...(auth.attestation ? [`- **Certificate:** ${auth.attestation.reportCode} (SHA-256 ${auth.attestation.payloadHash})`] : []),
              ]
            : []),
        ].join('\n');
        downloadFile(`olho-localization-${stamp}.md`, md, 'text/markdown');
      }
    }
  };

  const hasExportableOutput =
    (activeTab === 'single' && !!translationResult) ||
    (activeTab === 'batch' && batchResults.length > 0) ||
    (activeTab === 'rollout' && !!strategyResult);

  return (
    <div className="flex flex-col h-full w-full overflow-y-auto custom-scrollbar p-4 sm:p-6 max-w-7xl mx-auto space-y-5">
      {/* Studio Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4">
        <div>
          <h1 className="font-brand text-2xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">
            Localization Studio
          </h1>
          <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-1">
            Operational localization, terminology governance, and multi-market launch strategy across African regions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl">
            {(
              [
                { id: 'single', label: 'Single Asset' },
                { id: 'rollout', label: 'Multi-Market Strategy' },
                { id: 'batch', label: 'Batch Ops' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                    : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowGlossary((v) => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              showGlossary
                ? 'text-[#896A39] dark:text-[#DDBB82]'
                : 'text-[#171B1C] dark:text-[#F2EFE8]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Glossary Lock</span>
            <span className="font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">({glossaryTerms.length})</span>
          </button>
        </div>
      </div>

      {/* Terminology Governance Drawer */}
      {showGlossary && (
        <div className="p-4 sm:p-5 rounded-2xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                Terminology &amp; Brand Lock Rules
              </h2>
              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                Enforce standardized domain translations or keep brand names verbatim across every target language.
              </p>
            </div>
          </div>

          <form onSubmit={handleAddGlossaryTerm} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <input
              type="text"
              value={newGlossarySource}
              onChange={(e) => setNewGlossarySource(e.target.value)}
              placeholder="Source term (e.g. M-Pesa, AfCFTA, Escrow)"
              className="sm:col-span-4 px-3 py-2 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none"
            />
            <input
              type="text"
              value={newGlossaryVerbatim ? '' : newGlossaryTarget}
              disabled={newGlossaryVerbatim}
              onChange={(e) => setNewGlossaryTarget(e.target.value)}
              placeholder={newGlossaryVerbatim ? 'Kept verbatim (Do Not Translate)' : 'Approved local equivalent'}
              className="sm:col-span-4 px-3 py-2 rounded-xl text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none disabled:opacity-50"
            />
            <label className="sm:col-span-2 flex items-center gap-2 text-xs text-[#5C5447] dark:text-[#B5AEA0] cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={newGlossaryVerbatim}
                onChange={(e) => setNewGlossaryVerbatim(e.target.checked)}
                className="rounded accent-[#896A39] dark:accent-[#C9A66B]"
              />
              <span>Do not translate</span>
            </label>
            <button
              type="submit"
              className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Add Rule
            </button>
          </form>

          {glossaryTerms.length > 0 && (
            <div className="">
              {glossaryTerms.map((term, idx) => (
                <div key={`${term.source}-${idx}`} className="py-2 flex items-center justify-between gap-4 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-[#171B1C] dark:text-[#F2EFE8] truncate">{term.source}</span>
                    <span aria-hidden="true" className="text-[#5C5447] dark:text-[#B5AEA0]">→</span>
                    <span className="text-[#896A39] dark:text-[#DDBB82] truncate">
                      {term.lockVerbatim ? 'Keep Verbatim' : term.target}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveGlossaryTerm(idx)}
                    className="p-1 text-[#5C5447] dark:text-[#B5AEA0] hover:text-red-500 transition-colors shrink-0"
                    aria-label="Remove glossary rule"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Configuration Strip */}
      <div className="p-4 rounded-2xl space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <LanguageSelector label="Source Language" languages={LANGUAGES} value={sourceLang} onChange={setSourceLang} />

          {activeTab !== 'rollout' ? (
            <>
              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0">
                  <LanguageSelector label="Target Language" languages={LANGUAGES} value={targetLang} onChange={setTargetLang} />
                </div>
                <button
                  type="button"
                  onClick={handleSwapLanguages}
                  title="Swap source and target languages"
                  className="p-2.5 rounded-lg text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#896A39] dark:hover:text-[#DDBB82] transition-colors shrink-0"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-col">
                <label className="text-[10px] font-semibold text-[#5C5447] dark:text-[#B5AEA0] mb-1">
                  Regional Dialect
                </label>
                <select
                  value={targetRegion}
                  onChange={(e) => setTargetRegion(e.target.value)}
                  className="w-full py-2 px-3 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none"
                >
                  {availableRegions.map((reg) => (
                    <option key={reg} value={reg} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                      {reg}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : (
            <div className="sm:col-span-2 flex flex-col">
              <label className="text-[10px] font-semibold text-[#5C5447] dark:text-[#B5AEA0] mb-1">
                Active Target Markets ({selectedMarkets.length}/6)
              </label>
              <div className="py-2 px-3 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] truncate font-mono-tabular">
                {selectedMarkets.map((m) => `${m.langName} (${m.region})`).join(' · ')}
              </div>
            </div>
          )}

          <ToneSelector label="Persona & Register" tones={TONES} value={tone} onChange={setTone} />

          <div className="flex flex-col">
            <label className="text-[10px] font-semibold text-[#5C5447] dark:text-[#B5AEA0] mb-1">Asset Class</label>
            <select
              value={assetType}
              onChange={(e) => setAssetType(e.target.value)}
              className="w-full py-2 px-3 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none"
            >
              {ASSET_TYPES.map((t) => (
                <option key={t} value={t} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col">
            <label className="text-[10px] font-semibold text-[#5C5447] dark:text-[#B5AEA0] mb-1">Campaign / Ops Context</label>
            <input
              type="text"
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="e.g. Fintech Q4 merchant rollout"
              className="w-full py-2 px-3 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50"
            />
          </div>
        </div>

        {activeTab === 'rollout' && (
          <div className="pt-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#5C5447] dark:text-[#B5AEA0]">
                Select up to 6 regional hubs for simultaneous localization &amp; launch risk assessment:
              </span>
              <span className="font-mono-tabular text-[#896A39] dark:text-[#DDBB82]">
                {selectedMarkets.length} selected
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_MARKETS.map((m) => {
                const active = selectedMarkets.some((s) => s.langCode === m.langCode && s.region === m.region);
                return (
                  <button
                    key={`${m.langCode}-${m.region}`}
                    type="button"
                    onClick={() => toggleMarket(m)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                        : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                    }`}
                  >
                    {m.langName} · {m.region}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-[#5C5447] dark:text-[#B5AEA0] cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeBackTranslation}
                onChange={(e) => setIncludeBackTranslation(e.target.checked)}
                className="rounded accent-[#896A39] dark:accent-[#C9A66B]"
              />
              <span>Back-translation QA check</span>
            </label>

            <button
              type="button"
              onClick={() => importFileRef.current?.click()}
              disabled={isImporting}
              className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#896A39] dark:hover:text-[#DDBB82] disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
            >
              {isImporting ? (
                <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
              ) : (
                <FileUp className="w-3.5 h-3.5" />
              )}
              <span>{isImporting ? 'Importing document...' : 'Import .txt / .csv / .json / .pdf / .docx'}</span>
            </button>
            <input
              ref={importFileRef}
              type="file"
              accept=".txt,.csv,.json,.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              onChange={handleImportStrings}
            />
          </div>

          <div className="flex items-center gap-2">
            {hasExportableOutput && (
              <>
                <button
                  type="button"
                  onClick={() => handleExport(activeTab === 'batch' || activeTab === 'rollout' ? 'csv' : 'md')}
                  className="px-3 py-2 rounded-lg text-xs font-medium text-[#171B1C] dark:text-[#F2EFE8] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{activeTab === 'single' ? 'Export Brief (.md)' : 'Export CSV'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('json')}
                  className="px-3 py-2 rounded-lg text-xs font-medium text-[#171B1C] dark:text-[#F2EFE8] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>JSON</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleRun}
              disabled={isLoading || !sourceText.trim()}
              className="px-5 py-2 bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              {isLoading ? (
                <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
              ) : activeTab === 'rollout' ? (
                <Target className="w-3.5 h-3.5" />
              ) : (
                <TranslateIcon className="w-3.5 h-3.5" />
              )}
              <span>
                {isLoading
                  ? 'Executing...'
                  : activeTab === 'rollout'
                    ? 'Generate Strategy & Variants'
                    : activeTab === 'batch'
                      ? 'Localize Batch'
                      : 'Localize Asset'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl text-red-600 dark:text-red-400 text-xs font-medium">
          {error}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[380px]">
        {/* Left: Source Asset Editor */}
        <div className="lg:col-span-5 flex flex-col rounded-2xl p-5 min-h-[340px]">
          <div className="flex justify-between items-center mb-3">
            <span className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
              {activeTab === 'batch' ? 'Batch Localization Strings (One per line)' : 'Source Asset Draft'}
            </span>
            {sourceText && (
              <button
                type="button"
                onClick={() => setSourceText('')}
                className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]"
              >
                Clear
              </button>
            )}
          </div>
          <textarea
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            placeholder={
              activeTab === 'batch'
                ? 'Paste UI strings, notification templates, or survey lines (one per line)...'
                : 'Paste marketing copy, executive announcement, policy notice, or product copy...'
            }
            className="flex-1 w-full bg-transparent resize-none focus:outline-none text-sm leading-relaxed text-[#171B1C] dark:text-[#F2EFE8] placeholder:text-[#5C5447]/50 dark:placeholder:text-[#B5AEA0]/40 overflow-y-auto custom-scrollbar"
          />
          <div className="pt-3 mt-2 flex items-center justify-between text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
            <span>{sourceText.split('\n').filter((l) => l.trim()).length} lines</span>
            <span>{sourceText.length} chars</span>
          </div>
        </div>

        {/* Right: Operational Output */}
        <div className="lg:col-span-7 flex flex-col rounded-2xl p-5 min-h-[340px] relative">
          {isLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#F2EFE8]/95 dark:bg-[#171B1C]/95 backdrop-blur-sm z-10 rounded-2xl">
              <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-2 border-[#896A39] dark:border-[#DDBB82] border-t-transparent rounded-full animate-spin" />
                <span className="text-xs font-medium text-[#896A39] dark:text-[#DDBB82]">
                  Running regional localization &amp; strategy checks...
                </span>
              </div>
            </div>
          )}

          {/* Empty State */}
          {!isLoading &&
            ((activeTab === 'single' && !translationResult) ||
              (activeTab === 'batch' && batchResults.length === 0) ||
              (activeTab === 'rollout' && !strategyResult)) && (
              <div className="flex-1 flex flex-col items-center justify-center text-center max-w-md mx-auto py-12">
                <div className="w-11 h-11 rounded-xl text-[#896A39] dark:text-[#DDBB82] flex items-center justify-center mb-3">
                  {activeTab === 'rollout' ? <Layers className="w-5 h-5" /> : <TranslateIcon className="w-5 h-5" />}
                </div>
                <h3 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                  {activeTab === 'rollout'
                    ? 'Multi-Market Localization & Strategy Brief'
                    : activeTab === 'batch'
                      ? 'Batch Operational String Processing'
                      : 'Culturally Grounded Localization'}
                </h3>
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-1.5 leading-relaxed">
                  {activeTab === 'rollout'
                    ? 'Generate adapted copy across multiple African dialects alongside channel cadence, stakeholder etiquette, and regulatory risk mitigations.'
                    : 'Localize with regional dialect precision, glossary lock enforcement, linguistic DNA analysis, and back-translation verification.'}
                </p>
              </div>
            )}

          {/* Single Asset Result */}
          {activeTab === 'single' && translationResult && (
            <div className="space-y-5 overflow-y-auto custom-scrollbar pr-1">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                <div className="flex items-center gap-2 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  <span className="font-semibold text-[#896A39] dark:text-[#DDBB82]">Localized Output</span>
                  <span aria-hidden="true">·</span>
                  <span>{targetRegion}</span>
                  <span aria-hidden="true">·</span>
                  <span>{assetType}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy('main', translationResult.culturallyAwareTranslation)}
                    className="px-2.5 py-1 rounded-lg text-xs text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] flex items-center gap-1 whitespace-nowrap"
                  >
                    {copiedStates['main'] ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedStates['main'] ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="text-base leading-relaxed text-[#171B1C] dark:text-[#F2EFE8] font-medium">
                <MarkdownRenderer content={translationResult.culturallyAwareTranslation} />
              </div>

              {translationResult.pronunciation && (
                <div className="text-xs font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] px-3 py-2 rounded-lg">
                  <span className="text-[#896A39] dark:text-[#DDBB82] font-semibold">Pronunciation: </span>
                  {translationResult.pronunciation}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                <div className="space-y-1.5">
                  <h4 className="text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Literal Reference</h4>
                  <div className="text-xs text-[#5C5447] dark:text-[#B5AEA0] italic">
                    <MarkdownRenderer content={translationResult.directTranslation} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <h4 className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] flex items-center gap-1.5">
                    <InfoIcon className="w-3.5 h-3.5" />
                    <span>Cultural &amp; QA Verification</span>
                  </h4>
                  <div className="text-xs text-[#171B1C]/85 dark:text-[#F2EFE8]/85 leading-relaxed">
                    <MarkdownRenderer content={translationResult.explanation} />
                  </div>
                </div>
              </div>

              {translationResult.linguisticAnalysis && <LinguisticDeepDive analysis={translationResult.linguisticAnalysis} />}

              {translationResult.authenticityEvaluation && (
                <AuthenticityAuditPanel
                  report={translationResult.authenticityEvaluation}
                  copied={Boolean(copiedStates['auth-single'])}
                  onCopyUrl={(url) => handleCopy('auth-single', url)}
                />
              )}
            </div>
          )}

          {/* Multi-Market Strategy & Rollout Result */}
          {activeTab === 'rollout' && strategyResult && (
            <div className="space-y-6 overflow-y-auto custom-scrollbar pr-1">
              <div className="space-y-3 pb-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Executive Localization Strategy Brief</span>
                  </h3>
                  <span className="text-xs font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                    {strategyResult.marketVariants.length} target markets
                  </span>
                </div>
                <p className="text-sm text-[#171B1C] dark:text-[#F2EFE8] leading-relaxed">
                  {strategyResult.strategyBrief.executiveFraming}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-2">
                  <div>
                    <span className="font-semibold text-[#5C5447] dark:text-[#B5AEA0] block mb-1">Stakeholder Hierarchy</span>
                    <p className="text-[#171B1C]/85 dark:text-[#F2EFE8]/85 leading-relaxed">
                      {strategyResult.strategyBrief.stakeholderHierarchyNotes}
                    </p>
                  </div>
                  <div>
                    <span className="font-semibold text-[#5C5447] dark:text-[#B5AEA0] block mb-1">Launch Readiness</span>
                    <p className="text-[#171B1C]/85 dark:text-[#F2EFE8]/85 leading-relaxed">
                      {strategyResult.strategyBrief.launchReadinessSummary}
                    </p>
                  </div>
                </div>
              </div>

              {/* Channel Cadence */}
              {strategyResult.strategyBrief.channelCadence?.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Distribution Channel Cadence</h4>
                  <div className="rounded-xl">
                    {strategyResult.strategyBrief.channelCadence.map((c, idx) => (
                      <div key={idx} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5">
                          <span className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">{c.channel}</span>
                          <p className="text-[#5C5447] dark:text-[#B5AEA0]">{c.recommendation}</p>
                        </div>
                        <span className="font-mono-tabular text-[#896A39] dark:text-[#DDBB82] shrink-0">{c.timing}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Cultural & Regulatory Risk Matrix */}
              {strategyResult.strategyBrief.culturalAndRegulatoryRisks?.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Cultural &amp; Regulatory Risk Matrix</h4>
                  <div className="overflow-x-auto rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[#5C5447] dark:text-[#B5AEA0]">
                        <tr>
                          <th className="p-2.5 font-semibold">Severity</th>
                          <th className="p-2.5 font-semibold">Market</th>
                          <th className="p-2.5 font-semibold">Risk</th>
                          <th className="p-2.5 font-semibold">Mitigation</th>
                        </tr>
                      </thead>
                      <tbody className="">
                        {strategyResult.strategyBrief.culturalAndRegulatoryRisks.map((r, i) => (
                          <tr key={i}>
                            <td
                              className={`p-2.5 font-semibold whitespace-nowrap ${
                                r.severity === 'High'
                                  ? 'text-red-600 dark:text-red-400'
                                  : r.severity === 'Medium'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {r.severity}
                            </td>
                            <td className="p-2.5 font-medium text-[#171B1C] dark:text-[#F2EFE8] whitespace-nowrap">{r.market}</td>
                            <td className="p-2.5 text-[#5C5447] dark:text-[#B5AEA0]">{r.risk}</td>
                            <td className="p-2.5 text-[#171B1C] dark:text-[#F2EFE8]">{r.mitigation}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Market Variants */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Market Localization Matrix</h4>
                {strategyResult.marketVariants.map((variant, idx) => (
                  <div key={idx} className="p-4 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#896A39] dark:text-[#DDBB82]">{variant.targetLang}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#5C5447] dark:text-[#B5AEA0]">{variant.targetRegion}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                          Glossary: {variant.glossaryCompliance}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopy(`var-${idx}`, variant.localizedCopy)}
                          className="text-xs text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] flex items-center gap-1 whitespace-nowrap"
                        >
                          {copiedStates[`var-${idx}`] ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>Copy</span>
                        </button>
                      </div>
                    </div>

                    <p className="text-sm font-medium text-[#171B1C] dark:text-[#F2EFE8] leading-relaxed">
                      {variant.localizedCopy}
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 text-xs">
                      <div>
                        <span className="text-[#5C5447] dark:text-[#B5AEA0] font-semibold block mb-0.5">Back-Translation QA</span>
                        <p className="text-[#5C5447] dark:text-[#B5AEA0] italic">{variant.literalBackTranslation}</p>
                      </div>
                      <div>
                        <span className="text-[#5C5447] dark:text-[#B5AEA0] font-semibold block mb-0.5">Cultural Rationale</span>
                        <p className="text-[#171B1C]/85 dark:text-[#F2EFE8]/85">{variant.culturalRationale}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {strategyResult.authenticityEvaluation && (
                <AuthenticityAuditPanel
                  report={strategyResult.authenticityEvaluation}
                  copied={Boolean(copiedStates['auth-rollout'])}
                  onCopyUrl={(url) => handleCopy('auth-rollout', url)}
                />
              )}
            </div>
          )}

          {/* Batch Results Table */}
          {activeTab === 'batch' && batchResults.length > 0 && (
            <div className="space-y-3 overflow-y-auto custom-scrollbar pr-1">
              <div className="flex items-center justify-between text-xs pb-2">
                <span className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                  Localized String Queue ({batchResults.length} items)
                </span>
                <span className="text-[#5C5447] dark:text-[#B5AEA0] font-mono-tabular">
                  {targetLang} · {targetRegion}
                </span>
              </div>
              {batchAuthenticity && (
                <AuthenticityAuditPanel
                  report={batchAuthenticity}
                  copied={Boolean(copiedStates['auth-batch'])}
                  onCopyUrl={(url) => handleCopy('auth-batch', url)}
                />
              )}
              {batchResults.map((item, idx) => (
                <div key={idx} className="p-3.5 rounded-xl space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] block">
                        #{idx + 1} · {item.original}
                      </span>
                      <p className="text-sm font-medium text-[#896A39] dark:text-[#DDBB82] mt-1">
                        {item.culturallyAwareTranslation}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(`batch-${idx}`, item.culturallyAwareTranslation)}
                      className="p-1.5 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] shrink-0"
                    >
                      {copiedStates[`batch-${idx}`] ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <div className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                    <strong className="text-[#171B1C] dark:text-[#F2EFE8]">Note:</strong> {item.explanation}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Studio;