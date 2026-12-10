import React, { useState, useMemo } from 'react';
import { Bolt, Check, Download, Search, Calculator, ArrowUpRight } from 'lucide-react';
import { AFRITRANSLATE_MODELS, ADD_ONS } from '../constants';
import type { TokenTransaction, TokenWallet, UserPlan } from '../types';

interface PricingProps {
  wallet: TokenWallet | null;
  transactions: TokenTransaction[];
  onChoosePacks: (packs: number) => void;
  onContactSales: () => void;
  currentUserPlan: UserPlan;
}

type LedgerFilter = 'all' | 'topup' | 'usage' | 'monthly_grant';
type EstimatorMode =
  | 'translate'
  | 'batch'
  | 'strategy'
  | 'doc'
  | 'contractGen'
  | 'contractLoc'
  | 'researchPipeline'
  | 'meeting';

const ESTIMATOR_OPERATIONS: { id: EstimatorMode; label: string; unitLabel: string; min: number; max: number; step: number; defaultVal: number }[] = [
  { id: 'translate', label: 'Localization Studio (Single)', unitLabel: 'Characters', min: 50, max: 6000, step: 150, defaultVal: 450 },
  { id: 'batch', label: 'Batch Translation Rows', unitLabel: 'Rows', min: 1, max: 40, step: 1, defaultVal: 5 },
  { id: 'strategy', label: 'Multi-Market Strategy Rollout', unitLabel: 'Target Markets', min: 1, max: 6, step: 1, defaultVal: 3 },
  { id: 'contractGen', label: 'Contract Generation (54 Jurisdictions)', unitLabel: 'Clauses & Scope', min: 4, max: 20, step: 1, defaultVal: 8 },
  { id: 'contractLoc', label: 'Contract Legal Localization', unitLabel: 'Contract Characters', min: 500, max: 12000, step: 500, defaultVal: 2500 },
  { id: 'doc', label: 'Document Analyzer', unitLabel: 'Document KB', min: 5, max: 800, step: 15, defaultVal: 60 },
  { id: 'researchPipeline', label: '7-Stage Research Pipeline', unitLabel: 'Seed URLs', min: 0, max: 8, step: 1, defaultVal: 2 },
  { id: 'meeting', label: 'Meeting Insights & Live Agent', unitLabel: 'Minutes', min: 5, max: 180, step: 5, defaultVal: 45 },
];

function computeEstimatedCost(mode: EstimatorMode, val: number): number {
  switch (mode) {
    case 'translate':
      return Math.max(3, 3 + Math.floor(val / 800));
    case 'batch':
      return Math.max(3, val * 3);
    case 'strategy':
      return Math.max(3, 4 + val * 2);
    case 'contractGen':
      return Math.max(3, 3 + Math.floor(val / 4));
    case 'contractLoc':
      return Math.max(3, 3 + Math.floor(val / 1000));
    case 'doc':
      return Math.max(3, 4 + Math.floor(val / 25));
    case 'researchPipeline':
      return Math.max(12, 12 + Math.min(8, Math.max(0, val)) * 2);
    case 'meeting':
      return 0;
  }
}

