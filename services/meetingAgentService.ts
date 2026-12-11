import type {
  MeetingAgentConfig,
  MeetingAgentProvider,
  MeetingAnalyticsResponse,
  MeetingBotRecord,
  MeetingStreamingMode,
  MeetingUtterance,
  MeetingWebhookLog,
} from '../types';
import { authorizedFetch, safeParseJson } from './tokenClient';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await authorizedFetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const data = await safeParseJson<any>(res);
  if (!res.ok || data?._convertedFromHtml) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export async function getMeetingAgentConfig(): Promise<MeetingAgentConfig> {
  return apiJson<MeetingAgentConfig>('/api/meeting-agent/config');
}

export async function getMeetingAnalytics(): Promise<MeetingAnalyticsResponse> {
  return apiJson<MeetingAnalyticsResponse>('/api/meeting-agent/analytics');
}

export async function listMeetingBots(): Promise<{
  bots: MeetingBotRecord[];
  logs: MeetingWebhookLog[];
  note?: string | null;
}> {
  return apiJson('/api/meeting-agent/bots');
}

export async function deployMeetingBot(payload: {
  meetingUrl: string;
  botName?: string;
  transcriptionProvider?: MeetingAgentProvider;
  transcriptionLanguage?: string;
  customVocabulary?: string[];
  enableSummary?: boolean;
  enableStreaming?: boolean;
  streamingMode?: MeetingStreamingMode;
  enableCallback?: boolean;
  recordingMode?: 'speaker_view' | 'gallery_view' | 'audio_only';
  requestedBy?: string;
}): Promise<{ bot: MeetingBotRecord }> {
  return apiJson('/api/meeting-agent/bots', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function scheduleMeetingBot(payload: {
  meetingUrl: string;
  botName?: string;
  joinAt: string;
  transcriptionProvider?: MeetingAgentProvider;
}): Promise<any> {
  return apiJson('/api/meeting-agent/bots/scheduled', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function refreshMeetingBot(botId: string): Promise<{ bot: MeetingBotRecord }> {
  return apiJson(`/api/meeting-agent/bots/${encodeURIComponent(botId)}`);
}

export async function fetchBotTranscript(botId: string): Promise<{
  transcriptText: string;
  utterances: MeetingUtterance[];
  rawSummary?: string;
  languages?: string[];
  source: 'artifact' | 'live_stream';
  bot: MeetingBotRecord;
}> {
  return apiJson(`/api/meeting-agent/bots/${encodeURIComponent(botId)}/transcript`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function leaveMeetingBot(botId: string): Promise<{ bot: MeetingBotRecord }> {
  return apiJson(`/api/meeting-agent/bots/${encodeURIComponent(botId)}/leave`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function retryMeetingBotCallback(botId: string): Promise<any> {
  return apiJson(`/api/meeting-agent/bots/${encodeURIComponent(botId)}/retry-callback`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function resendMeetingBotWebhook(botId: string): Promise<any> {
  return apiJson(`/api/meeting-agent/bots/${encodeURIComponent(botId)}/resend-webhook`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}
