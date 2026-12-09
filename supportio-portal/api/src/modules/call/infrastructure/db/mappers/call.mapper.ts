import { calls } from '@drizzle/db/schema';

import { CallEntity } from '@modules/call/domain/entities/call.entity';
import { E164Number } from '@modules/phone_number/domain/value_objects/e164-number';

export type CallRow = typeof calls.$inferSelect;

export function toEntity(row: CallRow): CallEntity {
  return new CallEntity(
    row.id,
    row.businessId,
    row.agentId,
    row.vapiCallId,
    new E164Number(row.callerNumber),
    row.callerName,
    row.calledAt,
    row.startedAt,
    row.endedAt,
    row.summary,
    row.transcript,
    row.transcriptTruncated,
    row.createdAt,
  );
}

export function toRow(call: CallEntity): CallRow {
  return {
    id: call.id,
    businessId: call.businessId,
    agentId: call.agentId,
    vapiCallId: call.vapiCallId,
    callerNumber: call.callerNumber.value,
    callerName: call.callerName,
    calledAt: call.calledAt,
    startedAt: call.startedAt,
    endedAt: call.endedAt,
    summary: call.summary,
    transcript: call.transcript,
    transcriptTruncated: call.transcriptTruncated,
    createdAt: call.createdAt,
  };
}
