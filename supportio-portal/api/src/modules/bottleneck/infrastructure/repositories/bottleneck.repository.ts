import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';

export abstract class BottleneckRepository {
  // Stores the cases whose id isn't stored yet and leaves the others as they
  // are, deleted ones included.
  abstract insertNew(bottlenecks: BottleneckEntity[]): Promise<void>;
}
