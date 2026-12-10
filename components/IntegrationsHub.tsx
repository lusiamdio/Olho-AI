import React, { useState, useEffect, useCallback } from 'react';
import {
  Blocks,
  KeyRound,
  Webhook,
  Activity,
  Plus,
  Trash2,
  Copy,
  Check,
  Send,
  ArrowUpRight,
  Sliders,
  Video,
} from 'lucide-react';
import type {
  IntegrationApiKey,
  IntegrationWebhook,
  IntegrationConnector,
  IntegrationDeliveryLog,
} from '../types';
import {
  fetchIntegrationsOverview,
  createIntegrationApiKey,
  revokeIntegrationApiKey,
  createIntegrationWebhook,
  toggleIntegrationWebhook,
  deleteIntegrationWebhook,
  testIntegrationWebhook,
  saveIntegrationConnector,
  testIntegrationConnector,
  type IntegrationsOverviewResponse,
} from '../services/tokenClient';

interface IntegrationsHubProps {
  isDemo: boolean;
  onRequireAuth: () => void;
  onOpenMeetings: () => void;
}

type IntegrationsTab = 'connectors' | 'api-keys' | 'webhooks' | 'logs';

interface ConnectorCatalogItem {
  provider: string;
  name: string;
  category: string;
  description: string;
  supportsWebhookUrl: boolean;
  placeholderLabel: string;
}

const CONNECTOR_CATALOG: ConnectorCatalogItem[] = [
  {
    provider: 'slack',
    name: 'Slack',
    category: 'Team Messaging',
    description: 'Post localized campaign briefs, glossary alerts, and meeting action summaries directly into regional Slack channels.',
    supportsWebhookUrl: true,
    placeholderLabel: '#africa-localization',
  },
  {
    provider: 'zapier',
    name: 'Zapier / Make',
    category: 'Automation',
    description: 'Trigger multi-step localization and CRM workflows via verified JSON webhook hooks.',
    supportsWebhookUrl: true,
    placeholderLabel: 'Pan-African Ops Scenario',
  },
  {
    provider: 'notion',
    name: 'Notion',
    category: 'Knowledge Base',
    description: 'Sync approved multilingual briefs and cultural compliance notes into structured team databases.',
    supportsWebhookUrl: true,
    placeholderLabel: 'Brand Playbook Wiki',
  },
  {
    provider: 'hubspot',
    name: 'HubSpot CRM',
    category: 'Revenue & Marketing',
    description: 'Route regional email copy variants and cultural lead scores to market-specific lifecycle campaigns.',
    supportsWebhookUrl: true,
    placeholderLabel: 'EMEA & Africa GTM',
  },
  {
    provider: 'google_drive',
    name: 'Google Drive',
    category: 'Document Storage',
    description: 'Link folder destinations for bilingual legal PDFs, script sidecars, and board summaries.',
    supportsWebhookUrl: false,
    placeholderLabel: 'Shared Localization Vault',
  },
  {
    provider: 'github',
    name: 'GitHub',
    category: 'Engineering & i18n',
    description: 'Track JSON/ARB UI string localization rules and dispatch batch translation updates for product releases.',
    supportsWebhookUrl: true,
    placeholderLabel: 'org/mobile-app-i18n',
  },
];

const WEBHOOK_EVENT_OPTIONS = [
  'translation.completed',
  'strategy.generated',
  'meeting.completed',
  'tokens.low_balance',
  'tokens.purchased',
];

const TARGET_LANG_CHOICES = [
  { code: 'sw', label: 'Swahili (sw)' },
  { code: 'yo', label: 'Yoruba (yo)' },
  { code: 'ha', label: 'Hausa (ha)' },
  { code: 'zu', label: 'Zulu (zu)' },
  { code: 'am', label: 'Amharic (am)' },
  { code: 'fr', label: 'French (fr)' },
  { code: 'pt', label: 'Portuguese (pt)' },
  { code: 'ar', label: 'Arabic (ar)' },
];

