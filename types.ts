
import type React from 'react';

export type TranslationMode = 'chat' | 'script' | 'book' | 'meetings' | 'email' | 'transcriber' | 'studio';

export type TranscriptionStyle = 'normal' | 'interview';

export type View =
  | 'home'
  | 'chat'
  | 'library'
  | 'pricing'
  | 'payment'
  | 'terms'
  | 'privacy'
  | 'contact'
  | 'paymentSuccess'
  | 'live'
  | 'liveTranslate'
  | 'docAnalyzer'
  | 'decisionScorer'
  | 'smartSearch'
  | 'research'
  | 'about'
  | 'demo'
  | 'useCases'
  | 'testimonials'
  | 'profile'
  | 'onboarding';

export type MeetingMode = 'agent' | 'live' | 'upload' | 'schedule';

export interface GeolocationCoordinates {
  latitude: number;
  longitude: number;
}

export interface Language {
  code: string;
  name:string;
}

export interface Tone {
  name: string;
  emoji: string;
  description: string;
}

export interface GlottologData {
    family: string;
    parent: string;
    glottocode: string;
    features: string;
}

export interface LinguisticAnalysis {
  structural: {
    tonality?: string;
    nounClasses?: string;
    phonetics?: string;
    grammarNotes?: string;
  };
  sociolinguistic: {
    intellectualization?: string; // e.g. usage of indigenous technical terms vs loanwords
    translanguaging?: string; // e.g. code-switching notes
    culturalContext?: string; // The "African Linguistic Gaze"
  };
  glottolog?: GlottologData;
}

export interface TranslationResult {
  directTranslation: string;
  culturallyAwareTranslation: string;
  explanation: string;
  pronunciation?: string;
  original?: string;
  linguisticAnalysis?: LinguisticAnalysis;
}

export interface EmailLocalizationResult {
  subject: string;
  body: string;
  culturalTips: string[];
}

export interface MessageAttachment {
    name: string;
    type: string;
}

export interface GroundingSource {
    uri: string;
    title: string;
}

export interface ChatMessage {
  id: number;
  conversation_id: number;
  role: 'user' | 'ai';
  originalText: string;
  translation?: TranslationResult;
  rating?: 'good' | 'bad';
  attachments?: MessageAttachment[];
  groundingSources?: GroundingSource[];
  imageURL?: string;
  originalAudioFileName?: string;
  isOfflineTranslation?: boolean;
  created_at: string;
}

export interface AfriTranslateModel {
  name: string;
  price?: string;
  features?: string[];
  isFeatured?: boolean;
}

export interface Conversation {
  id: number;
  user_id: string;
  title: string;
  messages: ChatMessage[];
  source_lang: string;
  target_lang: string;
  tone: string;
  created_at: string;
}

export interface AddOn {
  name: string;
  description: string;
  price: string;
  icon: React.FC<{className?: string}>;
  features?: string[];
}

export type LibraryItemType = 'Proverb' | 'Idiom' | 'Word' | 'Phrase' | 'Sentence' | 'Paragraph';

export interface LibraryItem {
  id: number;
  type: LibraryItemType;
  text: string;
  source: string;
  target: string;
  tone: string;
  meaning: string;
  audioUrl?: string; // URL for the recorded voice input
}

export type UserPlan = 'Free' | 'Basic' | 'Premium' | 'Training' | 'Entreprise';

export type UserRole = 'user' | 'admin';

export interface User {
  id: string; // Supabase auth user id (UUID)
  name: string;
  email: string;
  role: UserRole;
  plan: UserPlan;
  bio?: string;
  profession?: string;
  interests?: string;
  goals?: string;
  onboarding_completed?: boolean;
  team_members?: string[];
  trial_start_date?: string; // ISO string for trial start
}

export interface ScheduledMeeting {
    id: number;
    user_id: string;
    title: string;
    meeting_link?: string;
    scheduled_at: string; // ISO timestamp
    created_at: string;
}

// --- Meeting Insights Types --- //
export interface ActionItem {
    task: string;
    owner: string;
    deadline: string;
    priority: 'High' | 'Medium' | 'Low';
}

export interface MeetingAnalysisResult {
    summary: string;
    keyPoints: string[];
    decisions: string[];
    actionItems: ActionItem[];
    culturalInsights: string; // Cultural Context/Etiquette observed
    sentiment: 'Positive' | 'Neutral' | 'Negative' | 'Tensile';
    sentimentScore: number; // 0 to 100
}

