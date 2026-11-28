import { extractApiError } from './api-error';

export interface KelemeCitedSource {
  documentId: string;
  documentTitle: string;
  sourceOffice: string;
  chunkIndex?: number;
}

export interface KelemeChatMessage {
  id: string;
  sender: 'user' | 'keleme';
  text: string;
  timestamp: string;
  citations?: string[];
  citedSources?: KelemeCitedSource[];
  isEscalated?: boolean;
  escalationOffice?: string | null;
  confidence?: number;
  piiRedacted?: boolean;
  providerMode?: string;
}

export interface KelemeDocumentRecord {
  id: string;
  title: string;
  sourceOffice: 'Registrar' | 'Finance' | 'Academics' | 'Director';
  audienceScope: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  versionNo: number;
  approvalStatus: 'Draft' | 'Approved' | 'Retired';
  approvedByUserId?: string | null;
  createdAt: string;
  rawContent?: string;
}

export async function queryKelemeAssistant(prompt: string): Promise<KelemeChatMessage> {
  const res = await fetch('/api/v1/keleme/query', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ prompt }),
  });

  if (!res.ok) {
    const errText = await extractApiError(res, 'Keleme assistant unavailable.');
    return {
      id: `k-err-${Date.now()}`,
      sender: 'keleme',
      text: errText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
  }

  const data = await res.json();
  return {
    id: `k-${Date.now()}`,
    sender: 'keleme',
    text: data.answerText || data.answer || 'No response returned.',
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    citations: Array.isArray(data.citedDocumentIds)
      ? data.citedDocumentIds
      : Array.isArray(data.citations)
        ? data.citations
        : [],
    citedSources: Array.isArray(data.citedSources) ? data.citedSources : [],
    isEscalated: Boolean(data.isEscalatedToOffice ?? data.isEscalated),
    escalationOffice: data.escalationOffice ?? null,
    confidence: typeof data.confidenceScore === 'number' ? data.confidenceScore : data.confidence,
    piiRedacted: Boolean(data.piiDetected ?? data.piiRedacted),
    providerMode: data.providerMode,
  };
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
