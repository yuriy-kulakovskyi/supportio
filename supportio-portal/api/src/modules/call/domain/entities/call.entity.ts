import { NewCall } from '@modules/call/domain/interfaces/call.interface';
import { E164Number } from '@modules/phone_number/domain/value_objects/e164-number';

// A finished call. It records what happened, so it is never edited or
// deleted; the call engine owns its content.
export class CallEntity {
  constructor(
    public readonly id: string,
    public readonly businessId: string,
    public readonly agentId: string,
    public readonly vapiCallId: string,
    public readonly callerNumber: E164Number,
    public readonly callerName: string | null,
    public readonly calledAt: Date,
    public readonly startedAt: Date | null,
    public readonly endedAt: Date | null,
    public readonly summary: string | null,
    public readonly transcript: string | null,
    public readonly transcriptTruncated: boolean,
    public readonly createdAt: Date,
  ) {}

  // A malformed number from the engine throws, so the message is
  // dead-lettered instead of storing a number nothing else can match.
  public static create(data: NewCall, now: Date): CallEntity {
    return new CallEntity(
      data.id,
      data.businessId,
      data.agentId,
      data.vapiCallId,
      new E164Number(data.callerNumber),
      data.callerName,
      data.calledAt,
      data.startedAt,
      data.endedAt,
      data.summary,
      data.transcript,
      data.transcriptTruncated,
      now,
    );
  }

  // Derived rather than stored: null when either time is missing.
  public get durationSeconds(): number | null {
    if (!this.startedAt || !this.endedAt) return null;
    return (this.endedAt.getTime() - this.startedAt.getTime()) / 1000;
  }
}