export type MeetingAgentProvider = 'gladia' | 'deepgram' | 'assemblyai' | 'speechmatics' | 'soniox' | 'elevenlabs';
export type MeetingStreamingMode = 'transcription' | 'audio' | 'none';

export interface MeetingUtterance {
    speaker: string;
    text: string;
    start?: number;
    end?: number;
    confidence?: number;
    language?: string;
}

export interface MeetingSpeakerState {
    name: string;
    id: number | null;
    timestamp: number;
    isSpeaking: boolean;
}

export interface MeetingChatMessage {
    message_id: string;
    sender_name: string;
    text: string;
    sent_at: string;
}

export interface MeetingBotRecord {
    bot_id: string;
    bot_name: string;
    meeting_url: string;
    platform: 'zoom' | 'meet' | 'teams' | 'unknown';
    status: string;
    status_history: { code: string; created_at: string; error_message?: string }[];
    transcription_provider: string;
    streaming_mode: MeetingStreamingMode;
    stream_session_active: boolean;
    interim_text: string;
    live_utterances: MeetingUtterance[];
    transcript_text: string;
    speakers: MeetingSpeakerState[];
    participants: any[];
    chat_messages: MeetingChatMessage[];
    artifacts: {
        transcription?: string;
        raw_transcription?: string;
        mp4?: string;
        audio?: string;
        diarization?: string;
        chat_messages?: string;
    };
    duration_seconds?: number;
    error_message?: string;
    created_at: string;
    updated_at: string;
}

export interface MeetingWebhookLog {
    id: string;
    event: string;
    bot_id?: string;
    status_code?: string;
    summary: string;
    received_at: string;
    source: 'webhook' | 'callback' | 'stream';
}

export interface MeetingAgentConfig {
    configured: boolean;
    webhookEndpoint: string;
    callbackEndpoint: string;
    streamWsEndpoint: string;
    hasWebhookSecret: boolean;
    activeBotsCount: number;
}

// --- Script Translator AI Toolkit Types --- //
export type AiAnalysisTool = 'synopsis' | 'characters' | 'cultural' | 'audience' | 'scene_breakdown' | 'casting_sheet' | 'dubbing_script' | 'storyboard';

export interface Synopsis {
  logline: string;
  synopsis: string;
}

export interface CharacterProfile {
  name: string;
  description: string;
  motivation: string;
  emotionalArc: string;
}

export interface CulturalAdaptation {
  original: string;
  adapted: string;
  reason: string;
}

export interface CulturalReport {
  summary: string;
  adaptations: CulturalAdaptation[];
}

export interface AudienceReception {
  targetDemographic: string;
  keyStrengths: string[];
  potentialChallenges: string[];
  genreAppeal: string;
}

export interface SceneBreakdown {
  sceneNumber: number;
  slugline: string;
  location: string;
  time: string;
  characters: string[];
  estimatedDuration: string;
}

export interface CastingSide {
  role: string;
  ageRange: string;
  gender: string;
  ethnicity: string;
  bio: string;
  requirements: string[];
}

export interface DubbingLine {
  original: string;
  translated: string;
  timecode: string;
  lipSyncNote: string;
}

export interface StoryboardPanel {
  sceneNumber: number;
  description: string;
  cameraAngle: string;
  visualPrompt: string;
}

// --- Book Translator Types --- //
export type BookGenre = 'Literary Fiction' | 'Academic' | 'Business' | 'Religious' | 'Children' | 'Poetry' | 'Non-Fiction';
export type BookTranslationStyle = 'Literal' | 'Adaptive' | 'Culturally-Localized';
export type BookDialect = 'Standard' | 'Regional' | 'Indigenous';

export interface BookTranslationConfig {
    culturalContext: string;
    genre: BookGenre;
    style: BookTranslationStyle;
    dialect: BookDialect;
}

export type AnnotationType = 'idiom' | 'cultural' | 'proverb' | 'entity';

export interface BookAnnotation {
    originalPhrase: string;
    type: AnnotationType;
    explanation: string;
}

export interface TranslationMetrics {
    culturalAccuracy: number;
    idiomPreservation: number;
    readability: number;
    localizationDepth: number;
}
