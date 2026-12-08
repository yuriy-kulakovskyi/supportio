import { DocumentSyncStatus } from '@modules/knowledge/domain/constants/knowledge.constants';

// How a business's knowledge stands with the call engine: when it last
// changed and how the last snapshot went. Its fields are written one at a
// time by the repository, so an edit and a finishing snapshot never undo
// each other.
export class KnowledgeSnapshotEntity {
  constructor(
    public readonly businessId: string,
    public readonly requestedAt: Date,
    public readonly lastSnapshotAt: Date | null,
    public readonly lastError: string | null,
    public readonly createdAt: Date,
  ) {}

  // A snapshot message is stale when a later edit asked for another one:
  // that later message builds it, so a burst of edits sends one snapshot.
  public isStale(messageRequestedAt: Date): boolean {
    return messageRequestedAt.getTime() < this.requestedAt.getTime();
  }

  // A snapshot's time is taken after the edit that asked for it, so the
  // agents are behind exactly while the latest edit is newer than it.
  // A document changed at `updatedAt` is in the agents' hands once a
  // snapshot went out after that change. Derived, never stored.
  public syncStatusOf(updatedAt: Date): DocumentSyncStatus {
    if (
      this.lastSnapshotAt !== null &&
      updatedAt.getTime() <= this.lastSnapshotAt.getTime()
    ) {
      return 'synced';
    }
    return this.lastError !== null ? 'failed' : 'pending';
  }

  public get isPending(): boolean {
    return (
      this.lastSnapshotAt === null ||
      this.requestedAt.getTime() > this.lastSnapshotAt.getTime()
    );
  }
}
