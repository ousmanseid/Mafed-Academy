import { extractApiError } from './api-error';

export interface KelemeCitedSource {
  documentId: string;
  documentTitle: string;
  sourceOffice: string;
  chunkIndex?: number;
  relevanceScore?: number;
  kind?: 'knowledge_document' | 'authorized_api' | 'navigation';
}

export interface KelemeToolUsedSummary {
  toolName: string;
  ok: boolean;
  sourceLabel: string;
  office: string;
  scope: string;
  observedAt: string;
  latencyMs?: number;
  confirmationRequired?: boolean;
}

export interface KelemeChatMessage {
  id: string;
  messageId?: string;
  conversationId?: string | null;
  sender: 'user' | 'keleme';
  text: string;
  timestamp: string;
  citations?: string[];
  citedSources?: KelemeCitedSource[];
  toolsUsed?: KelemeToolUsedSummary[];
  unresolvedNotices?: string[];
  isEscalated?: boolean;
  escalationOffice?: string | null;
  isRefused?: boolean;
  refusedReasonCode?: string | null;
  confidence?: number | null;
  piiRedacted?: boolean;
  providerMode?: string | null;
  providerName?: string | null;
  modelName?: string | null;
  latencyMs?: number | null;
  retrievalLatencyMs?: number | null;
  toolLatencyMs?: number | null;
  ragCacheHit?: boolean;
  streamStatus?: string | null;
  isStreaming?: boolean;
  feedbackRating?: 'helpful' | 'not_helpful' | null;
  feedbackComment?: string | null;
  error?: boolean;
  errorCode?: string | null;
  missingEnvVars?: string[];
  retryPrompt?: string;
  /** The user pressed Stop; the partial answer is shown but was not saved. */
  stopped?: boolean;
}

export interface KelemeDocumentRecord {
  id: string;
  title: string;
  sourceOffice: 'Registrar' | 'Finance' | 'Academics' | 'Director';
  audienceScope: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  module?: string;
  collectionName?: string;
  versionNo: number;
  approvalStatus: 'Draft' | 'Approved' | 'Superseded' | 'Retired';
  approvedByUserId?: string | null;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  conflictFlag?: boolean;
  unresolvedDecisionId?: string | null;
  createdAt: string;
  rawContent?: string;
  chunkCount?: number;
}

export interface KelemeChunkRecord {
  id: string;
  documentId: string;
  chunkIndex: number;
  audienceScope: string;
  contentText: string;
  charLength: number;
}

export interface KelemeConversationSummary {
  id: string;
  title: string;
  actorCode: string;
  retentionDays: number;
  expiresAt: string;
  lastMessageAt: string;
  createdAt: string;
  messageCount?: number;
}

export interface KelemeEffectiveConfig {
  enabled: boolean;
  provider: 'local_ollama' | 'google_gemini' | 'openai_compatible';
  model: string;
  localEndpoint: string;
  openaiBaseUrl: string;
  retentionDays: number;
  apiKeyConfigured: boolean;
  configured: boolean;
  missingRequirements: string[];
  requiredEnvVars: string[];
  warnings: string[];
}

export interface KelemeProviderProbeResult {
  healthy: boolean;
  configured: boolean;
  enabled: boolean;
  status: 'CONNECTED' | 'UNCONFIGURED' | 'UNREACHABLE' | 'DISABLED' | 'ERROR';
  provider: string;
  model: string;
  endpoint: string;
  latencyMs: number;
  detail: string;
  missingEnvVars: string[];
  availableModels?: string[];
}

export interface KelemeMonitoringResponse {
  summary: {
    totalQueries: number;
    answered: number;
    escalated: number;
    refused: number;
    blockedPii: number;
    providerErrors: number;
    avgLatencyMs: number;
  };
  logs: Array<{
    id: string;
    actorCode: string;
    queryClassification: string;
    outcome: string;
    providerName?: string | null;
    modelName?: string | null;
    latencyMs?: number | null;
    errorCode?: string | null;
    errorDetail?: string | null;
    citedDocCount: number;
    redactedSummary?: string | null;
    createdAt: string;
  }>;
}