function escapeCsvCell(val: string | number) {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const Pricing: React.FC<PricingProps> = ({
  wallet,
  transactions,
  onChoosePacks,
  onContactSales,
  currentUserPlan,
}) => {
  const [selectedPacks, setSelectedPacks] = useState(5);
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');

  // Cost estimator state
  const [estMode, setEstMode] = useState<EstimatorMode>('translate');
  const [estVal, setEstVal] = useState<number>(450);

  const enterpriseModel = AFRITRANSLATE_MODELS.find((m) => m.name === 'Entreprise');
  const standardModels = AFRITRANSLATE_MODELS.filter((m) => m.name !== 'Entreprise');

  const available = wallet?.availableTokens ?? 1000;
  const freeRem = wallet?.monthlyFreeRemaining ?? 1000;
  const freeTotal = wallet?.monthlyFreeAllowance ?? 1000;
  const purchased = wallet?.purchasedTokens ?? 0;
  const totalConsumed = wallet?.totalTokensConsumed ?? 0;
  const totalRequests = wallet?.totalRequests ?? 0;
  const freePct = Math.min(100, Math.round((freeRem / Math.max(1, freeTotal)) * 100));

  const daysUntilReset = useMemo(() => {
    const now = new Date();
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return Math.max(1, Math.ceil((nextMonth.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
  }, []);

  const currentEstimatorSpec = useMemo(
    () => ESTIMATOR_OPERATIONS.find((o) => o.id === estMode) || ESTIMATOR_OPERATIONS[0],
    [estMode]
  );
  const estimatedTokens = useMemo(() => computeEstimatedCost(estMode, estVal), [estMode, estVal]);

  const filteredTransactions = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (ledgerFilter !== 'all' && tx.kind !== ledgerFilter) return false;
      if (!q) return true;
      return (
        tx.description.toLowerCase().includes(q) ||
        tx.provider.toLowerCase().includes(q) ||
        tx.kind.toLowerCase().includes(q)
      );
    });
  }, [transactions, ledgerFilter, ledgerSearch]);

  const handleExportLedgerCsv = () => {
    const header = ['Timestamp', 'Kind', 'Provider', 'Tokens Delta', 'Amount USD', 'Description'].join(',');
    const rows = filteredTransactions.map((tx) =>
      [
        escapeCsvCell(tx.createdAt),
        escapeCsvCell(tx.kind),
        escapeCsvCell(tx.provider),
        escapeCsvCell(tx.tokensDelta),
        escapeCsvCell((tx.amountUsdCents / 100).toFixed(2)),
        escapeCsvCell(tx.description),
      ].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olho-token-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="animate-fade-in text-[#171B1C] dark:text-[#F2EFE8] max-w-6xl mx-auto py-4 px-4 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5">
        <div>
          <h1 className="font-brand text-2xl md:text-3xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">
            Tokens &amp; Billing
          </h1>
          <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0] mt-1 max-w-2xl">
            Free forever with 1,000 monthly tokens and zero-token Meeting Insights. Top up anytime at $0.89 USD per 100 non-expiring tokens.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onChoosePacks(selectedPacks)}
          className="px-4 py-2.5 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Bolt className="w-3.5 h-3.5" />
          <span>Buy {(selectedPacks * 100).toLocaleString()} Tokens (${(selectedPacks * 0.89).toFixed(2)})</span>
        </button>
      </div>

      {/* 4-Column Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl">
          <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Total Available Balance</p>
          <p className="text-2xl font-bold font-mono-tabular text-[#896A39] dark:text-[#DDBB82] mt-1">
            {available.toLocaleString()} <span className="text-xs font-normal text-[#5C5447] dark:text-[#B5AEA0]">tokens</span>
          </p>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1">
            Meeting Insights · 0 tokens forever
          </p>
        </div>

        <div className="p-5 rounded-xl space-y-2">
          <div className="flex justify-between items-center text-xs">
            <span className="text-[#5C5447] dark:text-[#B5AEA0]">Monthly Free Allowance</span>
            <span className="font-mono-tabular text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">Resets in {daysUntilReset}d</span>
          </div>
          <p className="text-2xl font-bold font-mono-tabular">
            {freeRem.toLocaleString()} <span className="text-xs font-normal text-[#5C5447] dark:text-[#B5AEA0]">/ {freeTotal.toLocaleString()}</span>
          </p>
          <div className="h-1.5 rounded-full bg-[#171B1C]/10 dark:bg-[#F2EFE8]/10 overflow-hidden">
            <div className="h-full bg-[#896A39] dark:bg-[#C9A66B] transition-all duration-300" style={{ width: `${freePct}%` }} />
          </div>
        </div>

        <div className="p-5 rounded-xl">
          <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Purchased Reserve</p>
          <p className="text-2xl font-bold font-mono-tabular mt-1">
            {purchased.toLocaleString()} <span className="text-xs font-normal text-[#5C5447] dark:text-[#B5AEA0]">tokens</span>
          </p>
          <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-1">Non-expiring · Consumed after free quota</p>
        </div>

        <div className="p-5 rounded-xl">
          <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Lifetime Activity</p>
          <p className="text-2xl font-bold font-mono-tabular mt-1">
            {totalConsumed.toLocaleString()} <span className="text-xs font-normal text-[#5C5447] dark:text-[#B5AEA0]">used</span>
          </p>
          <p className="text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] mt-1">
            Across {totalRequests.toLocaleString()} metered requests
          </p>
        </div>
      </div>

      {/* Interactive Top-Up Builder + Estimator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Top-Up Configurator */}
        <div className="lg:col-span-7 p-6 rounded-xl flex flex-col justify-between space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <h2 className="font-brand text-base font-bold">Instant Token Top-Up</h2>
              <span className="text-xs font-mono-tabular font-semibold text-[#896A39] dark:text-[#DDBB82]">
                $0.89 USD / 100 tokens
              </span>
            </div>
            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
              Select a bundle or custom pack count. Verified checkout credits your balance immediately via Stripe Card or PayPal.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              { packs: 1, label: '100 tokens' },
              { packs: 5, label: '500 tokens' },
              { packs: 10, label: '1,000 tokens' },
              { packs: 25, label: '2,500 tokens' },
            ].map((b) => (
              <button
                key={b.packs}
                type="button"
                onClick={() => setSelectedPacks(b.packs)}
                className={`p-3 rounded-xl text-left transition-colors ${
                  selectedPacks === b.packs
                    ? 'text-[#896A39] dark:text-[#DDBB82]'
                    : 'text-[#171B1C] dark:text-[#F2EFE8] hover:text-[#896A39] dark:hover:text-[#DDBB82]'
                }`}
              >
                <p className="text-xs font-bold font-mono-tabular">{b.label}</p>
                <p className="text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                  ${(b.packs * 0.89).toFixed(2)} USD
                </p>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3">
            <div className="flex items-center gap-2.5">
              <label className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Custom Packs (×100):</label>
              <input
                type="number"
                min={1}
                max={500}
                value={selectedPacks}
                onChange={(e) => setSelectedPacks(Math.min(500, Math.max(1, Number(e.target.value) || 1)))}
                className="w-20 px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular"
              />
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">Total Due</p>
                <p className="text-lg font-bold font-mono-tabular">${(selectedPacks * 0.89).toFixed(2)} USD</p>
              </div>
              <button
                type="button"
                onClick={() => onChoosePacks(selectedPacks)}
                className="px-4 py-2.5 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Proceed to Checkout</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Real-Time Request Cost Estimator */}
        <div className="lg:col-span-5 p-6 rounded-xl flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-brand text-base font-bold flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
              <span>Token Cost Estimator</span>
            </h2>
            <span className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">3+ tokens/req</span>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">Tool / Operation</label>
              <select
                value={estMode}
                onChange={(e) => {
                  const next = e.target.value as EstimatorMode;
                  setEstMode(next);
                  const found = ESTIMATOR_OPERATIONS.find((o) => o.id === next);
                  if (found) setEstVal(found.defaultVal);
                }}
                className="w-full px-3 py-2 rounded-lg text-xs outline-none"
              >
                {ESTIMATOR_OPERATIONS.map((op) => (
                  <option key={op.id} value={op.id} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                    {op.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[#5C5447] dark:text-[#B5AEA0]">{currentEstimatorSpec.unitLabel}</span>
                <span className="font-mono-tabular font-semibold">{estVal.toLocaleString()}</span>
              </div>
              <input
                type="range"
                min={currentEstimatorSpec.min}
                max={currentEstimatorSpec.max}
                step={currentEstimatorSpec.step}
                value={estVal}
                onChange={(e) => setEstVal(Number(e.target.value))}
                className="w-full accent-[#896A39] dark:accent-[#C9A66B]"
              />
            </div>
          </div>

          <div className="pt-3 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">Estimated Charge</p>
              <p className="text-xl font-bold font-mono-tabular text-[#896A39] dark:text-[#DDBB82]">
                {estimatedTokens === 0 ? '0 tokens (Free)' : `${estimatedTokens} tokens`}
              </p>
            </div>
            <div className="text-right text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
              {estimatedTokens === 0 ? (
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Unlimited</span>
              ) : (
                <span>
                  ~{Math.floor(available / estimatedTokens).toLocaleString()} runs left in balance
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Tier Comparison + Quick Add-On Packs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
        {standardModels.map((model) => {
          const isFreeTier = model.name === 'Free Forever';
          return (
            <div
              key={model.name}
              className={`p-6 rounded-xl flex flex-col ${
                model.isFeatured
                  ? ''
                  : ''
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <h3 className="font-brand text-base font-bold">{model.name}</h3>
                <span
                  className={`text-[11px] font-semibold ${
                    isFreeTier ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#896A39] dark:text-[#DDBB82]'
                  }`}
                >
                  {isFreeTier ? 'Included' : 'Non-Expiring'}
                </span>
              </div>
              <p className="text-xl font-bold font-mono-tabular my-2">{model.price}</p>
              <ul className="space-y-2 text-xs text-[#171B1C]/85 dark:text-[#F2EFE8]/85 mb-6 flex-grow mt-2">
                {model.features?.map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-[#896A39] dark:text-[#DDBB82] shrink-0 mt-0.5" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              {isFreeTier ? (
                <div className="w-full py-2 text-center text-xs font-semibold rounded-lg text-[#5C5447] dark:text-[#B5AEA0]">
                  Active · {freeRem.toLocaleString()} left this month
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onChoosePacks(selectedPacks)}
                  className="w-full py-2 text-xs font-semibold rounded-lg bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-colors"
                >
                  Top Up at $0.89 / 100
                </button>
              )}
            </div>
          );
        })}

        {enterpriseModel && (
          <div className="p-6 rounded-xl flex flex-col">
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-brand text-base font-bold">Enterprise Volume</h3>
              <span className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">
                {currentUserPlan === 'Entreprise' ? 'Active' : 'Custom SLA'}
              </span>
            </div>
            <p className="text-xl font-bold font-mono-tabular my-2">{enterpriseModel.price}</p>
            <ul className="space-y-2 text-xs text-[#171B1C]/85 dark:text-[#F2EFE8]/85 mb-6 flex-grow mt-2">
              {enterpriseModel.features?.map((feature) => (
                <li key={feature} className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#896A39] dark:text-[#DDBB82] shrink-0 mt-0.5" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={onContactSales}
              disabled={currentUserPlan === 'Entreprise'}
              className="w-full py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {currentUserPlan === 'Entreprise' ? 'Enterprise Active' : 'Request Enterprise Invoice'}
            </button>
          </div>
        )}
      </div>

      {/* Quick Packs Row */}
      <div>
        <h2 className="font-brand text-base font-bold mb-3">Quick Pack Shortcuts</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {ADD_ONS.map((addon, idx) => {
            const packCount = idx === 0 ? 1 : idx === 1 ? 5 : 10;
            return (
              <div
                key={addon.name}
                className="p-4 rounded-xl flex items-center justify-between gap-4"
              >
                <div>
                  <h4 className="font-semibold text-sm">{addon.name}</h4>
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">{addon.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onChoosePacks(packCount)}
                  className="px-3.5 py-2 rounded-lg hover:bg-[#896A39] dark:hover:bg-[#C9A66B] hover:text-[#F2EFE8] dark:hover:text-[#171B1C] text-xs font-mono-tabular font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  {addon.price}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filterable Token Audit Ledger */}
      <div className="rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-brand text-base font-bold">Token Audit Ledger</h2>
            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
              Server-verified debits, monthly grants, and Stripe / PayPal top-up credits.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'usage', label: 'Usage' },
                  { id: 'topup', label: 'Top-Ups' },
                  { id: 'monthly_grant', label: 'Monthly Grants' },
                ] as { id: LedgerFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLedgerFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    ledgerFilter === tab.id
                      ? 'text-[#896A39] dark:text-[#DDBB82] font-semibold'
                      : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5C5447] dark:text-[#B5AEA0]" />
              <input
                type="text"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Search ledger..."
                className="pl-8 pr-3 py-1.5 rounded-lg text-xs outline-none w-44"
              />
            </div>

            <button
              type="button"
              onClick={handleExportLedgerCsv}
              disabled={filteredTransactions.length === 0}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="py-10 text-center rounded-xl text-xs text-[#5C5447] dark:text-[#B5AEA0]">
            No ledger transactions match the selected filter.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="text-[#5C5447] dark:text-[#B5AEA0]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Description</th>
                  <th className="py-2.5 px-4 font-semibold">Category</th>
                  <th className="py-2.5 px-4 font-semibold">Source</th>
                  <th className="py-2.5 px-4 font-semibold">Timestamp</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Tokens</th>
                </tr>
              </thead>
              <tbody className="">
                {filteredTransactions.slice(0, 50).map((tx) => (
                  <tr key={tx.id} className="">
                    <td className="py-2.5 px-4 font-medium">{tx.description}</td>
                    <td className="py-2.5 px-4 text-[#5C5447] dark:text-[#B5AEA0]">
                      {tx.kind === 'topup' ? 'Purchase' : tx.kind === 'monthly_grant' ? 'Monthly Allowance' : 'AI Usage'}
                    </td>
                    <td className="py-2.5 px-4 font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] uppercase text-[11px]">
                      {tx.provider}
                    </td>
                    <td className="py-2.5 px-4 font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                      {new Date(tx.createdAt).toLocaleString()}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono-tabular font-semibold ${
                        tx.tokensDelta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#171B1C] dark:text-[#F2EFE8]'
                      }`}
                    >
                      {tx.tokensDelta >= 0 ? `+${tx.tokensDelta.toLocaleString()}` : tx.tokensDelta.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default Pricing;
