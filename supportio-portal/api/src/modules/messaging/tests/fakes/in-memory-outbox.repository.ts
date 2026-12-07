import { RELAY_LEASE_MS } from '@modules/messaging/domain/constants/messaging.constants';
import { OutboxMessageEntity } from '@modules/messaging/domain/entities/outbox-message.entity';
import { OutboxRepository } from '@modules/messaging/infrastructure/repositories/outbox.repository';

// What the table holds for one message beyond what never changes.
export interface OutboxState {
  status: OutboxMessageEntity['status'];
  attempts: number;
  availableAt: Date;
  lockedUntil: Date | null;
  secrets: Record<string, string> | null;
  lastError: string | null;
  sentAt: Date | null;
}

// Does not check for an open transaction: that rule is the Drizzle
// repository's, checked against the real database.
export class InMemoryOutboxRepository extends OutboxRepository {
  // Every message added, in order.
  readonly rows: OutboxMessageEntity[] = [];
  readonly state = new Map<string, OutboxState>();

  add(message: OutboxMessageEntity): Promise<void> {
    this.rows.push(message);
    this.state.set(message.id, {
      status: message.status,
      attempts: message.attempts,
      availableAt: message.availableAt,
      lockedUntil: message.lockedUntil,
      secrets: message.secrets,
      lastError: message.lastError,
      sentAt: message.sentAt,
    });
    return Promise.resolve();
  }

  findStatus(id: string): Promise<OutboxState['status'] | null> {
    return Promise.resolve(this.state.get(id)?.status ?? null);
  }

  claimBatch(limit: number, now: Date): Promise<OutboxMessageEntity[]> {
    const due = this.rows
      .filter((message) => {
        const state = this.stateOf(message.id);
        return (
          state.status === 'pending' &&
          state.availableAt <= now &&
          (state.lockedUntil === null || state.lockedUntil < now)
        );
      })
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, limit);

    return Promise.resolve(
      due.map((message) => {
        this.stateOf(message.id).lockedUntil = new Date(
          now.getTime() + RELAY_LEASE_MS,
        );
        return this.toEntity(message);
      }),
    );
  }

  markSent(id: string, now: Date): Promise<void> {
    Object.assign(this.stateOf(id), {
      status: 'sent',
      sentAt: now,
      secrets: null,
      lockedUntil: null,
    });
    return Promise.resolve();
  }

  markFailed(id: string, attempts: number, error: string): Promise<void> {
    Object.assign(this.stateOf(id), {
      status: 'failed',
      attempts,
      lastError: error,
      secrets: null,
      lockedUntil: null,
    });
    return Promise.resolve();
  }

  markRetry(
    id: string,
    attempts: number,
    error: string,
    availableAt: Date,
  ): Promise<void> {
    Object.assign(this.stateOf(id), {
      attempts,
      lastError: error,
      availableAt,
      lockedUntil: null,
    });
    return Promise.resolve();
  }

  stateOf(id: string): OutboxState {
    const state = this.state.get(id);
    if (!state) throw new Error(`No outbox message ${id}`);
    return state;
  }

  private toEntity(message: OutboxMessageEntity): OutboxMessageEntity {
    const state = this.stateOf(message.id);
    return new OutboxMessageEntity(
      message.id,
      message.type,
      message.version,
      message.payload,
      state.secrets,
      message.occurredAt,
      message.createdAt,
      state.status,
      state.attempts,
      state.availableAt,
      state.lockedUntil,
      state.lastError,
      state.sentAt,
    );
  }
}