export interface KelemeFeedbackReviewResponse {
  summary: {
    total: number;
    helpful: number;
    notHelpful: number;
  };
  items: Array<{
    messageId: string;
    actorCode: string;
    rating: 'helpful' | 'not_helpful';
    comment?: string | null;
    providerMode?: string | null;
    classification?: string | null;
    isEscalated: boolean;
    escalationOffice?: string | null;
    confidenceScore?: number | null;
    citedSourcesCount: number;
    submittedAt: string;
  }>;
}

export async function queryKelemeAssistant(
  prompt: string,
  conversationId?: string | null,
  history?: Array<{ sender: 'user' | 'keleme'; content: string }>,
): Promise<KelemeChatMessage> {
  try {
    const res = await fetch('/api/v1/keleme/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        prompt,
        ...(conversationId ? { conversationId } : {}),
        ...(!conversationId && history && history.length > 0 ? { history: history.slice(-14) } : {}),
      }),
    });

    if (!res.ok) {
      const clone = res.clone();
      const errBody = await clone.json().catch(() => null);
      const errText = await extractApiError(res, 'Keleme assistant unavailable.');
      const code = errBody?.code || errBody?.error?.code || null;
      const missingEnvVars = Array.isArray(errBody?.missingEnvVars)
        ? errBody.missingEnvVars
        : Array.isArray(errBody?.error?.details?.missingEnvVars)
          ? errBody.error.details.missingEnvVars
          : [];
      return {
        id: `k-err-${Date.now()}`,
        sender: 'keleme',
        text: errText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        error: true,
        errorCode: code,
        missingEnvVars,
        retryPrompt: prompt,
      };
    }

    const data = await res.json();
    return {
      id: data.messageId || `k-${Date.now()}`,
      messageId: data.messageId || undefined,
      conversationId: data.conversationId ?? conversationId ?? null,
      sender: 'keleme',
      text: data.answerText || data.answer || 'No response returned.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      citations: Array.isArray(data.citedDocumentIds)
        ? data.citedDocumentIds
        : Array.isArray(data.citations)
          ? data.citations
          : [],
      citedSources: Array.isArray(data.citedSources) ? data.citedSources : [],
      toolsUsed: Array.isArray(data.toolsUsed) ? data.toolsUsed : [],
      unresolvedNotices: Array.isArray(data.unresolvedNotices) ? data.unresolvedNotices : [],
      isEscalated: Boolean(data.isEscalatedToOffice ?? data.isEscalated),
      escalationOffice: data.escalationOffice ?? null,
      isRefused: Boolean(data.isRefused),
      refusedReasonCode: data.refusedReasonCode ?? null,
      confidence: typeof data.confidenceScore === 'number' ? data.confidenceScore : data.confidence,
      piiRedacted: Boolean(data.piiDetected ?? data.piiRedacted),
      providerMode: data.providerMode ?? null,
      providerName: data.providerName ?? null,
      modelName: data.modelName ?? null,
      latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : null,
      retrievalLatencyMs: typeof data.retrievalLatencyMs === 'number' ? data.retrievalLatencyMs : null,
      toolLatencyMs: typeof data.toolLatencyMs === 'number' ? data.toolLatencyMs : null,
      ragCacheHit: Boolean(data.ragCacheHit),
    };
  } catch {
    return {
      id: `k-net-${Date.now()}`,
      sender: 'keleme',
      text: 'Keleme AI service is unreachable right now. Please check your connection and retry.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      error: true,
      errorCode: 'NETWORK_ERROR',
      retryPrompt: prompt,
    };
  }
}