const IntegrationsHub: React.FC<IntegrationsHubProps> = ({ isDemo, onRequireAuth, onOpenMeetings }) => {
  const [activeTab, setActiveTab] = useState<IntegrationsTab>('connectors');
  const [overview, setOverview] = useState<IntegrationsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Connector editor state
  const [editingProvider, setEditingProvider] = useState<string | null>(null);
  const [connEnabled, setConnEnabled] = useState(true);
  const [connLabel, setConnLabel] = useState('');
  const [connWebhookUrl, setConnWebhookUrl] = useState('');
  const [connTargetLang, setConnTargetLang] = useState('sw');
  const [connSyncMode, setConnSyncMode] = useState('manual');
  const [connSaving, setConnSaving] = useState(false);
  const [connTestingProvider, setConnTestingProvider] = useState<string | null>(null);
  const [connectorNotice, setConnectorNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // API Keys state
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyScopes, setNewKeyScopes] = useState<string[]>(['translate', 'strategy', 'analyze']);
  const [creatingKey, setCreatingKey] = useState(false);
  const [revealedRawKey, setRevealedRawKey] = useState<string | null>(null);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);

  // Outbound Webhooks state
  const [hookName, setHookName] = useState('');
  const [hookUrl, setHookUrl] = useState('');
  const [hookEvents, setHookEvents] = useState<string[]>(['translation.completed', 'strategy.generated']);
  const [creatingHook, setCreatingHook] = useState(false);
  const [revealedHookSecret, setRevealedHookSecret] = useState<string | null>(null);
  const [testingHookId, setTestingHookId] = useState<string | null>(null);
  const [hookNotice, setHookNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchIntegrationsOverview();
      setOverview(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to load integrations workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const connectorByProvider = (provider: string): IntegrationConnector | undefined =>
    overview?.connectors.find((c) => c.provider === provider);

  const openConnectorConfig = (item: ConnectorCatalogItem) => {
    const existing = connectorByProvider(item.provider);
    setEditingProvider(item.provider);
    setConnEnabled(existing ? existing.enabled : true);
    setConnLabel(existing?.workspaceLabel || '');
    setConnWebhookUrl('');
    setConnTargetLang(existing?.defaultTargetLang || 'sw');
    setConnSyncMode(existing?.syncMode || 'manual');
    setConnectorNotice(null);
  };

  const handleSaveConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProvider) return;
    setConnSaving(true);
    setConnectorNotice(null);
    try {
      const saved = await saveIntegrationConnector(editingProvider, {
        enabled: connEnabled,
        workspaceLabel: connLabel.trim(),
        webhookUrl: connWebhookUrl.trim() || undefined,
        defaultTargetLang: connTargetLang,
        syncMode: connSyncMode,
      });
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              connectors: [saved, ...prev.connectors.filter((c) => c.provider !== saved.provider)],
            }
          : prev
      );
      setEditingProvider(null);
      setConnWebhookUrl('');
      setConnectorNotice({ type: 'success', text: `Saved ${editingProvider.replace('_', ' ')} connector settings.` });
    } catch (err: any) {
      setConnectorNotice({ type: 'error', text: err?.message || 'Unable to save connector.' });
    } finally {
      setConnSaving(false);
    }
  };

  const handleTestConnector = async (provider: string) => {
    setConnTestingProvider(provider);
    setConnectorNotice(null);
    try {
      const result = await testIntegrationConnector(provider);
      setConnectorNotice({
        type: result.ok ? 'success' : 'error',
        text: `${provider.replace('_', ' ')}: ${result.summary}`,
      });
      await loadOverview();
    } catch (err: any) {
      setConnectorNotice({ type: 'error', text: err?.message || 'Connector test failed.' });
    } finally {
      setConnTestingProvider(null);
    }
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!newKeyName.trim()) {
      setError('Enter a descriptive name for the API key.');
      return;
    }
    setCreatingKey(true);
    try {
      const created = await createIntegrationApiKey(newKeyName.trim(), newKeyScopes);
      setRevealedRawKey(created.rawKey);
      setNewKeyName('');
      setOverview((prev) => (prev ? { ...prev, apiKeys: [created.record, ...prev.apiKeys] } : prev));
    } catch (err: any) {
      setError(err?.message || 'Failed to generate API key.');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeApiKey = async (id: string) => {
    try {
      await revokeIntegrationApiKey(id);
      setOverview((prev) => (prev ? { ...prev, apiKeys: prev.apiKeys.filter((k) => k.id !== id) } : prev));
    } catch (err: any) {
      setError(err?.message || 'Failed to revoke key.');
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setHookNotice(null);
    if (!hookName.trim() || !hookUrl.trim()) {
      setHookNotice({ type: 'error', text: 'Provide both webhook label and public HTTPS URL.' });
      return;
    }
    setCreatingHook(true);
    try {
      const created = await createIntegrationWebhook({
        name: hookName.trim(),
        url: hookUrl.trim(),
        events: hookEvents,
      });
      setRevealedHookSecret(created.signingSecret);
      setHookName('');
      setHookUrl('');
      setOverview((prev) => (prev ? { ...prev, webhooks: [created.webhook, ...prev.webhooks] } : prev));
    } catch (err: any) {
      setHookNotice({ type: 'error', text: err?.message || 'Failed to register webhook.' });
    } finally {
      setCreatingHook(false);
    }
  };

  const handleToggleWebhook = async (hook: IntegrationWebhook) => {
    try {
      await toggleIntegrationWebhook(hook.id, !hook.enabled);
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              webhooks: prev.webhooks.map((w) => (w.id === hook.id ? { ...w, enabled: !hook.enabled } : w)),
            }
          : prev
      );
    } catch {
      // ignore
    }
  };

  const handleDeleteWebhook = async (id: string) => {
    try {
      await deleteIntegrationWebhook(id);
      setOverview((prev) => (prev ? { ...prev, webhooks: prev.webhooks.filter((w) => w.id !== id) } : prev));
    } catch {
      // ignore
    }
  };

  const handleTestWebhook = async (id: string) => {
    setTestingHookId(id);
    setHookNotice(null);
    try {
      const result = await testIntegrationWebhook(id);
      setHookNotice({
        type: result.ok ? 'success' : 'error',
        text: `${result.summary} (${result.latencyMs}ms)`,
      });
      await loadOverview();
    } catch (err: any) {
      setHookNotice({ type: 'error', text: err?.message || 'Webhook test failed.' });
    } finally {
      setTestingHookId(null);
    }
  };

  const copyText = (id: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKeyId(id);
    setTimeout(() => setCopiedKeyId((curr) => (curr === id ? null : curr)), 2000);
  };

  const activeConnectorsCount = (overview?.connectors.filter((c) => c.enabled).length || 0) + (overview?.meetingBaas.configured ? 1 : 0);
  const apiBase = overview?.apiBaseUrl || window.location.origin;

  const sampleCurlSnippet = `curl -X POST "${apiBase}/api/gemini/translate" \\
  -H "Content-Type: application/json" \\
  -H "X-Olho-Api-Key: YOUR_OLHO_LIVE_KEY" \\
  -d '{
    "text": "Welcome to our regional partner portal",
    "sourceLang": "en",
    "targetLang": "sw",
    "tone": "Business",
    "targetRegion": "Kenya (Sheng)"
  }'`;

  return (
    <div className="max-w-6xl mx-auto py-4 px-4 space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5">
        <div>
          <h1 className="font-brand text-2xl md:text-3xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">
            Integrations &amp; Developer Hub
          </h1>
          <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0] mt-1 max-w-2xl">
            Connect Olho AI to your team messaging, CRM, and automation pipelines — or mint scoped API keys and HMAC-signed webhooks.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isDemo && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-colors whitespace-nowrap"
            >
              Sign In for Live API Keys
            </button>
          )}
        </div>
      </div>

      {/* 4-Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl">
          <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Active Connectors</p>
          <p className="text-2xl font-bold font-mono-tabular mt-1">{activeConnectorsCount}</p>
        </div>
        <div className="p-4 rounded-xl">
          <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">API Keys Issued</p>
          <p className="text-2xl font-bold font-mono-tabular mt-1">{overview?.apiKeys.length ?? 0}</p>
        </div>
        <div className="p-4 rounded-xl">
          <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Outbound Webhooks</p>
          <p className="text-2xl font-bold font-mono-tabular mt-1">{overview?.webhooks.length ?? 0}</p>
        </div>
        <div className="p-4 rounded-xl">
          <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">MeetingBaaS Bridge</p>
          <p className="text-sm font-semibold mt-2 text-emerald-600 dark:text-emerald-400">
            {overview?.meetingBaas.configured ? 'Connected · Free Forever' : 'Standby'}
          </p>
        </div>
      </div>

      {/* Segmented Navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl w-fit">
        {(
          [
            { id: 'connectors', label: 'Workspace Connectors', icon: <Blocks className="w-3.5 h-3.5" /> },
            { id: 'api-keys', label: 'API Keys & SDK', icon: <KeyRound className="w-3.5 h-3.5" /> },
            { id: 'webhooks', label: 'Outbound Webhooks', icon: <Webhook className="w-3.5 h-3.5" /> },
            { id: 'logs', label: `Delivery Logs (${overview?.deliveryLogs.length ?? 0})`, icon: <Activity className="w-3.5 h-3.5" /> },
          ] as { id: IntegrationsTab; label: string; icon: React.ReactNode }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'text-[#896A39] dark:text-[#DDBB82]'
                : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-xl text-xs text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* TAB 1: WORKSPACE CONNECTORS */}
      {activeTab === 'connectors' && (
        <div className="space-y-5">
          {connectorNotice && (
            <div
              className={`p-3 rounded-xl text-xs ${
                connectorNotice.type === 'success'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {connectorNotice.text}
            </div>
          )}

          {/* Native MeetingBaaS Bridge Row */}
          {overview && (
            <div className="p-5 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <Video className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                  <span className="font-brand text-sm font-bold">MeetingBaaS v2 Live Meeting Bridge</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {overview.meetingBaas.configured ? 'Configured & Ready' : 'Requires API Key'}
                  </span>
                </div>
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  Zoom, Google Meet, and Microsoft Teams bot ingestion with SVIX verification and 0-token processing.
                </p>
                <p className="text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] truncate">
                  Callback: {overview.meetingBaas.callbackEndpoint}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenMeetings}
                className="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span>Open Meeting Insights</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Connector Editor Drawer */}
          {editingProvider && (
            <form
              onSubmit={handleSaveConnector}
              className="p-5 rounded-xl space-y-4 animate-fade-in"
            >
              <div className="flex items-center justify-between pb-3">
                <h3 className="font-brand text-sm font-bold capitalize">
                  Configure {editingProvider.replace('_', ' ')} Integration
                </h3>
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={connEnabled}
                    onChange={(e) => setConnEnabled(e.target.checked)}
                    className="accent-[#896A39] dark:accent-[#C9A66B]"
                  />
                  <span>Enabled</span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">
                    Workspace / Channel Label
                  </label>
                  <input
                    type="text"
                    value={connLabel}
                    onChange={(e) => setConnLabel(e.target.value)}
                    placeholder={
                      CONNECTOR_CATALOG.find((c) => c.provider === editingProvider)?.placeholderLabel || 'Workspace label'
                    }
                    className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">
                    Default Target Language
                  </label>
                  <select
                    value={connTargetLang}
                    onChange={(e) => setConnTargetLang(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                  >
                    {TARGET_LANG_CHOICES.map((l) => (
                      <option key={l.code} value={l.code} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">Sync Cadence</label>
                  <select
                    value={connSyncMode}
                    onChange={(e) => setConnSyncMode(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                  >
                    <option value="manual" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">On-Demand Manual Sync</option>
                    <option value="briefs" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Auto-Push Approved Briefs</option>
                    <option value="realtime" className="bg-[#F2EFE8] dark:bg-[#1B1F20]">Real-Time Event Feed</option>
                  </select>
                </div>
              </div>

              {CONNECTOR_CATALOG.find((c) => c.provider === editingProvider)?.supportsWebhookUrl && (
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">
                    Incoming Webhook / Destination URL (optional — leave blank to keep existing saved endpoint)
                  </label>
                  <input
                    type="url"
                    value={connWebhookUrl}
                    onChange={(e) => setConnWebhookUrl(e.target.value)}
                    placeholder="https://hooks.slack.com/services/..."
                    className="w-full px-3 py-2 rounded-lg text-xs font-mono-tabular outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingProvider(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={connSaving}
                  className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-50"
                >
                  {connSaving ? 'Saving...' : 'Save Integration'}
                </button>
              </div>
            </form>
          )}

          {/* 6 Connector Grid */}
          {loading && !overview ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-44 rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {CONNECTOR_CATALOG.map((item) => {
                const state = connectorByProvider(item.provider);
                const isConnected = Boolean(state?.enabled);
                return (
                  <div
                    key={item.provider}
                    className="p-5 rounded-xl flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                        <span className="text-[#5C5447] dark:text-[#B5AEA0]">{item.category}</span>
                        <span
                          className={`font-semibold ${
                            isConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#5C5447] dark:text-[#B5AEA0]'
                          }`}
                        >
                          {isConnected ? 'Connected' : 'Not Configured'}
                        </span>
                      </div>
                      <h3 className="font-brand text-base font-bold">{item.name}</h3>
                      <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-1.5 leading-relaxed">
                        {item.description}
                      </p>

                      {state && (
                        <div className="mt-3 pt-2.5 text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] space-y-0.5">
                          <p className="truncate">Target: {state.defaultTargetLang} · {state.syncMode}</p>
                          {state.workspaceLabel && <p className="truncate">Channel: {state.workspaceLabel}</p>}
                          {state.hasWebhookUrl && <p className="truncate">Endpoint: {state.webhookUrlMasked}</p>}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => openConnectorConfig(item)}
                        className="flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        <span>{state ? 'Configure' : 'Connect'}</span>
                      </button>
                      {state && (
                        <button
                          type="button"
                          onClick={() => handleTestConnector(item.provider)}
                          disabled={connTestingProvider === item.provider}
                          className="py-2 px-3 text-[#896A39] dark:text-[#DDBB82] rounded-lg text-xs font-semibold hover:bg-[#896A39] dark:hover:bg-[#C9A66B] hover:text-[#F2EFE8] dark:hover:text-[#171B1C] transition-colors disabled:opacity-50"
                        >
                          {connTestingProvider === item.provider ? 'Testing...' : 'Test'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: API KEYS & SDK */}
      {activeTab === 'api-keys' && (
        <div className="space-y-6">
          {isDemo ? (
            <div className="p-8 rounded-xl text-center space-y-3">
              <KeyRound className="w-7 h-7 mx-auto text-[#896A39] dark:text-[#DDBB82]" />
              <h2 className="font-brand text-base font-bold">Account Sign-In Required for Live API Keys</h2>
              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] max-w-md mx-auto">
                Sign in with your Olho AI account to mint prefixed API keys billed directly to your token wallet.
              </p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg hover:bg-[#7C6236] dark:hover:bg-[#DDBB82]"
              >
                Sign In / Register
              </button>
            </div>
          ) : (
            <>
              <form
                onSubmit={handleCreateApiKey}
                className="p-6 rounded-xl space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-brand text-base font-bold">Mint New Olho API Key</h2>
                    <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                      Requests using <code className="font-mono-tabular">X-Olho-Api-Key</code> draw directly from your monthly free &amp; purchased token balance.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={newKeyName}
                    onChange={(e) => setNewKeyName(e.target.value)}
                    placeholder="Key label (e.g. Production Storefront Sync)"
                    className="flex-1 px-3 py-2 rounded-lg text-xs outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-lg text-xs">
                    {['translate', 'strategy', 'analyze'].map((sc) => (
                      <label key={sc} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newKeyScopes.includes(sc)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setNewKeyScopes((prev) => Array.from(new Set([...prev, sc])));
                            } else {
                              setNewKeyScopes((prev) => prev.filter((x) => x !== sc));
                            }
                          }}
                          className="accent-[#896A39] dark:accent-[#C9A66B]"
                        />
                        <span className="font-mono-tabular">{sc}</span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={creatingKey || !newKeyName.trim()}
                    className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-50 flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{creatingKey ? 'Generating...' : 'Generate Key'}</span>
                  </button>
                </div>

                {revealedRawKey && (
                  <div className="p-4 rounded-xl space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Copy your secret API key now — for security, it will only be displayed once.
                      </p>
                      <button
                        type="button"
                        onClick={() => copyText('new-key', revealedRawKey)}
                        className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        {copiedKeyId === 'new-key' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedKeyId === 'new-key' ? 'Copied' : 'Copy Key'}</span>
                      </button>
                    </div>
                    <code className="block text-xs font-mono-tabular break-all p-2.5 rounded-lg">
                      {revealedRawKey}
                    </code>
                  </div>
                )}
              </form>

              <div className="rounded-xl p-6 space-y-4">
                <h3 className="font-brand text-sm font-bold">Active API Keys</h3>
                {!overview?.apiKeys.length ? (
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] py-6 text-center rounded-lg">
                    No API keys created yet. Generate a key above to integrate Olho AI into your stack.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[#5C5447] dark:text-[#B5AEA0]">
                        <tr>
                          <th className="py-2.5 px-4 font-semibold">Label</th>
                          <th className="py-2.5 px-4 font-semibold">Key Prefix</th>
                          <th className="py-2.5 px-4 font-semibold">Scopes</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Requests</th>
                          <th className="py-2.5 px-4 font-semibold">Last Used</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Revoke</th>
                        </tr>
                      </thead>
                      <tbody className="">
                        {overview.apiKeys.map((k: IntegrationApiKey) => (
                          <tr key={k.id}>
                            <td className="py-2.5 px-4 font-semibold">{k.name}</td>
                            <td className="py-2.5 px-4 font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">{k.keyPrefix}</td>
                            <td className="py-2.5 px-4 font-mono-tabular">{k.scopes.join(', ')}</td>
                            <td className="py-2.5 px-4 text-right font-mono-tabular">{k.requestCount.toLocaleString()}</td>
                            <td className="py-2.5 px-4 font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                              {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleDateString() : 'Never'}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleRevokeApiKey(k.id)}
                                className="p-1 text-[#5C5447] dark:text-[#B5AEA0] hover:text-red-500"
                                title="Revoke API key"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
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

          {/* Quickstart Snippet */}
          <div className="rounded-xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-brand text-sm font-bold">REST API Quickstart</h3>
              <button
                type="button"
                onClick={() => copyText('curl-snippet', sampleCurlSnippet)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5"
              >
                {copiedKeyId === 'curl-snippet' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKeyId === 'curl-snippet' ? 'Copied' : 'Copy cURL'}</span>
              </button>
            </div>
            <pre className="p-4 rounded-xl text-[#F2EFE8] text-xs font-mono-tabular overflow-x-auto leading-relaxed">
              {sampleCurlSnippet}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 3: OUTBOUND WEBHOOKS */}
      {activeTab === 'webhooks' && (
        <div className="space-y-6">
          {isDemo ? (
            <div className="p-8 rounded-xl text-center space-y-3">
              <Webhook className="w-7 h-7 mx-auto text-[#896A39] dark:text-[#DDBB82]" />
              <h2 className="font-brand text-base font-bold">Account Sign-In Required for Outbound Webhooks</h2>
              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] max-w-md mx-auto">
                Sign in with your Olho AI account to register signed webhook receivers and run live delivery tests.
              </p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg hover:bg-[#7C6236] dark:hover:bg-[#DDBB82]"
              >
                Sign In / Register
              </button>
            </div>
          ) : (
            <>
              {hookNotice && (
                <div
                  className={`p-3 rounded-xl text-xs ${
                    hookNotice.type === 'success'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {hookNotice.text}
                </div>
              )}

              <form
                onSubmit={handleCreateWebhook}
                className="p-6 rounded-xl space-y-4"
              >
                <div>
                  <h2 className="font-brand text-base font-bold">Register Signed Outbound Webhook</h2>
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                    Every delivery includes an <code className="font-mono-tabular">X-Olho-Signature</code> HMAC-SHA256 header.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={hookName}
                    onChange={(e) => setHookName(e.target.value)}
                    placeholder="Endpoint name (e.g. Operations CRM Listener)"
                    className="px-3 py-2 rounded-lg text-xs outline-none"
                  />
                  <input
                    type="url"
                    value={hookUrl}
                    onChange={(e) => setHookUrl(e.target.value)}
                    placeholder="https://api.yourdomain.com/webhooks/olho"
                    className="px-3 py-2 rounded-lg text-xs font-mono-tabular outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {WEBHOOK_EVENT_OPTIONS.map((ev) => (
                      <label key={ev} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hookEvents.includes(ev)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setHookEvents((prev) => Array.from(new Set([...prev, ev])));
                            } else {
                              setHookEvents((prev) => prev.filter((x) => x !== ev));
                            }
                          }}
                          className="accent-[#896A39] dark:accent-[#C9A66B]"
                        />
                        <span className="font-mono-tabular">{ev}</span>
                      </label>
                    ))}
                  </div>

                  <button
                    type="submit"
                    disabled={creatingHook}
                    className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{creatingHook ? 'Registering...' : 'Add Endpoint'}</span>
                  </button>
                </div>

                {revealedHookSecret && (
                  <div className="p-4 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Signing secret created — copy once to verify HMAC-SHA256 signatures on your server.
                      </p>
                      <button
                        type="button"
                        onClick={() => copyText('hook-secret', revealedHookSecret)}
                        className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiedKeyId === 'hook-secret' ? 'Copied' : 'Copy Secret'}</span>
                      </button>
                    </div>
                    <code className="block text-xs font-mono-tabular break-all">{revealedHookSecret}</code>
                  </div>
                )}
              </form>

              <div className="rounded-xl p-6 space-y-4">
                <h3 className="font-brand text-sm font-bold">Configured Webhook Receivers</h3>
                {!overview?.webhooks.length ? (
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] py-6 text-center rounded-lg">
                    No outbound webhooks configured yet.
                  </p>
                ) : (
                  <div className="rounded-xl">
                    {overview.webhooks.map((hook: IntegrationWebhook) => (
                      <div key={hook.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-semibold">{hook.name}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                hook.enabled
                                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                  : 'text-[#5C5447] dark:text-[#B5AEA0]'
                              }
                            >
                              {hook.enabled ? 'Active' : 'Paused'}
                            </span>
                            {hook.lastStatus !== null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                                  Last HTTP {hook.lastStatus}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-xs font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0] truncate">
                            {hook.url}
                          </p>
                          <p className="text-[11px] font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                            Events: {hook.events.join(' · ')}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleTestWebhook(hook.id)}
                            disabled={testingHookId === hook.id}
                            className="px-3 py-1.5 text-[#896A39] dark:text-[#DDBB82] rounded-lg text-xs font-semibold hover:bg-[#896A39] dark:hover:bg-[#C9A66B] hover:text-[#F2EFE8] dark:hover:text-[#171B1C] transition-colors flex items-center gap-1.5"
                          >
                            <Send className="w-3 h-3" />
                            <span>{testingHookId === hook.id ? 'Sending...' : 'Send Test'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleWebhook(hook)}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                          >
                            {hook.enabled ? 'Pause' : 'Resume'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteWebhook(hook.id)}
                            className="p-1.5 text-[#5C5447] dark:text-[#B5AEA0] hover:text-red-500"
                            title="Delete webhook"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: DELIVERY LOGS */}
      {activeTab === 'logs' && (
        <div className="rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-brand text-base font-bold">Outbound Delivery &amp; Test Logs</h2>
              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                Real HTTP status codes, latencies, and verification summaries from webhook &amp; connector tests.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold"
            >
              Refresh
            </button>
          </div>

          {!overview?.deliveryLogs.length ? (
            <div className="py-10 text-center rounded-xl text-xs text-[#5C5447] dark:text-[#B5AEA0]">
              No test or webhook dispatches logged yet. Test a connector or webhook to inspect delivery telemetry.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="text-[#5C5447] dark:text-[#B5AEA0]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Target</th>
                    <th className="py-2.5 px-4 font-semibold">Event</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Latency</th>
                    <th className="py-2.5 px-4 font-semibold">Summary</th>
                    <th className="py-2.5 px-4 font-semibold">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="">
                  {overview.deliveryLogs.map((log: IntegrationDeliveryLog) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 font-semibold capitalize">{log.targetName.replace('_', ' ')}</td>
                      <td className="py-2.5 px-4 font-mono-tabular">{log.event}</td>
                      <td
                        className={`py-2.5 px-4 font-mono-tabular font-semibold ${
                          log.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
                        }`}
                      >
                        {log.statusCode ?? (log.ok ? 'OK' : 'FAIL')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">
                        {log.latencyMs !== null ? `${log.latencyMs}ms` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-[#5C5447] dark:text-[#B5AEA0]">{log.responseSummary}</td>
                      <td className="py-2.5 px-4 font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default IntegrationsHub;
