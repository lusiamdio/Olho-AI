import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
  FileSignature,
  Globe,
  Sparkles,
  Edit3,
  Languages,
  Send,
  Inbox,
  Link2,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  BarChart3,
  Plus,
  ExternalLink,
  Eye,
  Clock,
  CheckCircle2,
  Search,
  Download,
  ShieldCheck,
} from 'lucide-react';
import { AFRICAN_JURISDICTIONS } from '../constants/africanJurisdictions';
import { LANGUAGES } from '../constants';
import type {
  AfricanJurisdiction,
  ContractRecord,
  ContractClause,
  ContractInteractionEvent,
  ContractAnalyticsResponse,
  ContractStatus,
} from '../types';
import {
  fetchContracts,
  fetchContractDetail,
  createContractRecord,
  generateAiContract,
  updateContractRecord,
  deleteContractRecord,
  localizeContract,
  generateContractLink,
  sendContractToRecipient,
  receiveInboundContract,
  fetchContractsAnalytics,
} from '../services/tokenClient';
import ContractSigningPortal from './ContractSigningPortal';

type WorkspaceTab = 'create' | 'editor' | 'inbox' | 'analytics';
type BoxFilter = 'all' | 'sent' | 'received' | 'drafts' | 'signed';

const CONTRACT_TEMPLATES = [
  'Master Services Agreement (MSA)',
  'Mutual Non-Disclosure Agreement (NDA)',
  'Cross-Border Vendor & Supply Agreement',
  'Executive Employment & Contractor Agreement',
  'Joint Venture & Market Entry MOU',
  'Enterprise SaaS License Agreement',
  'Distribution & Agency Agreement',
  'Data Processing & Cross-Border Privacy Addendum',
];

const REGIONS: ('All' | AfricanJurisdiction['region'])[] = [
  'All',
  'West Africa',
  'East Africa',
  'Southern Africa',
  'North Africa',
  'Central Africa',
];

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return '0s';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

function statusTone(status: ContractStatus): string {
  switch (status) {
    case 'signed':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'viewed':
      return 'text-[#896A39] dark:text-[#DDBB82]';
    case 'sent':
      return 'text-[#896A39] dark:text-[#C9A66B]';
    case 'declined':
      return 'text-red-600 dark:text-red-400';
    default:
      return 'text-[#5C5447] dark:text-[#B5AEA0]';
  }
}

