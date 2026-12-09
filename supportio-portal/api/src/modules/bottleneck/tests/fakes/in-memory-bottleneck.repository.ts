import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';
import { BottleneckPageQuery } from '@modules/bottleneck/domain/interfaces/bottleneck.interface';
import { BottleneckRepository } from '@modules/bottleneck/infrastructure/repositories/bottleneck.repository';

// Same order as Postgres: UUIDs compare like their lowercase hex.
const newestFirst = (a: BottleneckEntity, b: BottleneckEntity) =>
  b.learnedAt.getTime() - a.learnedAt.getTime() ||
  (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

export class InMemoryBottleneckRepository extends BottleneckRepository {
  readonly rows = new Map<string, BottleneckEntity>();
  // What is stored, apart from the entities handed out, so a deletion only
  // counts once it is saved, as in the database.
  private readonly storedDeletions = new Map<string, Date>();

  // Like ON CONFLICT (id) DO NOTHING.
  insertNew(bottlenecks: BottleneckEntity[]): Promise<void> {
    for (const bottleneck of bottlenecks) {
      if (!this.rows.has(bottleneck.id))
        this.rows.set(bottleneck.id, bottleneck);
    }
    return Promise.resolve();
  }

  findById(id: string, businessId: string): Promise<BottleneckEntity | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row?.businessId === businessId ? row : null);
  }

  findPage(query: BottleneckPageQuery): Promise<BottleneckEntity[]> {
    const { after, search } = query;
    const matches = (row: BottleneckEntity) =>
      row.businessId === query.businessId &&
      !this.isStoredDeleted(row) &&
      (!query.agentId || row.agentId === query.agentId) &&
      (!search || row.problem.toLowerCase().includes(search.toLowerCase())) &&
      (!after ||
        row.learnedAt < after.learnedAt ||
        (row.learnedAt.getTime() === after.learnedAt.getTime() &&
          row.id < after.id));

    const page = [...this.rows.values()]
      .filter(matches)
      .sort(newestFirst)
      .slice(0, query.limit);
    return Promise.resolve(page);
  }

  // Like UPDATE … WHERE "deletedAt" IS NULL.
  saveDeletion(bottleneck: BottleneckEntity): Promise<boolean> {
    if (!bottleneck.deletedAt || this.storedDeletions.has(bottleneck.id)) {
      return Promise.resolve(false);
    }
    this.storedDeletions.set(bottleneck.id, bottleneck.deletedAt);
    return Promise.resolve(true);
  }

  private isStoredDeleted(row: BottleneckEntity): boolean {
    return this.storedDeletions.has(row.id) || row.isDeleted;
  }
}
