import React, { useState, useEffect } from 'react';
import { Download, SlidersHorizontal, ShieldAlert } from 'lucide-react';
import { CheckIcon, BoltIcon } from './Icons';

interface DecisionScorerProps {
  initialInput?: string;
}

interface PresetScenario {
  id: string;
  label: string;
  input: string;
  noulInstructions: string;
  noulTrue: string;
  noulFalse: string;
  choiceInstructions: string;
  choiceOptions: Record<string, string>;
  scoreInstructions: string;
  scoreRubric: string[];
  sampleBatch: string[];
}

interface BatchResultRow {
  id: string;
  label: string;
  input: string;
  answers?: Record<string, any>;
  error?: string;
}

const PRESETS: PresetScenario[] = [
  {
    id: 'campaign',
    label: 'Campaign Launch',
    input:
      'Subject: Q4 Enterprise Mobile Money Expansion in Lagos & Nairobi.\n\nHello Partners,\nWe are launching instant cross-border Naira and Kenyan Shilling settlements with zero transfer fees for SMEs this Monday. Our local support desks in Victoria Island and Westlands are ready 24/7. Please confirm compliance sign-off before 5 PM WAT.',
    noulInstructions: 'Determine if this message requires legal or regulatory compliance review before distribution.',
    noulTrue: 'Mentions financial settlement launches, fee waivers, or binding launch deadlines.',
    noulFalse: 'Routine internal update with no financial claims or regulatory exposure.',
    choiceInstructions: 'Route this communication to the most appropriate regional operations desk.',
    choiceOptions: {
      west_africa: 'Nigeria, Ghana, and Francophone West Africa enterprise and fintech rollout',
      east_africa: 'Kenya, Tanzania, Uganda, and Rwanda mobile money operations',
      cross_regional: 'Spans multiple African sub-regions requiring joint West & East coordination',
      global_hq: 'Non-regional global corporate announcement',
    },
    scoreInstructions: 'Rate communication clarity, regional specificity, and actionability from 0 to 4.',
    scoreRubric: [
      '0 - Unclear, missing region, timeline, or purpose',
      '1 - Vague message needing major revision',
      '2 - Understandable draft but lacks regional precision',
      '3 - Clear regional context and explicit call to action',
      '4 - Executive-ready with exact locations, currency scope, and deadline',
    ],
    sampleBatch: [
      'Launching zero-fee M-Pesa B2B collections across Mombasa and Kisumu starting Tuesday.',
      'Internal team lunch scheduled in Accra office at 1 PM Friday.',
      'Pan-African CBN and CBK cross-border clearing notice: submit KYC packets before Q1.',
    ],
  },
  {
    id: 'support',
    label: 'Escalation Triage',
    input:
      'Our logistics API webhook started returning 502 errors for Dakar shipments two hours ago, blocking 40 customs clearance manifests at the port. We need immediate engineering support on our Francophone SLA line.',
    noulInstructions: 'Assess whether this report indicates a high-severity production outage impacting live operations.',
    noulTrue: 'Production outage blocking active shipments, payments, or customer workflows.',
    noulFalse: 'General inquiry, feature request, or non-blocking minor bug.',
    choiceInstructions: 'Assign the ticket to the single best-fit queue.',
    choiceOptions: {
      p1_incident: 'Urgent production infrastructure failure affecting active transactions',
      francophone_support: 'Regional customer onboarding or account assistance in French',
      billing_ops: 'Invoicing, pricing, or payment reconciliation inquiry',
      product_feedback: 'Enhancement suggestion or roadmap request',
    },
    scoreInstructions: 'Score operational urgency from 0 (low) to 4 (critical).',
    scoreRubric: [
      '0 - Informational note, no urgency',
      '1 - Low priority, standard queue',
      '2 - Moderate impact on single non-critical workflow',
      '3 - High impact degrading business operations',
      '4 - Critical blockage halting active commercial volume',
    ],
    sampleBatch: [
      'Checkout payouts in Abidjan are timing out with HTTP 504 for all merchants.',
      'Can we add Amharic invoice export to next quarter roadmap?',
      'Duplicate VAT line item on our March Nairobi enterprise statement.',
    ],
  },
  {
    id: 'localization_qa',
    label: 'Localization QA Gate',
    input:
      'Habari Mkurugenzi, tunaomba radhi kwa ucheleweshaji wa malipo ya M-Pesa leo asubuhi. Timu yetu ya Nairobi inashughulikia uthibitisho ndani ya dakika 30.',
    noulInstructions: 'Does this localized customer notice preserve appropriate executive respect and clear SLA commitment?',
    noulTrue: 'Uses respectful regional honorifics, natural phrasing, and concrete resolution timeframe.',
    noulFalse: 'Abrupt literal phrasing, missing apology/respect register, or vague timeline.',
    choiceInstructions: 'Classify the localization release gate disposition.',
    choiceOptions: {
      approve_release: 'Culturally fluent and ready for immediate production dispatch',
      minor_copy_edit: 'Understandable but needs regional tone or terminology refinement',
      cultural_escalation: 'Risk of offending local hierarchy or miscommunicating compliance terms',
    },
    scoreInstructions: 'Score cultural fluency and brand alignment from 0 to 4.',
    scoreRubric: [
      '0 - Unusable machine-literal translation',
      '1 - Major register or semantic mismatch',
      '2 - Acceptable literal meaning, stiff regional cadence',
      '3 - Natural regional register with minor polish needed',
      '4 - Native-grade cultural alignment and operational precision',
    ],
    sampleBatch: [
      'Ẹ kú iṣẹ́ Olùdarí, a ti fi ìwé àdéhùn ránṣẹ́ sí àdírẹ́sì yín ní Èkó.',
      'Pay now or account closed immediately.',
      'Bonjour cher partenaire, votre dossier OHADA est validé pour le corridor Dakar-Bamako.',
    ],
  },
  {
    id: 'contract_risk',
    label: 'Contract Risk Gate',
    input:
      'Vendor shall indemnify Client without cap for all indirect losses, and any dispute shall be arbitrated exclusively outside the contracting jurisdiction with 48-hour termination notice.',
    noulInstructions: 'Does this clause expose the organization to uncapped liability or asymmetric termination risk?',
    noulTrue: 'Contains uncapped indemnity, consequential damages waiver asymmetry, or abrupt termination.',
    noulFalse: 'Balanced commercial liability cap and mutual notice terms.',
    choiceInstructions: 'Route the contract clause to the right governance reviewer.',
    choiceOptions: {
      general_counsel: 'Uncapped liability, governing law, or dispute jurisdiction exposure',
      finance_tax: 'Withholding tax, FX settlement, or payment term discrepancy',
      standard_ops: 'Standard commercial SLA with no elevated legal risk',
    },
    scoreInstructions: 'Rate legal exposure severity from 0 (benign) to 4 (high exposure).',
    scoreRubric: [
      '0 - Standard low-risk boilerplate',
      '1 - Minor clarification recommended',
      '2 - Moderate operational risk needing commercial sign-off',
      '3 - Significant indemnity or compliance mismatch',
      '4 - Critical uncapped exposure requiring General Counsel block',
    ],
    sampleBatch: [
      'Liability limited to 12 months of fees paid; 30-day mutual cure period applies.',
      'All Naira settlements convert at spot CBN rate with 15% withholding deduction.',
      'Client waives all audit rights and accepts unilateral fee changes with 24h notice.',
    ],
  },
];