export interface KelemeClientStreamUpdate {
  type: 'status' | 'tool' | 'delta' | 'done' | 'error';
  detail?: string;
  toolName?: string;
  text?: string;
  message?: KelemeChatMessage;
}

const OFFLINE_CODES = new Set(['KELEME_PROVIDER_NOT_CONFIGURED', 'KELEME_PROVIDER_UNAVAILABLE', 'KELEME_DISABLED']);

/** Plain-language text for an AI service problem (the technical detail stays in the server log). */
export function describeKelemeError(code: string | null | undefined, fallback: string): string {
  if (code === 'KELEME_DISABLED') return 'Keleme AI is switched off by the school administration right now.';
  if (code === 'KELEME_PROVIDER_NOT_CONFIGURED')
    return 'Keleme AI is offline: the AI service has not been set up yet. Please contact the school administration.';
  if (code === 'KELEME_PROVIDER_UNAVAILABLE') return 'Keleme AI could not reach its AI service. Please try again in a moment.';
  if (code === 'HTTP_429') return 'You are sending messages too quickly. Please wait a minute and try again.';
  return fallback;
}

export function isKelemeOfflineCode(code: string | null | undefined): boolean {
  return Boolean(code && OFFLINE_CODES.has(code));
}

function errorMessage(prompt: string, code: string | null, text: string, missingEnvVars: string[] = []): KelemeChatMessage {
  return {
    id: `k-err-${Date.now()}`,
    sender: 'keleme',
    text: describeKelemeError(code, text),
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    error: true,
    errorCode: code,
    missingEnvVars,
    retryPrompt: prompt,
  };
}

/**
 * Sends one question over Server-Sent Events and reports the answer as it is generated.
 * Every failure comes back as an error message the user can retry. The question is never
 * silently sent a second time (that used to store the same turn twice).
 */
