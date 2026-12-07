import {
  ENVELOPE_VERSION,
  OutboxStatus,
} from '@modules/messaging/domain/constants/messaging.constants';

// The Phase 3 envelope, exactly as the call engine reads it.
export interface Envelope {
  event_id: string;
  type: string;
  version: number;
  occurred_at: string;
  payload: Record<string, unknown>;
}

export interface NewOutboxMessage {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  // Merged into the payload only when the message is sent. Kept apart so
  // that what stays in the table never holds a secret.
  secrets?: Record<string, string>;
  // When the first attempt may run; now when absent.
  availableAt?: Date;
}

// A message to the call engine, waiting in the outbox until the relay sends it.
export class OutboxMessageEntity {
  constructor(
    // Sent as the envelope's event_id.
    public readonly id: string,
    public readonly type: string,
    public readonly version: number,
    public readonly payload: Record<string, unknown>,
    private secretValues: Record<string, string> | null,
    public readonly occurredAt: Date,
    public readonly createdAt: Date,
    private messageStatus: OutboxStatus,
    private attemptCount: number,
    private availableFrom: Date,
    private lockedUntilDate: Date | null,
    private lastErrorText: string | null,
    private sentDate: Date | null,
  ) {}

  public static create(data: NewOutboxMessage, now: Date): OutboxMessageEntity {
    if (!data.type.trim()) throw new Error('An outbox message needs a type.');

    const secrets =
      data.secrets && Object.keys(data.secrets).length > 0
        ? { ...data.secrets }
        : null;
    // A secret under a payload key would silently replace that field on send.
    const clash = Object.keys(secrets ?? {}).find((key) => key in data.payload);
    if (clash) {
      throw new Error(`Outbox secret "${clash}" clashes with a payload field.`);
    }

    return new OutboxMessageEntity(
      data.id,
      data.type,
      ENVELOPE_VERSION,
      { ...data.payload },
      secrets,
      now,
      now,
      'pending',
      0,
      data.availableAt ?? now,
      null,
      null,
      null,
    );
  }

  // Only the relay calls this, right before sending: it is the one place the
  // secrets meet the payload.
  public toEnvelope(): Envelope {
    return {
      event_id: this.id,
      type: this.type,
      version: this.version,
      occurred_at: this.occurredAt.toISOString(),
      payload: { ...this.payload, ...(this.secretValues ?? {}) },
    };
  }

  public get secrets(): Record<string, string> | null {
    return this.secretValues;
  }

  public get status(): OutboxStatus {
    return this.messageStatus;
  }

  public get attempts(): number {
    return this.attemptCount;
  }

  public get availableAt(): Date {
    return this.availableFrom;
  }

  public get lockedUntil(): Date | null {
    return this.lockedUntilDate;
  }

  public get lastError(): string | null {
    return this.lastErrorText;
  }

  public get sentAt(): Date | null {
    return this.sentDate;
  }
}
