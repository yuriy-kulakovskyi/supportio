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
}
