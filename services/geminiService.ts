import type {
  TranslationResult,
  EmailLocalizationResult,
  TranscriptionStyle,
  MeetingAnalysisResult,
  LocalizationAuthenticityReport,
} from '../types';
import { GLOTTOLOG_METADATA } from '../constants';
import {
  authorizedFetch,
  getAccessToken,
  isDemoModeActive,
  runPublicShowcaseTranslate,
  safeParseJson,
} from './tokenClient';

async function postJson<T>(url: string, body: any): Promise<T> {
  const res = await authorizedFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await safeParseJson<any>(res);
  if (!res.ok || data?._convertedFromHtml) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

async function fileToBase64(file: File): Promise<{ mimeType: string; data: string }> {
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
  return { mimeType: file.type || 'application/octet-stream', data };
}

export interface GlossaryTerm {
  source: string;
  target: string;
  lockVerbatim?: boolean;
  notes?: string;
}

export interface LocalizationStrategyResponse {
  strategyBrief: {
    executiveFraming: string;
    stakeholderHierarchyNotes: string;
    launchReadinessSummary: string;
    channelCadence: { channel: string; recommendation: string; timing: string }[];
    culturalAndRegulatoryRisks: {
      severity: 'High' | 'Medium' | 'Low';
      market: string;
      risk: string;
      mitigation: string;
    }[];
  };
  marketVariants: {
    targetLang: string;
    targetRegion: string;
    localizedCopy: string;
    literalBackTranslation: string;
    glossaryCompliance: 'Verified' | 'Partial' | 'No Rules';
    glossaryNotes?: string;
    culturalRationale: string;
  }[];
  authenticityEvaluation?: LocalizationAuthenticityReport;
}

export interface BatchTranslationWithAuthResult {
  items: TranslationResult[];
  authenticityEvaluation?: LocalizationAuthenticityReport;
}

export async function getNuancedTranslation(
  text: string,
  sourceLang: string,
  targetLang: string,
  tone: string,
  attachments: File[] = [],
  targetRegion?: string,
  options?: {
    glossaryTerms?: GlossaryTerm[];
    assetType?: string;
    includeBackTranslation?: boolean;
  }
): Promise<TranslationResult> {
  const encodedAttachments = await Promise.all(attachments.map(fileToBase64));
  const glottologInfo = GLOTTOLOG_METADATA[targetLang] || null;
  return postJson<TranslationResult>('/api/gemini/translate', {
    text,
    sourceLang,
    targetLang,
    tone,
    targetRegion,
    glottologInfo,
    attachments: encodedAttachments,
    glossaryTerms: options?.glossaryTerms,
    assetType: options?.assetType,
    includeBackTranslation: options?.includeBackTranslation,
  });
}

export async function getShowcaseTranslation(
  text: string,
  targetLang: string,
  tone: string = 'Business',
  targetRegion?: string
): Promise<TranslationResult> {
  const token = await getAccessToken();
  if (token || isDemoModeActive()) {
    return getNuancedTranslation(text, 'en', targetLang, tone, [], targetRegion);
  }
  return runPublicShowcaseTranslate({ text, targetLang, tone, targetRegion });
}

export async function runLocalizationStrategy(payload: {
  text: string;
  sourceLang: string;
  targetMarkets: { langCode: string; langName: string; region: string }[];
  tone: string;
  assetType: string;
  context?: string;
  glossaryTerms?: GlossaryTerm[];
  includeBackTranslation?: boolean;
}): Promise<LocalizationStrategyResponse> {
  return postJson<LocalizationStrategyResponse>('/api/studio/strategy', payload);
}

export async function localizeEmail(
  subject: string,
  body: string,
  targetLang: string,
  tone: string,
  context: string,
  targetRegion?: string
): Promise<EmailLocalizationResult> {
  return postJson<EmailLocalizationResult>('/api/gemini/localize-email', {
    subject,
    body,
    targetLang,
    tone,
    context,
    targetRegion,
  });
}

export async function textToSpeech(text: string, voiceName: string = 'Kore'): Promise<string> {
  const res = await postJson<{ audioBase64: string }>('/api/gemini/tts', { text, voiceName });
  return res.audioBase64 || '';
}

export async function transcribeAudio(audioFile: File, style: TranscriptionStyle = 'normal'): Promise<string> {
  const encoded = await fileToBase64(audioFile);
  const res = await postJson<{ text: string }>('/api/gemini/transcribe', {
    mimeType: encoded.mimeType,
    data: encoded.data,
    style,
  });
  return res.text || '';
}

export async function summarizeMeeting(
  transcript: string,
  _meetingLink?: string,
  summaryLangName: string = 'English'
): Promise<MeetingAnalysisResult> {
  return postJson<MeetingAnalysisResult>('/api/gemini/summarize-meeting', {
    transcript,
    summaryLangName,
  });
}

export async function getBatchTranslations(
  texts: string[],
  sourceLang: string,
  targetLang: string,
  tone: string,
  context: string,
  targetRegion?: string,
  options?: { glossaryTerms?: GlossaryTerm[]; assetType?: string }
): Promise<BatchTranslationWithAuthResult> {
  const glottologInfo = GLOTTOLOG_METADATA[targetLang] || null;
  const raw = await postJson<TranslationResult[] | BatchTranslationWithAuthResult>('/api/gemini/batch-translate', {
    texts,
    sourceLang,
    targetLang,
    tone,
    context,
    targetRegion,
    glottologInfo,
    glossaryTerms: options?.glossaryTerms,
    assetType: options?.assetType,
  });
  if (Array.isArray(raw)) {
    return { items: raw, authenticityEvaluation: raw[0]?.authenticityEvaluation };
  }
  return {
    items: Array.isArray(raw?.items) ? raw.items : [],
    authenticityEvaluation: raw?.authenticityEvaluation,
  };
}
