
import type React from 'react';

export type TranslationMode = 'chat' | 'meetings' | 'email' | 'transcriber' | 'studio';

export type TranscriptionStyle = 'normal' | 'interview';

export type View =
  | 'home'
  | 'chat'
  | 'library'
  | 'pricing'
  | 'integrations'
  | 'contracts'
  | 'payment'
  | 'terms'
  | 'privacy'
  | 'contact'
  | 'paymentSuccess'
  | 'live'
  | 'liveTranslate'
  | 'docAnalyzer'
  | 'researchPipeline'
  | 'about'
  | 'demo'
  | 'useCases'
  | 'testimonials'
  | 'profile'
  | 'onboarding';

export type MeetingMode = 'agent' | 'analytics' | 'live' | 'upload' | 'schedule';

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

export interface LocalizationAuthenticityReport {
  overallScore: number;
  verdict: 'Verified Authentic' | 'Conditional — Review Register' | 'Low Authenticity';
  dimensions: {
    culturalAuthenticity: number;
    linguisticPrecision: number;
    meaningFidelity: number;
    hallucinationResistance: number;
    glossaryCompliance: number;
  };
  benchmarkPack: string;
  matchedCriteria: string[];
  auditorRationale: string;
  authenticityGaps: string;
  hardwareTelemetry: {
    generationLatencyMs: number;
    evaluationLatencyMs: number;
    tokensPerSec: number;
    estimatedCostPer1kUsd: number;
    hostCpuCores: number;
    hostArch: string;
  };
  continuousMonitoring: {
    runId: string;
    priorAverageScore: number | null;
    driftDelta: number;
    driftDetected: boolean;
    driftMessage: string | null;
  };
  attestation: {
    reportCode: string;
    payloadHash: string;
    signatureHmac: string;
    verifyUrl: string | null;
  } | null;
}