export async function queryKelemeAssistantStream(
  prompt: string,
  conversationId: string | null | undefined,
  onUpdate: (ev: KelemeClientStreamUpdate) => void,
  signal?: AbortSignal,
  history?: Array<{ sender: 'user' | 'keleme'; content: string }>,
  options: { regenerate?: boolean } = {},
): Promise<KelemeChatMessage> {
  let assembledDelta = '';
  try {
    const res = await fetch('/api/v1/keleme/query/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      signal,
      body: JSON.stringify({
        prompt,
        ...(conversationId ? { conversationId } : {}),
        ...(options.regenerate && conversationId ? { regenerate: true } : {}),
        ...(!conversationId && history && history.length > 0 ? { history: history.slice(-14) } : {}),
      }),
    });

    if (!res.ok || !res.body || !res.headers.get('content-type')?.includes('text/event-stream')) {
      const body = await res.clone().json().catch(() => null);
      const code = body?.code || body?.error?.subCode || body?.error?.code || (res.status === 429 ? 'HTTP_429' : null);
      const text = await extractApiError(res, 'Keleme assistant is unavailable right now.');
      return errorMessage(prompt, code, text);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalMsg: KelemeChatMessage | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        const line = frame
          .split('\n')
          .find((l) => l.startsWith('data:'));
        if (!line) continue;
        const jsonRaw = line.slice(5).trim();
        if (!jsonRaw) continue;
        let ev: any;
        try {
          ev = JSON.parse(jsonRaw);
        } catch {
          continue;
        }

        if (ev.type === 'status') {
          onUpdate({ type: 'status', detail: String(ev.detail || '') });
        } else if (ev.type === 'tool') {
          onUpdate({
            type: 'tool',
            toolName: String(ev.toolName || ''),
            detail: `Checking ${ev.sourceLabel || 'school records'}...`,
          });
        } else if (ev.type === 'delta') {
          assembledDelta += String(ev.text || '');
          onUpdate({ type: 'delta', text: assembledDelta });
        } else if (ev.type === 'error') {
          const errMsg = errorMessage(
            prompt,
            ev.code ?? null,
            String(ev.message || 'Keleme assistant is temporarily unavailable.'),
            Array.isArray(ev.missingEnvVars) ? ev.missingEnvVars : [],
          );
          onUpdate({ type: 'error', message: errMsg });
          return errMsg;
        } else if (ev.type === 'done' && ev.payload) {
          const data = ev.payload;
          finalMsg = {
            id: data.messageId || `k-${Date.now()}`,
            messageId: data.messageId || undefined,
            conversationId: data.conversationId ?? conversationId ?? null,
            sender: 'keleme',
            text: data.answerText || data.answer || assembledDelta || 'No response returned.',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            citations: Array.isArray(data.citedDocumentIds) ? data.citedDocumentIds : [],
            citedSources: Array.isArray(data.citedSources) ? data.citedSources : [],
            toolsUsed: Array.isArray(data.toolsUsed) ? data.toolsUsed : [],
            unresolvedNotices: Array.isArray(data.unresolvedNotices) ? data.unresolvedNotices : [],
            isEscalated: Boolean(data.isEscalatedToOffice ?? data.isEscalated),
            escalationOffice: data.escalationOffice ?? null,
            isRefused: Boolean(data.isRefused),
            refusedReasonCode: data.refusedReasonCode ?? null,
            confidence: typeof data.confidenceScore === 'number' ? data.confidenceScore : data.confidence,
            piiRedacted: Boolean(data.piiDetected ?? data.piiRedacted),
            providerMode: data.providerMode ?? null,
            providerName: data.providerName ?? null,
            modelName: data.modelName ?? null,
            latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : null,
            retrievalLatencyMs: typeof data.retrievalLatencyMs === 'number' ? data.retrievalLatencyMs : null,
            toolLatencyMs: typeof data.toolLatencyMs === 'number' ? data.toolLatencyMs : null,
            ragCacheHit: Boolean(data.ragCacheHit),
          };
          onUpdate({ type: 'done', message: finalMsg });
        }
      }
    }

    if (finalMsg) return finalMsg;
    // The connection closed before the answer was complete.
    return {
      ...errorMessage(prompt, 'STREAM_INTERRUPTED', 'The connection was interrupted before Keleme finished answering.'),
      text: assembledDelta
        ? `${assembledDelta}\n\n_The connection was interrupted before Keleme finished. Try again for a complete answer._`
        : 'The connection was interrupted before Keleme answered. Please try again.',
    };
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      return {
        id: `k-stop-${Date.now()}`,
        conversationId: conversationId ?? null,
        sender: 'keleme',
        text: assembledDelta ? `${assembledDelta}\n\n_(Generation stopped)_` : '_(Generation stopped)_',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        stopped: true,
      };
    }
    return errorMessage(prompt, 'NETWORK_ERROR', 'Keleme AI cannot be reached right now. Check your connection and try again.');
  }
}

export async function listKelemeConversations(): Promise<KelemeConversationSummary[]> {
  const res = await fetch('/api/v1/keleme/conversations', {
    credentials: 'include',
    cache: 'no-store',
  });
  if (res.status === 401 || res.status === 403) return [];
  if (!res.ok) throw new Error(await extractApiError(res, 'Could not load your Keleme conversations.'));
  const data = await res.json().catch(() => []);
  return Array.isArray(data) ? data : [];
}

