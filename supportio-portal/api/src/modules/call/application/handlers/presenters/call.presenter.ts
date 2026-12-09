import { CallEntity } from '@modules/call/domain/entities/call.entity';
import { CallPage } from '@modules/call/domain/interfaces/call.interface';

// A call in the history: everything but the transcript, which can be large.
// The number is returned in full: the business owns its callers' numbers.
export interface CallSummaryDto {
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

// One call, with its transcript.
export interface CallDto extends CallSummaryDto {
  transcript: string | null;
  // True when the engine cut a long transcript; the start is kept.
  transcriptTruncated: boolean;
}

export interface CallPageDto {
  items: CallSummaryDto[];
  // Pass back as ?cursor= for the next page; null on the last one.
  nextCursor: string | null;
}

export function toCallSummaryDto(call: CallEntity): CallSummaryDto {
  return {
    id: call.id,
    agentId: call.agentId,
    callerNumber: call.callerNumber.value,
    callerName: call.callerName,
    calledAt: call.calledAt.toISOString(),
    startedAt: call.startedAt?.toISOString() ?? null,
    endedAt: call.endedAt?.toISOString() ?? null,
    durationSeconds: call.durationSeconds,
    summary: call.summary,
  };
}

export function toCallDto(call: CallEntity): CallDto {
  return {
    ...toCallSummaryDto(call),
    transcript: call.transcript,
    transcriptTruncated: call.transcriptTruncated,
  };
}

export function toCallPageDto(page: CallPage): CallPageDto {
  return {
    items: page.calls.map(toCallSummaryDto),
    nextCursor: page.nextCursor,
  };
}