export interface TranslationResult {
  directTranslation: string;
  culturallyAwareTranslation: string;
  explanation: string;
  pronunciation?: string;
  original?: string;
  linguisticAnalysis?: LinguisticAnalysis;
  authenticityEvaluation?: LocalizationAuthenticityReport;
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

export type LibraryItemType = 'Proverb' | 'Idiom' | 'Word' | 'Phrase' | 'Sentence' | 'Paragraph' | 'Business' | 'Legal';

export interface LibraryItem {
  id: number | string;
  type: LibraryItemType;
  text: string;
  source: string;
  target: string;
  tone: string;
  meaning: string;
  audioUrl?: string;
  region?: string;
  domain?: string;
  etymology?: string;
  exampleTranslation?: string;
  isCustom?: boolean;
}

export interface UserPreferences {
  userId: string;
  defaultSourceLang: string;
  defaultTargetLang: string;
  defaultRegion: string;
  defaultTone: string;
  autoBackTranslation: boolean;
  preservePlaceholders: boolean;
  includePhonetics: boolean;
  lowBalanceAlert: number;
  updatedAt: string;
}

export interface UserGlossaryTerm {
  id: string;
  userId: string;
  source: string;
  target: string;
  lockVerbatim: boolean;
  notes: string;
  createdAt: string;
}

export interface CustomLibraryEntry {
  id: string;
  userId: string;
  type: LibraryItemType | string;
  text: string;
  source: string;
  target: string;
  tone: string;
  meaning: string;
  domain: string;
  createdAt: string;
}

export interface IntegrationApiKey {
  id: string;
  userId: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  requestCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface IntegrationWebhook {
  id: string;
  userId: string;
  name: string;
  url: string;
  events: string[];
  signingSecretMasked: string;
  enabled: boolean;
  lastStatus: number | null;
  lastTriggeredAt: string | null;
  createdAt: string;
}

export interface IntegrationConnector {
  id: string;
  userId: string;
  provider: string;
  enabled: boolean;
  workspaceLabel: string;
  webhookUrlMasked: string;
  hasWebhookUrl: boolean;
  defaultTargetLang: string;
  syncMode: string;
  lastTestedAt: string | null;
  lastStatus: string | null;
  updatedAt: string;
}

export interface IntegrationDeliveryLog {
  id: string;
  userId: string;
  targetType: 'webhook' | 'connector';
  targetName: string;
  event: string;
  statusCode: number | null;
  latencyMs: number | null;
  ok: boolean;
  responseSummary: string;
  createdAt: string;
}

export type UserPlan = 'Free' | 'Pro Tokens' | 'Basic' | 'Premium' | 'Training' | 'Entreprise';

export type UserRole = 'user' | 'admin';

export interface TokenWallet {
  userId: string;
  email: string | null;
  plan: string;
  monthlyFreeAllowance: number;
  monthlyFreeRemaining: number;
  monthlyPeriod: string;
  purchasedTokens: number;
  availableTokens: number;
  totalTokensConsumed: number;
  totalRequests: number;
  updatedAt: string;
}

export interface TokenTransaction {
  id: string;
  userId: string;
  kind: 'monthly_grant' | 'usage' | 'topup';
  tokensDelta: number;
  amountUsdCents: number;
  provider: string;
  externalRef: string | null;
  description: string;
  createdAt: string;
}

export interface BillingConfig {
  stripeConfigured: boolean;
  paypalConfigured: boolean;
  paypalClientId: string | null;
  paypalEnv: 'live' | 'sandbox';
  eftConfigured: boolean;
  eftDetails: {
    bankName: string;
    accountName: string;
    accountNumber: string;
    branchCode: string;
  } | null;
  currency: 'USD';
  tokensPerPack: number;
  packPriceUsdCents: number;
  freeMonthlyTokens: number;
}

export interface User {
  id: string; // Supabase auth user id (UUID)
  name: string;
  email: string;
  role: UserRole;
  plan: UserPlan;
  token_balance?: number;
  purchased_tokens?: number;
  company_name?: string;
  job_role?: string;
  phone?: string;
  country?: string;
  company_address?: string;
  bio?: string;
  profession?: string;
  interests?: string;
  goals?: string;
  onboarding_completed?: boolean;
  team_members?: string[];
  trial_start_date?: string; // ISO string for trial start
}

export interface SignUpPayload {
  name: string;
  email: string;
  password: string;
  companyName: string;
  jobRole: string;
  phone: string;
  country: string;
  companyAddress: string;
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
    transcription_language?: string;
    languages?: string[];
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

export interface MeetingLanguageSummaryStat {
    languageCode: string;
    languageName: string;
    meetingsCount: number;
    processedSeconds: number;
    processedMinutes: number;
    sharePercent: number;
    utterancesCount: number;
    speakersCount: number;
}

export interface MeetingSpeakerLanguageStat {
    speaker: string;
    languageCode: string;
    languageName: string;
    talkSeconds: number;
    talkMinutes: number;
    utterancesCount: number;
    wordCount: number;
    sharePercent: number;
}

export interface MeetingSessionSpeakerStat {
    speaker: string;
    languageCode: string;
    languageName: string;
    talkSeconds: number;
    utterancesCount: number;
    wordCount: number;
}

export interface MeetingProcessedSessionStat {
    id: string;
    title: string;
    source: 'agent' | 'live' | 'upload';
    platform: string;
    status: string;
    primaryLanguageCode: string;
    primaryLanguageName: string;
    languages: string[];
    processedSeconds: number;
    processedMinutes: number;
    speakersCount: number;
    utterancesCount: number;
    createdAt: string;
    meetingUrl?: string;
    transcriptText?: string;
    speakerBreakdown: MeetingSessionSpeakerStat[];
}

export interface MeetingAnalyticsResponse {
    totalMinutes: number;
    totalSeconds: number;
    totalMeetings: number;
    totalLanguages: number;
    totalSpeakers: number;
    byLanguage: MeetingLanguageSummaryStat[];
    bySpeakerAcrossLanguages: MeetingSpeakerLanguageStat[];
    sessions: MeetingProcessedSessionStat[];
    note?: string | null;
}

// --- Contracts (54 African Jurisdictions) Types --- //
export interface AfricanJurisdiction {
    code: string;
    name: string;
    region: 'North Africa' | 'West Africa' | 'East Africa' | 'Central Africa' | 'Southern Africa';
    legalSystem: string;
    governingLawDefault: string;
    currency: string;
    primaryLanguages: string[];
    arbitrationBody: string;
    executionNote: string;
}

export type ContractStatus = 'draft' | 'sent' | 'viewed' | 'signed' | 'declined';
export type ContractDirection = 'outbound' | 'inbound';

export interface ContractClause {
    id: string;
    heading: string;
    body: string;
}

export interface ContractInteractionEvent {
    id: string;
    contractId: string;
    eventType:
        | 'created'
        | 'edited'
        | 'localized'
        | 'link_generated'
        | 'sent'
        | 'received'
        | 'link_clicked'
        | 'viewed'
        | 'scroll_milestone'
        | 'otp_sent'
        | 'otp_verified'
        | 'otp_failed'
        | 'signed'
        | 'declined';
    actorLabel: string;
    actorEmail: string | null;
    metadata: Record<string, any>;
    ipAddress: string | null;
    createdAt: string;
}

export interface ContractRecord {
    id: string;
    userId: string;
    ownerEmail: string | null;
    title: string;
    contractType: string;
    jurisdictionCode: string;
    jurisdictionName: string;
    governingLaw: string;
    language: string;
    localizedLanguage: string | null;
    currency: string;
    contractValue: string;
    counterpartyName: string;
    counterpartyEmail: string;
    status: ContractStatus;
    direction: ContractDirection;
    summary: string;
    clauses: ContractClause[];
    bodyMarkdown: string;
    localizedTitle: string | null;
    localizedBody: string | null;
    shareToken: string | null;
    shareUrl: string | null;
    shareEnabled: boolean;
    sentAt: string | null;
    firstViewedAt: string | null;
    lastViewedAt: string | null;
    signedAt: string | null;
    signerName: string | null;
    signerTitle: string | null;
    signerEmail: string | null;
    signatureData: string | null;
    signerIp?: string | null;
    signerVerified?: boolean;
    signerVerifiedAt?: string | null;
    signerVerificationMethod?: string | null;
    totalViews: number;
    uniqueViews: number;
    totalReadSeconds: number;
    maxScrollPct: number;
    createdAt: string;
    updatedAt: string;
}

export interface ContractAnalyticsResponse {
    totalContracts: number;
    outboundCount: number;
    inboundCount: number;
    draftCount: number;
    sentCount: number;
    viewedCount: number;
    signedCount: number;
    declinedCount: number;
    totalViews: number;
    totalUniqueViews: number;
    avgReadSeconds: number;
    avgScrollPct: number;
    signRatePct: number;
    jurisdictionsUsedCount: number;
    totalAfricanJurisdictions: number;
    byStatus: { status: ContractStatus; count: number }[];
    byJurisdiction: {
        jurisdictionCode: string;
        jurisdictionName: string;
        contractsCount: number;
        signedCount: number;
        viewsCount: number;
    }[];
    byLanguage: {
        language: string;
        contractsCount: number;
        localizedCount: number;
    }[];
    recentEvents: (ContractInteractionEvent & { contractTitle?: string })[];
}

// --- AI Evaluation, African Benchmarks, Hardware Performance & Verifiable Reports --- //
export type EvalModelId = 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite' | 'external-candidate';
export type EvalRunMode = 'benchmark' | 'independent' | 'comparison' | 'continuous';
export type EvalDecisionStatus = 'approved' | 'conditional' | 'rejected';

export interface EvalBenchmarkCase {
    id: string;
    title: string;
    region: string;
    country: string;
    language: string;
    domain: string;
    prompt: string;
    expectedCriteria: string;
}

export interface EvalBenchmarkPack {
    id: string;
    name: string;
    category: string;
    regions: string[];
    languages: string[];
    description: string;
    cases: EvalBenchmarkCase[];
}

export interface HardwareTargetProfile {
    id: string;
    name: string;
    tier: string;
    accelerator: string;
    vramOrRam: string;
    baseLatencyMs: number;
    throughputTokensPerSec: number;
    costPerMillionInputUsd: number;
    costPerMillionOutputUsd: number;
    fixedMonthlyInfraUsd: number;
    sovereigntyNote: string;
}

export interface EvalCaseScores {
    accuracy: number;
    culturalFidelity: number;
    linguisticPrecision: number;
    hallucinationResistance: number;
    instructionAdherence: number;
    overall: number;
}

export interface EvalCaseResult {
    caseId: string;
    title: string;
    region: string;
    country: string;
    language: string;
    domain: string;
    prompt: string;
    modelOutput: string;
    expectedCriteria: string;
    scores: EvalCaseScores;
    judgeRationale: string;
    gapAnalysis: string;
    latencyMs: number;
    promptTokens: number;
    outputTokens: number;
    totalTokens: number;
    tokensPerSec: number;
    estimatedCostUsd: number;
}

export interface EvalHostHardwareSnapshot {
    cpuModel: string;
    cpuCores: number;
    platformArch: string;
    memoryUsedMb: number;
    memoryTotalMb: number;
    nodeVersion: string;
}

export interface EvalHardwareComparisonRow {
    profileId: string;
    profileName: string;
    tier: string;
    projectedP95LatencyMs: number;
    projectedThroughputTps: number;
    estimatedCostPer1kUsd: number;
    monthlyTcoUsd: number;
    meetsLatencySla: boolean;
}

export interface EvalRunRecord {
    id: string;
    userId: string;
    title: string;
    mode: EvalRunMode;
    modelId: string;
    baselineModelId: string | null;
    packId: string;
    packName: string;
    targetHardware: string;
    status: 'completed' | 'failed';
    overallScore: number;
    africanContextScore: number;
    accuracyScore: number;
    hallucinationScore: number;
    linguisticScore: number;
    instructionScore: number;
    avgLatencyMs: number;
    p50LatencyMs: number;
    p95LatencyMs: number;
    p99LatencyMs: number;
    avgTokensPerSec: number;
    totalPromptTokens: number;
    totalOutputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    costPer1kRequestsUsd: number;
    qualityPerDollar: number;
    decisionStatus: EvalDecisionStatus;
    caseResults: EvalCaseResult[];
    baselineResults: EvalCaseResult[] | null;
    baselineSummary: {
        modelId: string;
        overallScore: number;
        africanContextScore: number;
        avgLatencyMs: number;
        p95LatencyMs: number;
        costPer1kRequestsUsd: number;
    } | null;
    hostSnapshot: EvalHostHardwareSnapshot;
    pipelineId: string | null;
    driftDetected: boolean;
    driftDelta: number;
    createdAt: string;
}

export interface EvalPipeline {
    id: string;
    userId: string;
    name: string;
    modelId: string;
    packId: string;
    targetHardware: string;
    cadence: 'hourly' | 'daily' | 'weekly' | 'on_deploy';
    qualityThreshold: number;
    maxP95LatencyMs: number;
    maxCostPer1kUsd: number;
    enabled: boolean;
    lastRunId: string | null;
    lastRunAt: string | null;
    nextRunAt: string | null;
    lastScore: number | null;
    lastP95LatencyMs: number | null;
    consecutivePasses: number;
    createdAt: string;
    updatedAt: string;
}

export interface EvalDriftAlert {
    id: string;
    userId: string;
    pipelineId: string | null;
    pipelineName: string | null;
    runId: string;
    severity: 'warning' | 'critical';
    metric: string;
    baselineValue: number;
    observedValue: number;
    thresholdValue: number;
    message: string;
    acknowledged: boolean;
    createdAt: string;
}

export interface EvalVerifiableReport {
    id: string;
    reportCode: string;
    userId: string;
    runId: string;
    title: string;
    organizationName: string;
    intendedUse: string;
    jurisdictionCode: string;
    modelEvaluated: string;
    decisionVerdict: 'Approved for Production' | 'Conditional — Monitor Drift' | 'Failed Governance Threshold';
    executiveSummary: string;
    overallScore: number;
    africanContextScore: number;
    p95LatencyMs: number;
    costPer1kUsd: number;
    payloadHash: string;
    signatureHmac: string;
    canonicalPayload: string;
    shareToken: string | null;
    shareEnabled: boolean;
    verifyUrl: string | null;
    verifyCount: number;
    lastVerifiedAt: string | null;
    issuedAt: string;
}

export interface EvalOverviewResponse {
    runs: EvalRunRecord[];
    pipelines: EvalPipeline[];
    alerts: EvalDriftAlert[];
    reports: EvalVerifiableReport[];
    hostSnapshot: EvalHostHardwareSnapshot;
    summary: {
        totalRuns: number;
        avgOverallScore: number;
        avgAfricanContextScore: number;
        avgP95LatencyMs: number;
        avgCostPer1kUsd: number;
        activePipelines: number;
        openAlerts: number;
        issuedReports: number;
    };
}

export type ResearchPipelineStageStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface ResearchPipelineStageProgress {
    stageNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7;
    key: 'question' | 'planning' | 'discovery' | 'extraction' | 'investigation' | 'synthesis' | 'report';
    label: string;
    status: ResearchPipelineStageStatus;
    startedAt?: string;
    completedAt?: string;
    summary?: string;
    error?: string;
}

export interface ResearchObjective {
    id: string;
    objective: string;
    subQuestions: string[];
    targetDisciplines: string[];
    searchQueries: string[];
    expectedEvidenceType: string;
}

export interface ResearchPlan {
    normalizedQuestion: string;
    scopeAndAssumptions: string;
    methodology: string;
    objectives: ResearchObjective[];
    inclusionCriteria: string[];
    exclusionCriteria: string[];
}

export interface ResearchDiscoveredSource {
    index: number;
    id: string;
    title: string;
    uri: string;
    domain: string;
    sourceType: 'Academic Publication' | 'Institutional Report' | 'Policy / Regulatory' | 'Central Bank / Official Data' | 'Industry Brief';
    publisherOrInstitution: string;
    yearOrRecency: string;
    relevanceNote: string;
    authorityTier: 'Primary / Official' | 'Peer-Reviewed / Academic' | 'Institutional / Think-Tank' | 'Secondary Trade';
}

export interface ResearchEvidenceItem {
    id: string;
    sourceIndex: number;
    sourceTitle: string;
    sourceUri: string;
    objectiveId: string;
    claimOrFinding: string;
    groundedExcerpt: string;
    evidenceType: 'Empirical Statistic' | 'Policy Mandate' | 'Case Study' | 'Legal Provision' | 'Qualitative Observation';
    relevanceScore: number;
    authorityScore: number;
    compositeRankScore: number;
    limitations: string;
}

export interface ResearchAgentClaimVerification {
    claim: string;
    evidenceIds: string[];
    sourceCitations: number[];
    verdict: 'Corroborated' | 'Partially Supported' | 'Contested' | 'Insufficient Evidence';
    confidence: number;
    rationale: string;
}

export interface ResearchAgentFinding {
    agentId: 'empirical_analyst' | 'institutional_policy' | 'skeptical_auditor';
    agentName: string;
    specialty: string;
    executiveSummary: string;
    keyInsights: string[];
    claimVerifications: ResearchAgentClaimVerification[];
    gapsIdentified: string[];
    completedAt: string;
}

export interface ResearchContradictionItem {
    topic: string;
    positionA: string;
    citationsA: number[];
    positionB: string;
    citationsB: number[];
    resolutionAssessment: string;
}

export interface ResearchSynthesis {
    consolidatedThemes: {
        theme: string;
        summary: string;
        citations: number[];
        confidence: 'High' | 'Moderate' | 'Low';
    }[];
    contradictions: ResearchContradictionItem[];
    methodologicalLimitations: string[];
    evidenceGaps: string[];
    overallConfidence: number;
    evidenceCoveragePct: number;
}

export interface ResearchFinalReport {
    title: string;
    subtitle: string;
    executiveSummary: string;
    methodologySection: string;
    sections: {
        heading: string;
        bodyMarkdown: string;
        citations: number[];
    }[];
    policyAndStrategicRecommendations: {
        recommendation: string;
        stakeholder: string;
        priority: 'Immediate' | 'Medium-Term' | 'Structural';
        supportingCitations: number[];
    }[];
    bibliography: {
        index: number;
        title: string;
        publisher: string;
        sourceType: string;
        uri: string;
    }[];
    fullMarkdown: string;
}

export interface ResearchPipelineRun {
    id: string;
    userId: string;
    question: string;
    region: string;
    disciplinaryLens: string;
    seedUrls: string[];
    status: 'running' | 'completed' | 'failed';
    currentStage: number;
    errorMessage: string | null;
    tokensCharged: number;
    stages: ResearchPipelineStageProgress[];
    plan: ResearchPlan | null;
    searchQueriesExecuted: string[];
    sources: ResearchDiscoveredSource[];
    evidence: ResearchEvidenceItem[];
    agentFindings: ResearchAgentFinding[];
    synthesis: ResearchSynthesis | null;
    finalReport: ResearchFinalReport | null;
    createdAt: string;
    updatedAt: string;
}