export async function renameKelemeConversation(conversationId: string, title: string): Promise<KelemeConversationSummary> {
  const res = await fetch(`/api/v1/keleme/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ title }),
  });
  if (!res.ok) throw new Error(await extractApiError(res, 'Could not rename the conversation.'));
  return res.json();
}

/** Permanently deletes all of the signed-in user's conversations. */
export async function clearKelemeConversations(): Promise<number> {
  const res = await fetch('/api/v1/keleme/conversations', { method: 'DELETE', credentials: 'include' });
  if (!res.ok) throw new Error(await extractApiError(res, 'Could not clear your conversation history.'));
  const data = await res.json().catch(() => ({}));
  return Number(data?.deleted ?? 0);
}

export async function createKelemeConversation(title?: string): Promise<KelemeConversationSummary> {
  const res = await fetch('/api/v1/keleme/conversations', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ title }),
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Unable to create conversation.'));
  }
  return res.json();
}

export async function getKelemeConversation(
  conversationId: string,
): Promise<{ conversation: KelemeConversationSummary; messages: KelemeChatMessage[] }> {
  const res = await fetch(`/api/v1/keleme/conversations/${encodeURIComponent(conversationId)}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to load conversation history.'));
  }
  const data = await res.json();
  const rawMessages = Array.isArray(data?.messages) ? data.messages : [];
  return {
    conversation: data.conversation,
    messages: rawMessages.map((m: any) => ({
      id: m.id,
      messageId: m.sender === 'keleme' ? m.id : undefined,
      conversationId: m.conversationId,
      sender: m.sender === 'user' ? 'user' : 'keleme',
      text: m.content,
      timestamp: m.createdAt
        ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : '',
      citedSources: Array.isArray(m.citedSources) ? m.citedSources : [],
      citations: Array.isArray(m.citedSources)
        ? m.citedSources
            .filter((s: KelemeCitedSource) => s.kind !== 'authorized_api')
            .map((s: KelemeCitedSource) => s.documentId)
        : [],
      isEscalated: Boolean(m.isEscalated),
      escalationOffice: m.escalationOffice ?? null,
      confidence: typeof m.confidenceScore === 'number' ? m.confidenceScore : null,
      piiRedacted: Boolean(m.piiRedacted),
      providerMode: m.providerMode ?? null,
      feedbackRating: m.feedbackRating ?? null,
      feedbackComment: m.feedbackComment ?? null,
    })),
  };
}

