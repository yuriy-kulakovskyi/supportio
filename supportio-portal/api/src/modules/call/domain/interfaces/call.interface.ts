import type { CallEntity } from '@modules/call/domain/entities/call.entity';
import { CallCursor } from '@modules/call/domain/value_objects/call-cursor';

// A finished call, as the call engine reported it.
export interface NewCall {
  // The engine's call id.
  id: string;
  businessId: string;
  agentId: string;
  vapiCallId: string;
  callerNumber: string;
  callerName: string | null;
  // ended_at, else started_at, else when the engine reported the call.
  calledAt: Date;
  startedAt: Date | null;
  endedAt: Date | null;
  summary: string | null;
  transcript: string | null;
  transcriptTruncated: boolean;
}

// One page of the business's history, newest first. Every filter is
// optional; `after` is where the previous page ended.
export interface CallPageQuery {
  businessId: string;
  agentId: string | null;
  callerNumber: string | null;
  // calledAt from (inclusive) and to (exclusive).
  from: Date | null;
  to: Date | null;
  after: CallCursor | null;
  limit: number;
}

export interface CallPage {
  calls: CallEntity[];
  // Null on the last page.
  nextCursor: string | null;
}