const ContractsWorkspace: React.FC = () => {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('create');
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [analytics, setAnalytics] = useState<ContractAnalyticsResponse | null>(null);
  const [selectedContractId, setSelectedContractId] = useState<string | null>(null);
  const [selectedEvents, setSelectedEvents] = useState<ContractInteractionEvent[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Embedded signing preview token
  const [previewSignToken, setPreviewSignToken] = useState<string | null>(null);

  // Create & 54 Jurisdictions state
  const [regionFilter, setRegionFilter] = useState<'All' | AfricanJurisdiction['region']>('All');
  const [jurQuery, setJurQuery] = useState('');
  const [selectedJurCode, setSelectedJurCode] = useState<string>('NG');
  const [contractType, setContractType] = useState<string>(CONTRACT_TEMPLATES[0]);
  const [partyAName, setPartyAName] = useState('');
  const [counterpartyName, setCounterpartyName] = useState('');
  const [counterpartyEmail, setCounterpartyEmail] = useState('');
  const [draftLanguage, setDraftLanguage] = useState('English');
  const [contractValue, setContractValue] = useState('25,000');
  const [clauseCount, setClauseCount] = useState(8);
  const [scopeNotes, setScopeNotes] = useState('');
  const [generating, setGenerating] = useState(false);

  // Full Editor & Localization state
  const [editTitle, setEditTitle] = useState('');
  const [editType, setEditType] = useState('');
  const [editJurCode, setEditJurCode] = useState('NG');
  const [editGovLaw, setEditGovLaw] = useState('');
  const [editLang, setEditLang] = useState('English');
  const [editCurrency, setEditCurrency] = useState('NGN');
  const [editValue, setEditValue] = useState('');
  const [editCpName, setEditCpName] = useState('');
  const [editCpEmail, setEditCpEmail] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editClauses, setEditClauses] = useState<ContractClause[]>([]);
  const [editBody, setEditBody] = useState('');
  const [editPreviewMode, setEditPreviewMode] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  // Localization state
  const [locTargetLang, setLocTargetLang] = useState('Swahili');
  const [locLegalRegister, setLocLegalRegister] = useState('Formal Statutory & Commercial');
  const [locLoading, setLocLoading] = useState(false);
  const [locNote, setLocNote] = useState('');
  const [locBackCheck, setLocBackCheck] = useState('');

  // Sent, Received & Link state
  const [boxFilter, setBoxFilter] = useState<BoxFilter>('all');
  const [searchBox, setSearchBox] = useState('');
  const [receiveInput, setReceiveInput] = useState('');
  const [receiving, setReceiving] = useState(false);
  const [sendRecipientName, setSendRecipientName] = useState('');
  const [sendRecipientEmail, setSendRecipientEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const selectedJurisdiction = useMemo(
    () => AFRICAN_JURISDICTIONS.find((j) => j.code === selectedJurCode) || AFRICAN_JURISDICTIONS[0],
    [selectedJurCode]
  );

  const filteredJurisdictions = useMemo(() => {
    const q = jurQuery.trim().toLowerCase();
    return AFRICAN_JURISDICTIONS.filter((j) => {
      if (regionFilter !== 'All' && j.region !== regionFilter) return false;
      if (!q) return true;
      return (
        j.name.toLowerCase().includes(q) ||
        j.code.toLowerCase().includes(q) ||
        j.legalSystem.toLowerCase().includes(q) ||
        j.currency.toLowerCase().includes(q) ||
        j.primaryLanguages.some((l) => l.toLowerCase().includes(q))
      );
    });
  }, [regionFilter, jurQuery]);

  const activeContract = useMemo(
    () => contracts.find((c) => c.id === selectedContractId) || null,
    [contracts, selectedContractId]
  );

  const syncEditorFields = useCallback((c: ContractRecord) => {
    setEditTitle(c.title);
    setEditType(c.contractType);
    setEditJurCode(c.jurisdictionCode);
    setEditGovLaw(c.governingLaw);
    setEditLang(c.language);
    setEditCurrency(c.currency);
    setEditValue(c.contractValue);
    setEditCpName(c.counterpartyName);
    setEditCpEmail(c.counterpartyEmail);
    setEditSummary(c.summary);
    setEditClauses(c.clauses || []);
    setEditBody(c.bodyMarkdown || '');
    setSendRecipientName(c.counterpartyName || '');
    setSendRecipientEmail(c.counterpartyEmail || '');
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingList(true);
    try {
      const [list, stats] = await Promise.all([
        fetchContracts({ box: boxFilter }),
        fetchContractsAnalytics(),
      ]);
      setContracts(list);
      setAnalytics(stats);
      if (selectedContractId) {
        const stillThere = list.find((c) => c.id === selectedContractId);
        if (stillThere) {
          const detail = await fetchContractDetail(stillThere.id);
          setSelectedEvents(detail.events || []);
        }
      } else if (list.length > 0) {
        setSelectedContractId(list[0].id);
        syncEditorFields(list[0]);
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Unable to load contracts workspace.' });
    } finally {
      setLoadingList(false);
    }
  }, [boxFilter, selectedContractId, syncEditorFields]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [boxFilter]);

  const selectContract = async (c: ContractRecord, jumpTo?: WorkspaceTab) => {
    setSelectedContractId(c.id);
    syncEditorFields(c);
    setLocNote('');
    setLocBackCheck('');
    if (jumpTo) setActiveTab(jumpTo);
    try {
      const detail = await fetchContractDetail(c.id);
      setContracts((prev) => prev.map((x) => (x.id === detail.contract.id ? detail.contract : x)));
      setSelectedEvents(detail.events || []);
    } catch {}
  };

  const handleGenerateContract = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setGenerating(true);
    try {
      const created = await generateAiContract({
        jurisdictionCode: selectedJurisdiction.code,
        contractType,
        partyAName: partyAName.trim() || undefined,
        counterpartyName: counterpartyName.trim() || undefined,
        counterpartyEmail: counterpartyEmail.trim() || undefined,
        language: draftLanguage,
        currency: selectedJurisdiction.currency,
        contractValue: contractValue.trim(),
        clauseCount,
        scopeNotes: scopeNotes.trim(),
      });
      setContracts((prev) => [created, ...prev]);
      setSelectedContractId(created.id);
      syncEditorFields(created);
      setActiveTab('editor');
      setFeedback({
        type: 'ok',
        text: `Drafted ${created.jurisdictionName} (${created.jurisdictionCode}) agreement ready for editing & localization.`,
      });
      const stats = await fetchContractsAnalytics();
      setAnalytics(stats);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to generate contract.' });
    } finally {
      setGenerating(false);
    }
  };

  const handleCreateBlankDraft = async () => {
    setFeedback(null);
    try {
      const bodyTemplate = `# ${contractType} (${selectedJurisdiction.name})\n\n**Governing Law:** ${selectedJurisdiction.governingLawDefault}\n\n## 1. Parties & Purpose\nThis agreement is entered into between ${partyAName.trim() || '[First Party]'} and ${counterpartyName.trim() || '[Counterparty]'}.\n\n## 2. Commercial Terms\nValue: ${selectedJurisdiction.currency} ${contractValue || '[Amount]'}.\n\n## 3. Dispute Resolution & Execution\nDisputes shall be resolved via ${selectedJurisdiction.arbitrationBody}.`;
      const created = await createContractRecord({
        title: `${contractType} — ${selectedJurisdiction.name}`,
        contractType,
        jurisdictionCode: selectedJurisdiction.code,
        governingLaw: selectedJurisdiction.governingLawDefault,
        language: draftLanguage,
        currency: selectedJurisdiction.currency,
        contractValue,
        counterpartyName,
        counterpartyEmail,
        summary: `${contractType} drafted under ${selectedJurisdiction.governingLawDefault}.`,
        clauses: [
          {
            id: 'clause-1',
            heading: '1. Parties & Purpose',
            body: `This agreement is entered into between ${partyAName.trim() || '[First Party]'} and ${counterpartyName.trim() || '[Counterparty]'}.`,
          },
          {
            id: 'clause-2',
            heading: '2. Commercial Terms',
            body: `Commercial consideration is denominated in ${selectedJurisdiction.currency}.`,
          },
          {
            id: 'clause-3',
            heading: '3. Governing Law & Arbitration',
            body: `Governed by ${selectedJurisdiction.governingLawDefault}. Arbitration seated at ${selectedJurisdiction.arbitrationBody}.`,
          },
        ],
        bodyMarkdown: bodyTemplate,
      });
      setContracts((prev) => [created, ...prev]);
      setSelectedContractId(created.id);
      syncEditorFields(created);
      setActiveTab('editor');
      setFeedback({ type: 'ok', text: `Created blank ${selectedJurisdiction.name} contract draft.` });
      const stats = await fetchContractsAnalytics();
      setAnalytics(stats);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to create contract.' });
    }
  };

  const handleSaveFullEdits = async () => {
    if (!activeContract) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const jur = AFRICAN_JURISDICTIONS.find((j) => j.code === editJurCode);
      const updated = await updateContractRecord(activeContract.id, {
        title: editTitle,
        contractType: editType,
        jurisdictionCode: editJurCode,
        jurisdictionName: jur?.name || activeContract.jurisdictionName,
        governingLaw: editGovLaw,
        language: editLang,
        currency: editCurrency,
        contractValue: editValue,
        counterpartyName: editCpName,
        counterpartyEmail: editCpEmail,
        summary: editSummary,
        clauses: editClauses,
        bodyMarkdown: editBody,
      });
      setContracts((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setFeedback({ type: 'ok', text: 'Full contract edits and revision history saved.' });
      const detail = await fetchContractDetail(updated.id);
      setSelectedEvents(detail.events || []);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to save contract edits.' });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSyncClausesToMarkdown = () => {
    const assembled = `# ${editTitle}\n\n**Governing Law:** ${editGovLaw}\n\n${editClauses
      .map((c) => `## ${c.heading}\n${c.body}`)
      .join('\n\n')}`;
    setEditBody(assembled);
    setFeedback({ type: 'ok', text: 'Synced structured clauses into the full Markdown document body.' });
  };

  const handleLocalize = async () => {
    if (!activeContract) return;
    setLocLoading(true);
    setFeedback(null);
    try {
      const res = await localizeContract(activeContract.id, {
        targetLanguage: locTargetLang,
        targetRegion: activeContract.jurisdictionName,
        legalRegister: locLegalRegister,
      });
      setContracts((prev) => prev.map((c) => (c.id === res.contract.id ? res.contract : c)));
      setLocNote(res.legalAlignmentNote);
      setLocBackCheck(res.backTranslationCheck);
      setFeedback({ type: 'ok', text: `Localized contract into ${locTargetLang}.` });
      const [detail, stats] = await Promise.all([
        fetchContractDetail(res.contract.id),
        fetchContractsAnalytics(),
      ]);
      setSelectedEvents(detail.events || []);
      setAnalytics(stats);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Contract localization failed.' });
    } finally {
      setLocLoading(false);
    }
  };

  const handleGenerateOrToggleLink = async (
    contractId: string,
    opts?: { rotate?: boolean; enabled?: boolean }
  ) => {
    setFeedback(null);
    try {
      const res = await generateContractLink(contractId, opts);
      setContracts((prev) => prev.map((c) => (c.id === res.contract.id ? res.contract : c)));
      setFeedback({
        type: 'ok',
        text: opts?.rotate
          ? 'Generated fresh signing & tracking link (previous URL invalidated).'
          : res.contract.shareEnabled
            ? 'Shareable tracking & signing link active.'
            : 'Public link disabled.',
      });
      if (selectedContractId === contractId) {
        const detail = await fetchContractDetail(contractId);
        setSelectedEvents(detail.events || []);
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to update link.' });
    }
  };

  const handleSendContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContract) return;
    setSending(true);
    setFeedback(null);
    try {
      const res = await sendContractToRecipient(activeContract.id, {
        recipientName: sendRecipientName,
        recipientEmail: sendRecipientEmail,
      });
      setContracts((prev) => prev.map((c) => (c.id === res.contract.id ? res.contract : c)));
      setFeedback({
        type: 'ok',
        text: res.inboundDelivered
          ? `Contract sent and delivered to ${sendRecipientEmail}'s Received inbox.`
          : 'Contract marked as sent with active tracking & digital signature link.',
      });
      const [detail, stats] = await Promise.all([
        fetchContractDetail(res.contract.id),
        fetchContractsAnalytics(),
      ]);
      setSelectedEvents(detail.events || []);
      setAnalytics(stats);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Unable to send contract.' });
    } finally {
      setSending(false);
    }
  };

  const handleReceiveInbound = async (opts: {
    tokenOrUrl?: string;
    createSample?: boolean;
    jurisdictionCode?: string;
  }) => {
    setReceiving(true);
    setFeedback(null);
    try {
      const received = await receiveInboundContract(opts);
      setContracts((prev) => [received, ...prev.filter((c) => c.id !== received.id)]);
      setSelectedContractId(received.id);
      syncEditorFields(received);
      setReceiveInput('');
      setFeedback({ type: 'ok', text: `Received "${received.title}" into your Received contracts inbox.` });
      const stats = await fetchContractsAnalytics();
      setAnalytics(stats);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Unable to receive contract.' });
    } finally {
      setReceiving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteContractRecord(id);
      setContracts((prev) => prev.filter((c) => c.id !== id));
      if (selectedContractId === id) {
        setSelectedContractId(null);
      }
      const stats = await fetchContractsAnalytics();
      setAnalytics(stats);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Delete failed.' });
    }
  };

  const copyShareUrl = (id: string, url: string | null) => {
    if (!url) return;
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const downloadContractMarkdown = (c: ContractRecord, localized = false) => {
    const title = localized && c.localizedTitle ? c.localizedTitle : c.title;
    const body = localized && c.localizedBody ? c.localizedBody : c.bodyMarkdown;
    const blob = new Blob([`${title}\n\n${body}`], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visibleContracts = useMemo(() => {
    const q = searchBox.trim().toLowerCase();
    return contracts.filter((c) => {
      if (boxFilter === 'sent' && !(c.direction === 'outbound' && c.status !== 'draft')) return false;
      if (boxFilter === 'received' && c.direction !== 'inbound') return false;
      if (boxFilter === 'drafts' && c.status !== 'draft') return false;
      if (boxFilter === 'signed' && c.status !== 'signed') return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.jurisdictionName.toLowerCase().includes(q) ||
        c.counterpartyName.toLowerCase().includes(q) ||
        c.counterpartyEmail.toLowerCase().includes(q)
      );
    });
  }, [contracts, boxFilter, searchBox]);

  const previewHtml = useMemo(() => {
    const raw = marked.parse(editBody || '') as string;
    return DOMPurify.sanitize(raw);
  }, [editBody]);

  if (previewSignToken) {
    return (
      <ContractSigningPortal
        token={previewSignToken}
        embeddedPreview
        onExit={() => {
          setPreviewSignToken(null);
          void loadWorkspaceData();
        }}
      />
    );
  }

  return (
    <div className="h-full overflow-y-auto custom-scrollbar text-[#171B1C] dark:text-[#F2EFE8] px-4 sm:px-6 lg:px-8 py-5">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header & Primary Navigation */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#896A39] dark:text-[#DDBB82]">
              <FileSignature className="w-4 h-4" />
              <span>54 African Jurisdictions · Pan-African Contract Operations</span>
            </div>
            <h1 className="font-brand text-2xl md:text-3xl font-bold mt-1">Contracts</h1>
            <p className="text-xs sm:text-sm text-[#5C5447] dark:text-[#B5AEA0] mt-1">
              Draft jurisdiction-aligned agreements across all 54 African countries, full-edit &amp; localize, send &amp; receive, sign via tracked links, and inspect engagement analytics.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(
              [
                { id: 'create', label: 'Generate (54 Countries)', icon: <Sparkles className="w-3.5 h-3.5" /> },
                { id: 'editor', label: 'Edit & Localize', icon: <Edit3 className="w-3.5 h-3.5" /> },
                { id: 'inbox', label: `Sent & Received (${contracts.length})`, icon: <Inbox className="w-3.5 h-3.5" /> },
                { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-3.5 h-3.5" /> },
              ] as { id: WorkspaceTab; label: string; icon: React.ReactNode }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 rounded-lg font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] font-semibold'
                    : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        {feedback && (
          <div
            className={`text-xs font-medium py-1 ${
              feedback.type === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* TAB 1: CREATE & 54 AFRICAN JURISDICTIONS */}
        {activeTab === 'create' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left: All 54 African Jurisdictions Explorer */}
            <div className="lg:col-span-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-brand text-base font-bold flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                  <span>Select Jurisdiction ({AFRICAN_JURISDICTIONS.length} African Nations)</span>
                </h2>
                <span className="text-xs font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                  {filteredJurisdictions.length} shown
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#5C5447] dark:text-[#B5AEA0]" />
                  <input
                    type="text"
                    value={jurQuery}
                    onChange={(e) => setJurQuery(e.target.value)}
                    placeholder="Search country, code, OHADA, Common Law, currency..."
                    className="w-full pl-8 pr-3 py-2 rounded-lg text-xs outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                  />
                </div>
                <select
                  value={regionFilter}
                  onChange={(e) => setRegionFilter(e.target.value as any)}
                  className="py-2 px-3 rounded-lg text-xs outline-none"
                >
                  {REGIONS.map((r) => (
                    <option key={r} value={r} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                      {r === 'All' ? 'All 5 Regions' : r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-72 overflow-y-auto custom-scrollbar pr-1">
                {filteredJurisdictions.map((j) => {
                  const isSel = j.code === selectedJurisdiction.code;
                  return (
                    <button
                      key={j.code}
                      type="button"
                      onClick={() => {
                        setSelectedJurCode(j.code);
                        if (j.primaryLanguages[0]) setDraftLanguage(j.primaryLanguages[0]);
                      }}
                      className={`text-left px-3 py-2 rounded-lg transition-colors ${
                        isSel
                          ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                          : 'text-[#171B1C] dark:text-[#F2EFE8] hover:text-[#896A39] dark:hover:text-[#DDBB82]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold truncate">{j.name}</span>
                        <span className="text-[10px] font-mono-tabular opacity-80">{j.code}</span>
                      </div>
                      <p className="text-[10px] opacity-75 truncate mt-0.5">
                        {j.currency} · {j.region.replace(' Africa', '')}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Selected Jurisdiction Legal Intelligence Brief */}
              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#896A39] dark:text-[#DDBB82]">
                    {selectedJurisdiction.name} ({selectedJurisdiction.code}) — Statutory Profile
                  </span>
                  <span className="text-xs font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                    {selectedJurisdiction.currency}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block">Legal Tradition</span>
                    <span className="font-medium">{selectedJurisdiction.legalSystem}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block">Arbitration Seat</span>
                    <span className="font-medium">{selectedJurisdiction.arbitrationBody}</span>
                  </div>
                </div>
                <div className="text-xs">
                  <span className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block">Default Governing Law</span>
                  <span className="font-medium">{selectedJurisdiction.governingLawDefault}</span>
                </div>
                <div className="text-xs">
                  <span className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block">Local Execution &amp; E-Signature Note</span>
                  <span className="text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">{selectedJurisdiction.executionNote}</span>
                </div>
              </div>
            </div>

            {/* Right: Generator Parameters Form */}
            <form onSubmit={handleGenerateContract} className="lg:col-span-6 space-y-4">
              <h2 className="font-brand text-base font-bold">Contract Blueprint</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">Contract Template</label>
                  <select
                    value={contractType}
                    onChange={(e) => setContractType(e.target.value)}
                    className="w-full py-2 px-3 rounded-lg text-xs outline-none"
                  >
                    {CONTRACT_TEMPLATES.map((t) => (
                      <option key={t} value={t} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">Drafting Language</label>
                  <select
                    value={draftLanguage}
                    onChange={(e) => setDraftLanguage(e.target.value)}
                    className="w-full py-2 px-3 rounded-lg text-xs outline-none"
                  >
                    {Array.from(
                      new Set([
                        ...selectedJurisdiction.primaryLanguages,
                        ...LANGUAGES.slice(0, 60).map((l) => l.name),
                      ])
                    ).map((lang) => (
                      <option key={lang} value={lang} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">Your Entity / Party A</label>
                  <input
                    type="text"
                    value={partyAName}
                    onChange={(e) => setPartyAName(e.target.value)}
                    placeholder="e.g. Olho Enterprise Holdings Ltd"
                    className="w-full py-2 px-3 rounded-lg text-xs outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">Counterparty / Party B</label>
                  <input
                    type="text"
                    value={counterpartyName}
                    onChange={(e) => setCounterpartyName(e.target.value)}
                    placeholder="e.g. Lagos Logistics Group"
                    className="w-full py-2 px-3 rounded-lg text-xs outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">Counterparty Email</label>
                  <input
                    type="email"
                    value={counterpartyEmail}
                    onChange={(e) => setCounterpartyEmail(e.target.value)}
                    placeholder="counsel@partner.africa"
                    className="w-full py-2 px-3 rounded-lg text-xs outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">
                    Value ({selectedJurisdiction.currency})
                  </label>
                  <input
                    type="text"
                    value={contractValue}
                    onChange={(e) => setContractValue(e.target.value)}
                    placeholder="25,000"
                    className="w-full py-2 px-3 rounded-lg text-xs font-mono-tabular outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">
                    Clauses ({clauseCount})
                  </label>
                  <input
                    type="range"
                    min={4}
                    max={14}
                    value={clauseCount}
                    onChange={(e) => setClauseCount(Number(e.target.value))}
                    className="w-full mt-2 accent-[#896A39] dark:accent-[#C9A66B]"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">
                  Deal Scope, Payment Schedule &amp; Custom Legal Instructions
                </label>
                <textarea
                  value={scopeNotes}
                  onChange={(e) => setScopeNotes(e.target.value)}
                  rows={4}
                  placeholder="Describe deliverables, milestones, IP ownership, confidentiality period, withholding tax, or specific local compliance clauses..."
                  className="w-full py-2.5 px-3 rounded-lg text-xs outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] resize-y"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={generating}
                  className="px-5 py-2.5 rounded-xl bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {generating
                      ? `Drafting ${selectedJurisdiction.name} Contract...`
                      : `Generate ${selectedJurisdiction.name} Contract`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleCreateBlankDraft}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Blank Editable Draft (0 tokens)</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 2: FULL CONTRACT EDITOR & LOCALIZATION STUDIO */}
        {activeTab === 'editor' && (
          <div className="space-y-6">
            {!activeContract ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0]">
                  Select a contract from Sent &amp; Received or generate a new one to edit and localize.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('create')}
                  className="px-4 py-2 rounded-xl bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold"
                >
                  Draft Contract
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Active Contract Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      value={activeContract.id}
                      onChange={(e) => {
                        const found = contracts.find((c) => c.id === e.target.value);
                        if (found) void selectContract(found);
                      }}
                      className="py-1.5 px-2.5 rounded-lg text-xs font-semibold outline-none"
                    >
                      {contracts.map((c) => (
                        <option key={c.id} value={c.id} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                          [{c.jurisdictionCode}] {c.title} ({c.status})
                        </option>
                      ))}
                    </select>
                    <span className={`font-semibold uppercase ${statusTone(activeContract.status)}`}>
                      {activeContract.status}
                    </span>
                    <span className="font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                      · {activeContract.totalViews} views · {activeContract.maxScrollPct}% read
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeContract.shareUrl && (
                      <button
                        type="button"
                        onClick={() => copyShareUrl(activeContract.id, activeContract.shareUrl)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#896A39] dark:text-[#DDBB82] flex items-center gap-1"
                      >
                        {copiedId === activeContract.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === activeContract.id ? 'Link Copied' : 'Copy Signing Link'}</span>
                      </button>
                    )}
                    {activeContract.shareToken && (
                      <button
                        type="button"
                        onClick={() => setPreviewSignToken(activeContract.shareToken)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Signing Portal</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => downloadContractMarkdown(activeContract, false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export .md</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveFullEdits}
                      disabled={savingEdit}
                      className="px-4 py-1.5 rounded-xl bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold disabled:opacity-50"
                    >
                      {savingEdit ? 'Saving...' : 'Save Full Edits'}
                    </button>
                  </div>
                </div>

                {activeContract.status === 'signed' && (
                  <div className="p-3.5 rounded-xl bg-emerald-500/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>
                        Executed by {activeContract.signerName || 'Counterparty'}
                        {activeContract.signerEmail ? ` (${activeContract.signerEmail})` : ''}
                        {activeContract.signerVerified ? ' · Verified via Email OTP' : ''}
                      </span>
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[#5C5447] dark:text-[#B5AEA0] flex flex-wrap gap-3">
                      {activeContract.signedAt && (
                        <span>Signed: {new Date(activeContract.signedAt).toLocaleString()}</span>
                      )}
                      {activeContract.signerVerifiedAt && (
                        <span>OTP Verified: {new Date(activeContract.signerVerifiedAt).toLocaleString()}</span>
                      )}
                      {activeContract.signerIp && <span>IP: {activeContract.signerIp}</span>}
                    </div>
                  </div>
                )}

                {/* Metadata Full Edit Grid */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="md:col-span-2">
                    <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">Contract Title</label>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full py-2 px-3 rounded-lg text-xs outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">African Jurisdiction (54)</label>
                    <select
                      value={editJurCode}
                      onChange={(e) => {
                        const code = e.target.value;
                        setEditJurCode(code);
                        const j = AFRICAN_JURISDICTIONS.find((x) => x.code === code);
                        if (j) {
                          setEditGovLaw(j.governingLawDefault);
                          setEditCurrency(j.currency);
                        }
                      }}
                      className="w-full py-2 px-3 rounded-lg text-xs outline-none"
                    >
                      {AFRICAN_JURISDICTIONS.map((j) => (
                        <option key={j.code} value={j.code} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                          {j.name} ({j.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">Primary Language</label>
                    <input
                      type="text"
                      value={editLang}
                      onChange={(e) => setEditLang(e.target.value)}
                      className="w-full py-2 px-3 rounded-lg text-xs outline-none"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">Governing Law</label>
                    <input
                      type="text"
                      value={editGovLaw}
                      onChange={(e) => setEditGovLaw(e.target.value)}
                      className="w-full py-2 px-3 rounded-lg text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">Counterparty Name</label>
                    <input
                      type="text"
                      value={editCpName}
                      onChange={(e) => setEditCpName(e.target.value)}
                      className="w-full py-2 px-3 rounded-lg text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] block mb-1">
                      Deal Value ({editCurrency})
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={editCurrency}
                        onChange={(e) => setEditCurrency(e.target.value)}
                        className="w-20 py-2 px-2.5 rounded-lg text-xs font-mono-tabular outline-none"
                      />
                      <input
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        className="flex-1 py-2 px-2.5 rounded-lg text-xs font-mono-tabular outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Clauses + Full Body Editor Split */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Left: Structured Clauses */}
                  <div className="lg:col-span-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold">Structured Clauses ({editClauses.length})</h3>
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            setEditClauses((prev) => [
                              ...prev,
                              {
                                id: `clause-${prev.length + 1}`,
                                heading: `${prev.length + 1}. Additional Provision`,
                                body: '',
                              },
                            ])
                          }
                          className="text-[#896A39] dark:text-[#DDBB82] font-medium flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Clause</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSyncClausesToMarkdown}
                          className="text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]"
                        >
                          Sync to Full Text →
                        </button>
                      </div>
                    </div>

                    <div className="space-y-3 max-h-[420px] overflow-y-auto custom-scrollbar pr-1">
                      {editClauses.map((clause, idx) => (
                        <div key={clause.id} className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={clause.heading}
                              onChange={(e) =>
                                setEditClauses((prev) =>
                                  prev.map((c, i) => (i === idx ? { ...c, heading: e.target.value } : c))
                                )
                              }
                              className="flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setEditClauses((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-[#5C5447] hover:text-red-500"
                              aria-label="Remove clause"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <textarea
                            value={clause.body}
                            onChange={(e) =>
                              setEditClauses((prev) =>
                                prev.map((c, i) => (i === idx ? { ...c, body: e.target.value } : c))
                              )
                            }
                            rows={3}
                            className="w-full py-1.5 px-2.5 rounded-lg text-xs outline-none resize-y"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Right: Full Markdown Document Editor & Live Preview */}
                  <div className="lg:col-span-7 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold">Full Agreement Document</h3>
                      <div className="flex items-center gap-3 text-xs">
                        <button
                          type="button"
                          onClick={() => setEditPreviewMode(false)}
                          className={!editPreviewMode ? 'text-[#896A39] dark:text-[#DDBB82] font-semibold' : 'text-[#5C5447] dark:text-[#B5AEA0]'}
                        >
                          Edit Source
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditPreviewMode(true)}
                          className={editPreviewMode ? 'text-[#896A39] dark:text-[#DDBB82] font-semibold' : 'text-[#5C5447] dark:text-[#B5AEA0]'}
                        >
                          Formatted Preview
                        </button>
                      </div>
                    </div>

                    {editPreviewMode ? (
                      <article
                        className="prose prose-sm dark:prose-invert max-w-none max-h-[420px] overflow-y-auto custom-scrollbar pr-2"
                        dangerouslySetInnerHTML={{ __html: previewHtml }}
                      />
                    ) : (
                      <textarea
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                        rows={17}
                        className="w-full py-3 px-3 rounded-lg text-xs font-mono leading-relaxed outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B] resize-y"
                      />
                    )}
                  </div>
                </div>

                {/* Localize Contract Panel */}
                <div className="pt-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-brand text-base font-bold flex items-center gap-2">
                        <Languages className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                        <span>Localize Contract</span>
                      </h3>
                      <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                        Adapt clauses, legal register, and statutory expressions into any African or international language while preserving binding obligations.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={locTargetLang}
                        onChange={(e) => setLocTargetLang(e.target.value)}
                        className="py-2 px-3 rounded-lg text-xs outline-none"
                      >
                        {[
                          'Swahili',
                          'French',
                          'Arabic',
                          'Portuguese',
                          'Amharic',
                          'Yoruba',
                          'Hausa',
                          'Igbo',
                          'Zulu',
                          'Kinyarwanda',
                          'Wolof',
                          'Somali',
                          'Shona',
                          'Lingala',
                          'Afrikaans',
                          ...LANGUAGES.slice(0, 60).map((l) => l.name),
                        ]
                          .filter((v, i, arr) => arr.indexOf(v) === i)
                          .map((lang) => (
                            <option key={lang} value={lang} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                              {lang}
                            </option>
                          ))}
                      </select>

                      <select
                        value={locLegalRegister}
                        onChange={(e) => setLocLegalRegister(e.target.value)}
                        className="py-2 px-3 rounded-lg text-xs outline-none"
                      >
                        <option value="Formal Statutory & Commercial" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Formal Statutory &amp; Commercial</option>
                        <option value="Bilingual Dual-Column Executive" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Bilingual Dual-Column Executive</option>
                        <option value="Plain Commercial SME Register" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Plain Commercial SME Register</option>
                      </select>

                      <button
                        type="button"
                        onClick={handleLocalize}
                        disabled={locLoading}
                        className="px-4 py-2 rounded-xl bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold disabled:opacity-50"
                      >
                        {locLoading ? 'Localizing...' : `Localize into ${locTargetLang}`}
                      </button>
                    </div>
                  </div>

                  {activeContract.localizedBody && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
                      <div className="lg:col-span-8 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#896A39] dark:text-[#DDBB82]">
                            Localized Version ({activeContract.localizedLanguage}) — {activeContract.localizedTitle}
                          </span>
                          <button
                            type="button"
                            onClick={() => downloadContractMarkdown(activeContract, true)}
                            className="text-xs text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Export Localized .md</span>
                          </button>
                        </div>
                        <pre className="whitespace-pre-wrap text-xs leading-relaxed font-sans max-h-80 overflow-y-auto custom-scrollbar">
                          {activeContract.localizedBody}
                        </pre>
                      </div>

                      <div className="lg:col-span-4 space-y-3 text-xs">
                        {locNote && (
                          <div>
                            <span className="font-semibold text-[#896A39] dark:text-[#DDBB82] block mb-1">
                              Legal Alignment Note
                            </span>
                            <p className="text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">{locNote}</p>
                          </div>
                        )}
                        {locBackCheck && (
                          <div>
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400 block mb-1">
                              Back-Translation Verification
                            </span>
                            <p className="text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">{locBackCheck}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Quick Send Panel right inside Editor */}
                <form onSubmit={handleSendContract} className="pt-4 space-y-3">
                  <h3 className="text-xs font-bold flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5 text-[#896A39] dark:text-[#DDBB82]" />
                    <span>Send for Counterparty Signature &amp; Generate Tracked Link</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                    <input
                      type="text"
                      value={sendRecipientName}
                      onChange={(e) => setSendRecipientName(e.target.value)}
                      placeholder="Counterparty Full Name"
                      className="py-2 px-3 rounded-lg text-xs outline-none"
                    />
                    <input
                      type="email"
                      value={sendRecipientEmail}
                      onChange={(e) => setSendRecipientEmail(e.target.value)}
                      placeholder="counterparty@company.com"
                      className="py-2 px-3 rounded-lg text-xs outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sending}
                      className="py-2 px-4 rounded-xl bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold disabled:opacity-50"
                    >
                      {sending ? 'Dispatching...' : 'Send Contract & Activate Tracking'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: SENT, RECEIVED & SHARE LINKS */}
        {activeTab === 'inbox' && (
          <div className="space-y-6">
            {/* Receive Inbound Bar + Filter Controls */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
              <div className="lg:col-span-6 space-y-2">
                <span className="text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0] block">
                  Filter Contracts Directory
                </span>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'sent', label: 'Sent' },
                      { id: 'received', label: 'Received' },
                      { id: 'drafts', label: 'Drafts' },
                      { id: 'signed', label: 'Signed' },
                    ] as { id: BoxFilter; label: string }[]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setBoxFilter(f.id)}
                      className={`px-2.5 py-1.5 rounded-lg font-medium ${
                        boxFilter === f.id
                          ? 'text-[#896A39] dark:text-[#DDBB82] font-semibold'
                          : 'text-[#5C5447] dark:text-[#B5AEA0]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                  <div className="relative flex-1 min-w-[160px]">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5C5447]" />
                    <input
                      type="text"
                      value={searchBox}
                      onChange={(e) => setSearchBox(e.target.value)}
                      placeholder="Filter contracts..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 space-y-2">
                <span className="text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0] block">
                  Receive External Contract via Link / Token
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={receiveInput}
                    onChange={(e) => setReceiveInput(e.target.value)}
                    placeholder="Paste ?contract_token=... URL or token"
                    className="flex-1 min-w-[200px] py-2 px-3 rounded-lg text-xs outline-none"
                  />
                  <button
                    type="button"
                    disabled={receiving || !receiveInput.trim()}
                    onClick={() => void handleReceiveInbound({ tokenOrUrl: receiveInput })}
                    className="px-3.5 py-2 rounded-xl bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold disabled:opacity-40"
                  >
                    Receive Contract
                  </button>
                  <button
                    type="button"
                    disabled={receiving}
                    onClick={() => void handleReceiveInbound({ createSample: true, jurisdictionCode: 'KE' })}
                    className="px-3 py-2 text-xs font-medium text-[#896A39] dark:text-[#DDBB82] hover:underline"
                  >
                    + Receive Sample Inbound
                  </button>
                </div>
              </div>
            </div>

            {loadingList ? (
              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] py-6">Loading contracts...</p>
            ) : visibleContracts.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0]">No contracts found in this view.</p>
                <button
                  type="button"
                  onClick={() => setActiveTab('create')}
                  className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82]"
                >
                  Generate a contract in any of 54 African jurisdictions →
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[#5C5447] dark:text-[#B5AEA0]">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Contract</th>
                      <th className="py-2.5 px-3 font-semibold">Jurisdiction</th>
                      <th className="py-2.5 px-3 font-semibold">Direction &amp; Party</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold">Tracking</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleContracts.map((c) => (
                      <tr key={c.id} className="align-top">
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => void selectContract(c, 'editor')}
                            className="font-semibold text-left hover:text-[#896A39] dark:hover:text-[#DDBB82]"
                          >
                            {c.title}
                          </button>
                          <div className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                            {c.contractType} · {c.language}
                            {c.localizedLanguage ? ` → ${c.localizedLanguage}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="font-medium">{c.jurisdictionName}</span>
                          <span className="text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] ml-1">
                            ({c.jurisdictionCode})
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className="text-[10px] uppercase font-semibold text-[#5C5447] dark:text-[#B5AEA0] block">
                            {c.direction === 'inbound' ? 'Received' : 'Sent / Outbound'}
                          </span>
                          <span>{c.counterpartyName || c.counterpartyEmail || '—'}</span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={`font-semibold uppercase ${statusTone(c.status)}`}>{c.status}</span>
                          {c.signedAt && (
                            <span className="block text-[10px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                              {new Date(c.signedAt).toLocaleDateString()}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono-tabular whitespace-nowrap text-[#5C5447] dark:text-[#B5AEA0]">
                          <div>{c.totalViews} views ({c.uniqueViews} uniq)</div>
                          <div className="text-[11px]">
                            {formatDuration(c.totalReadSeconds)} · {c.maxScrollPct}% depth
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void selectContract(c, 'editor')}
                              title="Edit & Localize"
                              className="p-1.5 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#896A39] dark:hover:text-[#DDBB82]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {c.shareToken && (
                              <button
                                type="button"
                                onClick={() => setPreviewSignToken(c.shareToken)}
                                title="Open Signing Portal"
                                className="p-1.5 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#896A39] dark:hover:text-[#DDBB82]"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                c.shareUrl
                                  ? copyShareUrl(c.id, c.shareUrl)
                                  : void handleGenerateOrToggleLink(c.id, { enabled: true })
                              }
                              title="Copy Tracked Signing Link"
                              className="p-1.5 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#896A39] dark:hover:text-[#DDBB82]"
                            >
                              {copiedId === c.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Link2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleGenerateOrToggleLink(c.id, { rotate: true, enabled: true })}
                              title="Rotate Signing Link Token"
                              className="p-1.5 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#896A39] dark:hover:text-[#DDBB82]"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(c.id)}
                              title="Delete Contract"
                              className="p-1.5 text-[#5C5447] hover:text-red-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: FULL INTERACTION ANALYTICS */}
        {activeTab === 'analytics' && (
          <div className="space-y-8">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-brand text-lg font-bold">Contract Interaction &amp; Execution Analytics</h2>
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  Real-time telemetry across recipient opens, read durations, scroll depth, jurisdiction footprint, localization adoption, and digital signatures.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadWorkspaceData()}
                className="text-xs font-medium text-[#896A39] dark:text-[#DDBB82] flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Metrics</span>
              </button>
            </div>

            {analytics && (
              <>
                {/* Top KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6">
                  <div>
                    <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Total Portfolio</p>
                    <p className="text-2xl font-bold font-mono-tabular mt-1">{analytics.totalContracts}</p>
                    <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] font-mono-tabular mt-0.5">
                      {analytics.outboundCount} sent · {analytics.inboundCount} received
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5" />
                      <span>Link Opens</span>
                    </p>
                    <p className="text-2xl font-bold font-mono-tabular text-[#896A39] dark:text-[#DDBB82] mt-1">
                      {analytics.totalViews}
                    </p>
                    <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] font-mono-tabular mt-0.5">
                      {analytics.totalUniqueViews} unique counterparties
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Avg Read &amp; Depth</span>
                    </p>
                    <p className="text-2xl font-bold font-mono-tabular mt-1">
                      {formatDuration(analytics.avgReadSeconds)}
                    </p>
                    <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] font-mono-tabular mt-0.5">
                      {analytics.avgScrollPct}% avg scroll completion
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Execution Rate</span>
                    </p>
                    <p className="text-2xl font-bold font-mono-tabular text-emerald-600 dark:text-emerald-400 mt-1">
                      {analytics.signRatePct}%
                    </p>
                    <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] font-mono-tabular mt-0.5">
                      {analytics.signedCount} executed · {analytics.viewedCount} in review
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>African Coverage</span>
                    </p>
                    <p className="text-2xl font-bold font-mono-tabular mt-1">
                      {analytics.jurisdictionsUsedCount}{' '}
                      <span className="text-xs font-normal text-[#5C5447] dark:text-[#B5AEA0]">/ 54</span>
                    </p>
                    <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                      Active jurisdictions
                    </p>
                  </div>
                </div>

                {/* Funnel + Breakdown Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Lifecycle Funnel */}
                  <div className="lg:col-span-4 space-y-3">
                    <h3 className="text-xs font-bold">Contract Lifecycle Funnel</h3>
                    <div className="space-y-2.5">
                      {analytics.byStatus.map((row) => {
                        const pct = analytics.totalContracts > 0 ? Math.round((row.count / analytics.totalContracts) * 100) : 0;
                        return (
                          <div key={row.status} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className={`font-semibold uppercase ${statusTone(row.status)}`}>{row.status}</span>
                              <span className="font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                                {row.count} ({pct}%)
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[#171B1C]/10 dark:bg-[#F2EFE8]/10 overflow-hidden">
                              <div
                                className="h-full bg-[#896A39] dark:bg-[#C9A66B] rounded-full transition-all"
                                style={{ width: `${Math.max(pct, row.count > 0 ? 6 : 0)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Jurisdictions Performance */}
                  <div className="lg:col-span-4 space-y-3">
                    <h3 className="text-xs font-bold">Jurisdiction Engagement</h3>
                    {analytics.byJurisdiction.length === 0 ? (
                      <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">No jurisdiction activity yet.</p>
                    ) : (
                      <div className="space-y-2 text-xs">
                        {analytics.byJurisdiction.slice(0, 8).map((j) => (
                          <div key={j.jurisdictionCode} className="flex items-center justify-between gap-2">
                            <span className="font-medium truncate">
                              {j.jurisdictionName} ({j.jurisdictionCode})
                            </span>
                            <span className="font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] shrink-0">
                              {j.contractsCount} docs · {j.viewsCount} views · {j.signedCount} signed
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Language Usage */}
                  <div className="lg:col-span-4 space-y-3">
                    <h3 className="text-xs font-bold">Language &amp; Localization Adoption</h3>
                    {analytics.byLanguage.length === 0 ? (
                      <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">No language records yet.</p>
                    ) : (
                      <div className="space-y-2 text-xs">
                        {analytics.byLanguage.slice(0, 8).map((l) => (
                          <div key={l.language} className="flex items-center justify-between gap-2">
                            <span className="font-medium">{l.language}</span>
                            <span className="font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                              {l.contractsCount} primary · {l.localizedCount} localized
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Chronological Interaction Audit Stream */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold">
                    Counterparty Interaction &amp; Audit Timeline
                    {activeContract ? ` · Portfolio + ${activeContract.title}` : ''}
                  </h3>
                  {analytics.recentEvents.length === 0 && selectedEvents.length === 0 ? (
                    <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                      Generate, send, or open a contract link to stream live interaction telemetry here.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="text-[#5C5447] dark:text-[#B5AEA0]">
                          <tr>
                            <th className="py-2 px-3 font-semibold">Event</th>
                            <th className="py-2 px-3 font-semibold">Contract</th>
                            <th className="py-2 px-3 font-semibold">Actor</th>
                            <th className="py-2 px-3 font-semibold">Telemetry</th>
                            <th className="py-2 px-3 font-semibold text-right">Timestamp</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analytics.recentEvents.slice(0, 25).map((ev) => (
                            <tr key={ev.id}>
                              <td className="py-2 px-3 font-semibold uppercase text-[#896A39] dark:text-[#DDBB82] whitespace-nowrap">
                                {ev.eventType.replace(/_/g, ' ')}
                              </td>
                              <td className="py-2 px-3 font-medium">{ev.contractTitle || activeContract?.title || 'Contract'}</td>
                              <td className="py-2 px-3 text-[#5C5447] dark:text-[#B5AEA0]">{ev.actorLabel}</td>
                              <td className="py-2 px-3 font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                                {ev.metadata?.scrollPct !== undefined ? `${ev.metadata.scrollPct}% scroll ` : ''}
                                {ev.metadata?.durationSeconds ? `· ${ev.metadata.durationSeconds}s ` : ''}
                                {ev.metadata?.localizedLanguage ? `→ ${ev.metadata.localizedLanguage} ` : ''}
                                {ev.metadata?.recipientEmail ? `to ${ev.metadata.recipientEmail} ` : ''}
                                {ev.metadata?.maskedEmail ? `to ${ev.metadata.maskedEmail} ` : ''}
                                {ev.metadata?.reason ? `${ev.metadata.reason} ` : ''}
                                {ev.ipAddress ? `· IP ${ev.ipAddress}` : ''}
                              </td>
                              <td className="py-2 px-3 text-right font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] whitespace-nowrap">
                                {new Date(ev.createdAt).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ContractsWorkspace;
