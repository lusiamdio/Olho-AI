import type {
  TranslationResult,
  EmailLocalizationResult,
  Synopsis,
  CharacterProfile,
  CulturalReport,
  AudienceReception,
  TranscriptionStyle,
  BookTranslationConfig,
  BookAnnotation,
  TranslationMetrics,
  SceneBreakdown,
  CastingSide,
  DubbingLine,
  StoryboardPanel,
  MeetingAnalysisResult,
} from '../types';
import { GLOTTOLOG_METADATA } from '../constants';

async function postJson<T>(url: string, body: any): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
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

export async function translateScript(
  scriptText: string,
  sourceLang: string,
  targetLang: string,
  tone: string,
  targetRegion?: string
): Promise<string> {
  const res = await postJson<{ text: string }>('/api/gemini/translate-script', {
    scriptText,
    sourceLang,
    targetLang,
    tone,
    targetRegion,
  });
  return res.text || '';
}

export async function translateBook(
  bookText: string,
  sourceLang: string,
  targetLang: string,
  tone: string,
  config: BookTranslationConfig,
  onProgress: (progress: number, chunk: string, notes: string, annotations: BookAnnotation[], metrics: TranslationMetrics) => void
): Promise<void> {
  const chunkSize = 4000;
  const chunks: string[] = [];
  for (let i = 0; i < bookText.length; i += chunkSize) {
    chunks.push(bookText.slice(i, i + chunkSize));
  }

  for (let i = 0; i < chunks.length; i++) {
    try {
      const result = await postJson<any>('/api/gemini/translate-book-chunk', {
        chunkText: chunks[i],
        chunkIndex: i,
        totalChunks: chunks.length,
        sourceLang,
        targetLang,
        tone,
        config,
      });
      const translationText = result.translation || '';
      onProgress(
        Math.round(((i + 1) / chunks.length) * 100),
        translationText + '\n\n',
        result.notes ? `**Chunk ${i + 1} Notes:**\n${result.notes}\n\n` : '',
        result.annotations || [],
        result.metrics || { culturalAccuracy: 0, idiomPreservation: 0, readability: 0, localizationDepth: 0 }
      );
    } catch (err) {
      console.error('Chunk translation error', err);
      onProgress(
        Math.round(((i + 1) / chunks.length) * 100),
        `[Error translating chunk ${i + 1}. Original text retained.]\n${chunks[i]}\n\n`,
        `Error: ${err instanceof Error ? err.message : `Failed to process chunk ${i + 1}.`}`,
        [],
        { culturalAccuracy: 0, idiomPreservation: 0, readability: 0, localizationDepth: 0 }
      );
    }
  }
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

export async function generateSynopsis(scriptText: string, targetLang: string): Promise<Synopsis> {
  return postJson<Synopsis>('/api/gemini/script-analysis', { tool: 'synopsis', scriptText, targetLang });
}

export async function analyzeCharacters(scriptText: string, targetLang: string): Promise<CharacterProfile[]> {
  return postJson<CharacterProfile[]>('/api/gemini/script-analysis', { tool: 'characters', scriptText, targetLang });
}

export async function generateCulturalReport(
  original: string,
  translated: string,
  sourceLang: string,
  targetLang: string
): Promise<CulturalReport> {
  return postJson<CulturalReport>('/api/gemini/script-analysis', {
    tool: 'cultural',
    scriptText: original,
    translatedText: translated,
    sourceLang,
    targetLang,
  });
}

export async function analyzeAudienceReception(scriptText: string, targetLang: string): Promise<AudienceReception> {
  return postJson<AudienceReception>('/api/gemini/script-analysis', { tool: 'audience', scriptText, targetLang });
}

export async function analyzeSceneBreakdown(scriptText: string): Promise<SceneBreakdown[]> {
  return postJson<SceneBreakdown[]>('/api/gemini/script-analysis', { tool: 'scene_breakdown', scriptText });
}

export async function generateCastingSide(scriptText: string): Promise<CastingSide[]> {
  return postJson<CastingSide[]>('/api/gemini/script-analysis', { tool: 'casting_sheet', scriptText });
}

export async function generateDubbingGuide(scriptText: string, targetLang: string): Promise<DubbingLine[]> {
  return postJson<DubbingLine[]>('/api/gemini/script-analysis', { tool: 'dubbing_script', scriptText, targetLang });
}

export async function generateStoryboardPrompts(scriptText: string): Promise<StoryboardPanel[]> {
  return postJson<StoryboardPanel[]>('/api/gemini/script-analysis', { tool: 'storyboard', scriptText });
}

export async function getBatchTranslations(
  texts: string[],
  sourceLang: string,
  targetLang: string,
  tone: string,
  context: string,
  targetRegion?: string,
  options?: { glossaryTerms?: GlossaryTerm[]; assetType?: string }
): Promise<TranslationResult[]> {
  const glottologInfo = GLOTTOLOG_METADATA[targetLang] || null;
  return postJson<TranslationResult[]>('/api/gemini/batch-translate', {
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
}
