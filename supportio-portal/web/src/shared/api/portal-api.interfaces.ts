export interface AuthUser {
  user_id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  picture: string;
  external_id: string;
}

export interface BusinessProfile {
  id: string;
  name: string | null;
  email: string;
  balance: number;
  isOnboarded: boolean;
  createdAt: string;
}

export interface PhoneNumber {
  id: string;
  number: string;
  agentId: string | null;
  rentedAt: string;
  createdAt: string;
  releasedAt?: string | null;
}

export interface ApiKey {
  id: string;
  scopes: readonly ApiKeyScope[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export type ApiKeyScope = 'component:read' | 'component:manage';

export interface CreatedApiKey extends ApiKey {
  secret: string;
}

export interface SharedComponent {
  id: string;
  publicId: string;
  phoneNumberId: string;
  label: string | null;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
}

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
}

export interface ErrorEnvelope {
  success: false;
  statusCode: number;
  detail: string;
  title: string;
}

// One page of a cursor-paginated list; pass nextCursor back for the next.
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface AvailableNumber {
  number: string;
  locality: string | null;
  region: string | null;
  country: string;
  capabilities: { voice: boolean; sms: boolean };
}

export type SyncStatus = 'pending' | 'synced' | 'failed';

export interface Agent {
  id: string;
  phoneNumberId: string;
  name: string;
  description: string | null;
  systemPrompt: string;
  greeting: string | null;
  voice: string;
  language: string;
  maxCallDuration: number;
  isActive: boolean;
  syncStatus: SyncStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AgentInput {
  phoneNumberId: string;
  name: string;
  systemPrompt: string;
  description: string | null;
  greeting: string | null;
  voice: string;
  language: string;
  maxCallDuration: number;
}

export interface KnowledgeDocument {
  id: string;
  title: string;
  content: string;
  source: string | null;
  sizeBytes: number;
  syncStatus: SyncStatus;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeDocumentInput {
  title: string;
  content: string;
  source: string | null;
}

export interface KnowledgeStatus {
  lastSnapshotAt: string | null;
  lastError: string | null;
  pending: boolean;
}

export interface CallSummary {
  id: string;
  agentId: string;
  callerNumber: string;
  callerName: string | null;
  calledAt: string;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
  summary: string | null;
}

export interface Call extends CallSummary {
  transcript: string | null;
  transcriptTruncated: boolean;
}

export interface CallerProfile {
  id: string;
  phoneNumber: string;
  name: string | null;
  callsCount: number;
  lastCallAt: string;
  createdAt: string;
  updatedAt: string;
}

// A problem an agent resolved on a call (a "bottleneck" in the API).
export interface ResolvedCase {
  id: string;
  agentId: string;
  callId: string;
  problem: string;
  resolution: string;
  learnedAt: string;
}

// The key a website's embed uses: public by design, so it is always shown,
// and it works only from its allowed origins.
export interface PublishableKey {
  id: string;
  key: string;
  allowedOrigins: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}
