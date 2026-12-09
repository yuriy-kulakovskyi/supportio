import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';
import { BottleneckRepository } from '@modules/bottleneck/infrastructure/repositories/bottleneck.repository';

export class InMemoryBottleneckRepository extends BottleneckRepository {
  readonly rows = new Map<string, BottleneckEntity>();

  // Like ON CONFLICT (id) DO NOTHING.
  insertNew(bottlenecks: BottleneckEntity[]): Promise<void> {
    for (const bottleneck of bottlenecks) {
      if (!this.rows.has(bottleneck.id))
        this.rows.set(bottleneck.id, bottleneck);
    }
    return Promise.resolve();
  }
}