function escapeCsv(val: string) {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const DecisionScorer: React.FC<DecisionScorerProps> = ({ initialInput = '' }) => {
  const [viewTab, setViewTab] = useState<'single' | 'batch'>('single');
  const [selectedPreset, setSelectedPreset] = useState<string>('campaign');
  const [inputText, setInputText] = useState(initialInput || PRESETS[0].input);
  const [batchText, setBatchText] = useState(PRESETS[0].sampleBatch.join('\n'));
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.7);

  const [noulInstructions, setNoulInstructions] = useState(PRESETS[0].noulInstructions);
  const [noulTrue, setNoulTrue] = useState(PRESETS[0].noulTrue);
  const [noulFalse, setNoulFalse] = useState(PRESETS[0].noulFalse);

  const [choiceInstructions, setChoiceInstructions] = useState(PRESETS[0].choiceInstructions);
  const [choiceOptionsText, setChoiceOptionsText] = useState(
    Object.entries(PRESETS[0].choiceOptions)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n')
  );

  const [scoreInstructions, setScoreInstructions] = useState(PRESETS[0].scoreInstructions);
  const [scoreRubricText, setScoreRubricText] = useState(PRESETS[0].scoreRubric.join('\n'));

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ answers: Record<string, any>; usage?: any } | null>(null);
  const [batchResults, setBatchResults] = useState<BatchResultRow[]>([]);

  useEffect(() => {
    if (initialInput && initialInput.trim()) {
      setInputText(initialInput);
      setViewTab('single');
    }
  }, [initialInput]);

  const loadPreset = (presetId: string) => {
    const p = PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setSelectedPreset(presetId);
    setInputText(p.input);
    setBatchText(p.sampleBatch.join('\n'));
    setNoulInstructions(p.noulInstructions);
    setNoulTrue(p.noulTrue);
    setNoulFalse(p.noulFalse);
    setChoiceInstructions(p.choiceInstructions);
    setChoiceOptionsText(
      Object.entries(p.choiceOptions)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n')
    );
    setScoreInstructions(p.scoreInstructions);
    setScoreRubricText(p.scoreRubric.join('\n'));
    setResult(null);
    setBatchResults([]);
    setError(null);
  };

  const buildQuestions = () => {
    const choiceCriteria: Record<string, string> = {};
    choiceOptionsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .forEach((line) => {
        const idx = line.indexOf(':');
        if (idx > 0) {
          const key = line.slice(0, idx).trim();
          const desc = line.slice(idx + 1).trim();
          if (key) choiceCriteria[key] = desc || key;
        } else {
          choiceCriteria[line] = line;
        }
      });

    const scoreCriteria = scoreRubricText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    if (Object.keys(choiceCriteria).length < 2) {
      throw new Error('Routing choice requires at least 2 options (one per line).');
    }
    if (scoreCriteria.length < 2) {
      throw new Error('Rubric scoring requires at least 2 discrete levels (one per line).');
    }

    return {
      binary_gate: {
        type: 'noul',
        instructions: noulInstructions.trim(),
        criteria: {
          true: noulTrue.trim(),
          false: noulFalse.trim(),
        },
      },
      routing_category: {
        type: 'choice',
        instructions: choiceInstructions.trim(),
        criteria: choiceCriteria,
      },
      rubric_rating: {
        type: 'score',
        instructions: scoreInstructions.trim(),
        criteria: scoreCriteria,
      },
    };
  };

  const handleEvaluate = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const questions = buildQuestions();
      if (viewTab === 'single') {
        const res = await fetch('/api/decisions/evaluate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ input: inputText, questions }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `Decision evaluation failed (${res.status}).`);
        setResult(data);
      } else {
        const lines = batchText.split('\n').map((l) => l.trim()).filter(Boolean);
        if (lines.length === 0) throw new Error('Enter at least one item in the batch triage queue.');
        const items = lines.map((line, i) => ({
          id: `item-${i + 1}`,
          label: `Row ${i + 1}`,
          input: line,
        }));
        const res = await fetch('/api/decisions/batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items, questions }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `Batch triage failed (${res.status}).`);
        setBatchResults(data.results || []);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to evaluate decision.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportBatchCsv = () => {
    if (batchResults.length === 0) return;
    const header = ['Row', 'Input', 'Binary Gate P(true)', 'Assigned Route', 'Route Confidence', 'SLA Disposition', 'Rubric Score'];
    const rows = batchResults.map((row) => {
      const b = row.answers?.binary_gate;
      const c = row.answers?.routing_category;
      const s = row.answers?.rubric_rating;
      const meetsSla = c?.confidence >= confidenceThreshold;
      return [
        escapeCsv(row.label),
        escapeCsv(row.input),
        b ? b.noul.toFixed(3) : row.error || 'Error',
        c ? c.choice : '-',
        c ? `${(c.confidence * 100).toFixed(1)}%` : '-',
        c ? (meetsSla ? 'Auto-Route' : 'Human Review') : 'Failed',
        s ? s.score.toFixed(2) : '-',
      ].join(',');
    });
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olho-decision-triage-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const binaryAnswer = result?.answers?.binary_gate;
  const choiceAnswer = result?.answers?.routing_category;
  const scoreAnswer = result?.answers?.rubric_rating;
  const choiceNeedsReview = choiceAnswer && choiceAnswer.confidence < confidenceThreshold;

  return (
    <div className="flex flex-col h-full animate-fade-in p-4 sm:p-6 max-w-6xl mx-auto w-full overflow-y-auto custom-scrollbar space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/10">
        <div>
          <h1 className="font-brand text-2xl font-bold text-[#0B1424] dark:text-[#F5F7FA] tracking-tight">
            Decision Scorer &amp; Operations Triage
          </h1>
          <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-1">
            Probability-calibrated binary compliance gates, routing triage, and rubric scoring for single items or batch operational queues
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04]">
            <button
              type="button"
              onClick={() => setViewTab('single')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                viewTab === 'single' ? 'bg-[#2563EB] dark:bg-[#397BFF] text-white' : 'text-[#475569] dark:text-[#A7B0C0]'
              }`}
            >
              Single Evaluation
            </button>
            <button
              type="button"
              onClick={() => setViewTab('batch')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                viewTab === 'batch' ? 'bg-[#2563EB] dark:bg-[#397BFF] text-white' : 'text-[#475569] dark:text-[#A7B0C0]'
              }`}
            >
              Batch Triage Queue
            </button>
          </div>
        </div>
      </div>

      {/* Playbook Presets & SLA Policy Strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] flex-wrap">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => loadPreset(p.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                selectedPreset === p.id
                  ? 'bg-[#2563EB] dark:bg-[#397BFF] text-white'
                  : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs text-[#475569] dark:text-[#A7B0C0]">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#4DE4E8]" />
          <span className="whitespace-nowrap">SLA Escalation Gate:</span>
          <input
            type="range"
            min={0.5}
            max={0.95}
            step={0.05}
            value={confidenceThreshold}
            onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
            className="w-24 accent-[#2563EB]"
          />
          <span className="font-mono-tabular font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
            {(confidenceThreshold * 100).toFixed(0)}%
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Input & Criteria */}
        <div className="lg:col-span-6 space-y-5">
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-3">
            <label className="block text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
              {viewTab === 'single' ? 'Input Content to Evaluate' : 'Batch Queue Rows (One record per line, up to 25)'}
            </label>
            {viewTab === 'single' ? (
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                rows={5}
                placeholder="Paste localized copy, customer escalation, or contract clause..."
                className="w-full p-3 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-sm text-[#0B1424] dark:text-[#F5F7FA] outline-none focus:ring-1 focus:ring-[#2563EB] resize-y"
              />
            ) : (
              <textarea
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                rows={6}
                placeholder="Paste one ticket, localized string, or clause per line..."
                className="w-full p-3 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs font-mono text-[#0B1424] dark:text-[#F5F7FA] outline-none focus:ring-1 focus:ring-[#2563EB] resize-y"
              />
            )}
          </div>

          <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                <span>01. Binary Yes/No Gate</span>
                <span className="font-mono-tabular text-[#475569] dark:text-[#A7B0C0]">noul</span>
              </div>
              <input
                type="text"
                value={noulInstructions}
                onChange={(e) => setNoulInstructions(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={noulTrue}
                  onChange={(e) => setNoulTrue(e.target.value)}
                  placeholder="Criteria for True"
                  className="px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
                />
                <input
                  type="text"
                  value={noulFalse}
                  onChange={(e) => setNoulFalse(e.target.value)}
                  placeholder="Criteria for False"
                  className="px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                <span>02. Routing Classification</span>
                <span className="font-mono-tabular text-[#475569] dark:text-[#A7B0C0]">choice</span>
              </div>
              <input
                type="text"
                value={choiceInstructions}
                onChange={(e) => setChoiceInstructions(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
              />
              <textarea
                value={choiceOptionsText}
                onChange={(e) => setChoiceOptionsText(e.target.value)}
                rows={4}
                placeholder="option_key: Description per line"
                className="w-full p-3 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs font-mono text-[#0B1424] dark:text-[#F5F7FA] outline-none"
              />
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                <span>03. Ordered Rubric Score</span>
                <span className="font-mono-tabular text-[#475569] dark:text-[#A7B0C0]">score</span>
              </div>
              <input
                type="text"
                value={scoreInstructions}
                onChange={(e) => setScoreInstructions(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
              />
              <textarea
                value={scoreRubricText}
                onChange={(e) => setScoreRubricText(e.target.value)}
                rows={4}
                placeholder="One level description per line (index 0, 1, 2...)"
                className="w-full p-3 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs font-mono text-[#0B1424] dark:text-[#F5F7FA] outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleEvaluate}
              disabled={isLoading || (viewTab === 'single' ? !inputText.trim() : !batchText.trim())}
              className="w-full py-3 px-4 rounded-xl bg-[#2563EB] dark:bg-[#397BFF] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50 flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <BoltIcon className="w-4 h-4" />
              {isLoading
                ? 'Evaluating Probabilities...'
                : viewTab === 'batch'
                  ? 'Run Batch Triage Queue'
                  : 'Run Decision Evaluation'}
            </button>

            {error && <p className="text-xs text-red-600 dark:text-red-400 bg-red-500/10 p-3 rounded-xl">{error}</p>}
          </div>
        </div>

        {/* Right: Calibrated Output */}
        <div className="lg:col-span-6 space-y-5">
          {viewTab === 'batch' ? (
            batchResults.length === 0 && !isLoading ? (
              <div className="p-8 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 text-center space-y-2">
                <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 dark:bg-[#397BFF]/15 text-[#2563EB] dark:text-[#4DE4E8] flex items-center justify-center mx-auto">
                  <CheckIcon className="w-5 h-5" />
                </div>
                <h2 className="text-sm font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Batch Operations Queue</h2>
                <p className="text-xs text-[#475569] dark:text-[#A7B0C0] leading-relaxed">
                  Evaluate multiple rows simultaneously against the same compliance gate, routing taxonomy, and SLA confidence threshold.
                </p>
              </div>
            ) : isLoading ? (
              <div className="p-8 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 flex flex-col items-center justify-center gap-3">
                <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
                <span className="text-xs text-[#475569] dark:text-[#A7B0C0]">Evaluating batch triage queue...</span>
              </div>
            ) : (
              <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                    Triage Results ({batchResults.length} rows)
                  </span>
                  <button
                    type="button"
                    onClick={handleExportBatchCsv}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] hover:border-[#2563EB] flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" /> Export CSV
                  </button>
                </div>

                <div className="overflow-x-auto border border-slate-200 dark:border-white/10 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900/[0.03] dark:bg-white/[0.03] text-[#475569] dark:text-[#A7B0C0]">
                      <tr>
                        <th className="p-2.5 font-semibold">Item</th>
                        <th className="p-2.5 font-semibold">Gate P(true)</th>
                        <th className="p-2.5 font-semibold">Route</th>
                        <th className="p-2.5 font-semibold">SLA Status</th>
                        <th className="p-2.5 font-semibold text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                      {batchResults.map((row) => {
                        const b = row.answers?.binary_gate;
                        const c = row.answers?.routing_category;
                        const s = row.answers?.rubric_rating;
                        const autoRouted = c && c.confidence >= confidenceThreshold;
                        return (
                          <tr key={row.id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.02]">
                            <td className="p-2.5 max-w-[180px]">
                              <span className="font-medium text-[#0B1424] dark:text-[#F5F7FA] block truncate" title={row.input}>
                                {row.input}
                              </span>
                            </td>
                            <td className="p-2.5 font-mono-tabular text-[#0B1424] dark:text-[#F5F7FA]">
                              {b ? b.noul.toFixed(2) : row.error ? 'Err' : '-'}
                            </td>
                            <td className="p-2.5 font-mono text-[#2563EB] dark:text-[#4DE4E8]">
                              {c ? c.choice : '-'}
                            </td>
                            <td className="p-2.5 whitespace-nowrap">
                              {row.error ? (
                                <span className="text-red-500">Failed</span>
                              ) : autoRouted ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                  Auto ({(c.confidence * 100).toFixed(0)}%)
                                </span>
                              ) : (
                                <span className="text-amber-600 dark:text-amber-400 font-medium">
                                  Review ({c ? (c.confidence * 100).toFixed(0) : 0}%)
                                </span>
                              )}
                            </td>
                            <td className="p-2.5 text-right font-mono-tabular font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                              {s ? s.score.toFixed(2) : '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : !result && !isLoading ? (
            <div className="p-8 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 text-center space-y-2">
              <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 dark:bg-[#397BFF]/15 text-[#2563EB] dark:text-[#4DE4E8] flex items-center justify-center mx-auto">
                <CheckIcon className="w-5 h-5" />
              </div>
              <h2 className="text-sm font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Calibrated Decision Output</h2>
              <p className="text-xs text-[#475569] dark:text-[#A7B0C0] leading-relaxed">
                Run an evaluation to inspect probability-calibrated Yes/No gates, category routing distributions, SLA escalation flags, and expected rubric scores.
              </p>
            </div>
          ) : isLoading ? (
            <div className="p-8 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 flex flex-col items-center justify-center gap-3">
              <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
              <span className="text-xs text-[#475569] dark:text-[#A7B0C0]">Computing calibrated probabilities...</span>
            </div>
          ) : (
            <div className="space-y-4">
              {binaryAnswer && (
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Binary Decision</span>
                    <span className="text-xs font-mono-tabular text-[#475569] dark:text-[#A7B0C0]">
                      Confidence {(binaryAnswer.confidence * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">
                      {binaryAnswer.noul >= 0.5 ? 'Yes (True)' : 'No (False)'}
                    </span>
                    <span className="text-sm font-mono-tabular text-[#2563EB] dark:text-[#4DE4E8]">
                      P(true) = {binaryAnswer.noul.toFixed(3)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] dark:bg-[#397BFF] transition-all"
                      style={{ width: `${Math.round(binaryAnswer.noul * 100)}%` }}
                    />
                  </div>
                </div>
              )}

              {choiceAnswer && (
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Selected Route</span>
                    <span className="text-xs font-mono-tabular text-[#475569] dark:text-[#A7B0C0]">
                      Confidence {(choiceAnswer.confidence * 100).toFixed(1)}%
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="text-lg font-bold text-[#2563EB] dark:text-[#4DE4E8]">{choiceAnswer.choice}</div>
                    {choiceNeedsReview ? (
                      <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1 whitespace-nowrap">
                        <ShieldAlert className="w-3.5 h-3.5" /> Below {(confidenceThreshold * 100).toFixed(0)}% SLA — Human Review
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        SLA Auto-Routed
                      </span>
                    )}
                  </div>

                  {choiceAnswer.probabilities && (
                    <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
                      {Object.entries(choiceAnswer.probabilities)
                        .sort((a, b) => Number(b[1]) - Number(a[1]))
                        .map(([opt, prob]) => (
                          <div key={opt} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="font-mono text-[#0B1424] dark:text-[#F5F7FA]">{opt}</span>
                              <span className="font-mono-tabular text-[#475569] dark:text-[#A7B0C0]">
                                {(Number(prob) * 100).toFixed(1)}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                              <div
                                className="h-full bg-[#0891B2] dark:bg-[#4DE4E8]"
                                style={{ width: `${Math.round(Number(prob) * 100)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {scoreAnswer && (
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Expected Rubric Score</span>
                    <span className="text-xs font-mono-tabular text-[#475569] dark:text-[#A7B0C0]">
                      Peak Confidence {(scoreAnswer.confidence * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="text-2xl font-bold font-mono-tabular text-[#0B1424] dark:text-[#F5F7FA]">
                    {scoreAnswer.score.toFixed(2)}
                    <span className="text-sm font-normal text-[#475569] dark:text-[#A7B0C0] ml-1.5">
                      / {Math.max(1, Object.keys(scoreAnswer.legend || {}).length - 1)}
                    </span>
                  </div>
                  {scoreAnswer.probabilities && (
                    <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
                      {Object.entries(scoreAnswer.probabilities).map(([lvl, prob]) => (
                        <div key={lvl} className="space-y-1">
                          <div className="flex justify-between text-xs gap-3">
                            <span className="text-[#475569] dark:text-[#A7B0C0] truncate">
                              {scoreAnswer.legend?.[lvl] || `Level ${lvl}`}
                            </span>
                            <span className="font-mono-tabular text-[#0B1424] dark:text-[#F5F7FA] shrink-0">
                              {(Number(prob) * 100).toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[#2563EB] dark:bg-[#397BFF]"
                              style={{ width: `${Math.round(Number(prob) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DecisionScorer;