export async function deleteKelemeConversation(conversationId: string): Promise<void> {
  const res = await fetch(`/api/v1/keleme/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to delete conversation.'));
  }
}

export async function submitKelemeFeedback(
  messageId: string,
  rating: 'helpful' | 'not_helpful',
  comment?: string,
): Promise<{ id: string; feedbackRating: 'helpful' | 'not_helpful'; feedbackComment?: string | null }> {
  const res = await fetch(`/api/v1/keleme/messages/${encodeURIComponent(messageId)}/feedback`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ rating, comment }),
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to submit response feedback.'));
  }
  return res.json();
}

export async function listManagedKelemeDocuments(): Promise<KelemeDocumentRecord[]> {
  const res = await fetch('/api/v1/keleme/documents/manage', {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to load Keleme knowledge documents.'));
  }
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function createKelemeDraftDocument(payload: {
  title: string;
  sourceOffice: 'Registrar' | 'Finance' | 'Academics' | 'Director';
  audienceScope: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  contentText: string;
  module?: string;
  collectionName?: string;
}): Promise<KelemeDocumentRecord> {
  const res = await fetch('/api/v1/keleme/documents', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to create knowledge draft.'));
  }
  return res.json();
}

export async function uploadKelemePdfDocument(payload: {
  fileBase64: string;
  fileName: string;
  title?: string;
  sourceOffice: 'Registrar' | 'Finance' | 'Academics' | 'Director';
  audienceScope?: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  collectionName?: string;
  autoApprove?: boolean;
  partitionBySection?: boolean;
}): Promise<{
  pageCount: number;
  sourceHash: string;
  warnings: string[];
  documents: KelemeDocumentRecord[];
  totalChunksIndexed: number;
}> {
  const res = await fetch('/api/v1/keleme/documents/upload-pdf', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to extract and ingest PDF document.'));
  }
  return res.json();
}

export async function ingestBaselineKelemeKb(): Promise<{
  documentsCreated: number;
  documentsSkipped: number;
  totalChunksIndexed: number;
  mode: string;
}> {
  const res = await fetch('/api/v1/keleme/documents/ingest-baseline-kb', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to sync official MAFED Knowledge Base.'));
  }
  return res.json();
}

export async function updateKelemeDocument(
  documentId: string,
  payload: Partial<{
    title: string;
    sourceOffice: 'Registrar' | 'Finance' | 'Academics' | 'Director';
    audienceScope: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
    contentText: string;
  }>,
): Promise<KelemeDocumentRecord> {
  const res = await fetch(`/api/v1/keleme/documents/${encodeURIComponent(documentId)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to update knowledge document.'));
  }
  return res.json();
}

export async function approveKelemeDocument(documentId: string): Promise<KelemeDocumentRecord> {
  const res = await fetch(`/api/v1/keleme/documents/${encodeURIComponent(documentId)}/approve`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to approve and index document.'));
  }
  return res.json();
}

export async function retireKelemeDocument(documentId: string): Promise<KelemeDocumentRecord> {
  const res = await fetch(`/api/v1/keleme/documents/${encodeURIComponent(documentId)}/retire`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to retire knowledge document.'));
  }
  return res.json();
}

export async function getKelemeDocumentChunks(documentId: string): Promise<{
  documentId: string;
  title: string;
  approvalStatus: string;
  chunkCount: number;
  chunks: KelemeChunkRecord[];
}> {
  const res = await fetch(`/api/v1/keleme/documents/${encodeURIComponent(documentId)}/chunks`, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to load document chunks.'));
  }
  return res.json();
}

export async function reindexKelemeDocument(documentId: string): Promise<{
  documentId: string;
  chunkCount: number;
  indexedAt: string;
}> {
  const res = await fetch(`/api/v1/keleme/documents/${encodeURIComponent(documentId)}/reindex`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to re-index document chunks.'));
  }
  return res.json();
}

export async function runKelemeRetrievalTest(payload: {
  query: string;
  audienceScope?: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  topK?: number;
  minScoreThreshold?: number;
}): Promise<{
  query: string;
  audienceScope: string;
  hasGroundedContext: boolean;
  matchedCount: number;
  chunks: Array<{
    documentId: string;
    documentTitle: string;
    sourceOffice: string;
    chunkIndex: number;
    contentText: string;
    relevanceScore: number;
  }>;
}> {
  const res = await fetch('/api/v1/keleme/retrieval-test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Retrieval test failed.'));
  }
  return res.json();
}

export async function getKelemeMonitoring(limit = 50): Promise<KelemeMonitoringResponse> {
  const res = await fetch(`/api/v1/keleme/monitoring?limit=${limit}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to load AI monitoring telemetry.'));
  }
  return res.json();
}

export async function getKelemeFeedbackReview(limit = 50): Promise<KelemeFeedbackReviewResponse> {
  const res = await fetch(`/api/v1/keleme/feedback?limit=${limit}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to load feedback review feed.'));
  }
  return res.json();
}

export async function getKelemeConfig(): Promise<{
  config: KelemeEffectiveConfig;
  health: KelemeProviderProbeResult;
}> {
  const res = await fetch('/api/v1/keleme/config', {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to load Keleme provider configuration.'));
  }
  return res.json();
}

export async function probeKelemeConfig(): Promise<KelemeProviderProbeResult> {
  const res = await fetch('/api/v1/keleme/config/probe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to probe AI provider.'));
  }
  return res.json();
}

export async function updateKelemeConfig(payload: {
  enabled?: boolean;
  provider?: 'local_ollama' | 'google_gemini' | 'openai_compatible';
  model?: string;
  localEndpoint?: string;
  openaiBaseUrl?: string;
  retentionDays?: number;
}): Promise<{
  config: KelemeEffectiveConfig;
  health: KelemeProviderProbeResult;
}> {
  const res = await fetch('/api/v1/keleme/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await extractApiError(res, 'Failed to save AI provider configuration.'));
  }
  return res.json();
}
