import { KnowledgeSnapshotEntity } from '@modules/knowledge/domain/entities/knowledge-snapshot.entity';

// Each write touches only its own columns, in one statement, so an edit
// asking for a snapshot and a snapshot finishing can't overwrite each other.
export abstract class KnowledgeSnapshotRepository {
  abstract find(businessId: string): Promise<KnowledgeSnapshotEntity | null>;

  // Creates the business's row on its first edit (createdAt = now), and
  // moves requestedAt forward on every later one, never back.
  abstract request(businessId: string, now: Date): Promise<void>;

  // A snapshot went out: lastSnapshotAt moves forward, never back, so an
  // older snapshot finishing late can't hide a newer one. Clears lastError.
  abstract recordSent(businessId: string, snapshotAt: Date): Promise<void>;

  abstract recordError(businessId: string, error: string): Promise<void>;
}
