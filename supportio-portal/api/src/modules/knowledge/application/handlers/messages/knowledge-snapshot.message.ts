import { SNAPSHOT_DELAY_MS } from '@modules/knowledge/domain/constants/knowledge.constants';
import { NewOutboxMessage } from '@modules/messaging/domain/entities/outbox-message.entity';

// A local message (never sent to the engine): build and send the business's
// knowledge snapshot once its edits have settled.
export const KNOWLEDGE_SNAPSHOT = 'knowledge.snapshot';

export interface KnowledgeSnapshotPayload {
  business_id: string;
  // Matches the business's requestedAt when queued; older than it once a
  // later edit has queued another message.
  requested_at: string;
}

// Waits a few seconds, so the edits of a burst all fall before it runs and
// only the last one's message builds the snapshot.
export function knowledgeSnapshotMessage(
  businessId: string,
  now: Date,
): Omit<NewOutboxMessage, 'id'> {
  const payload: KnowledgeSnapshotPayload = {
    business_id: businessId,
    requested_at: now.toISOString(),
  };
  return {
    type: KNOWLEDGE_SNAPSHOT,
    payload: { ...payload },
    availableAt: new Date(now.getTime() + SNAPSHOT_DELAY_MS),
  };
}
