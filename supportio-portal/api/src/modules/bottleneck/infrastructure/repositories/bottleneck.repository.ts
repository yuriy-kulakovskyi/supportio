import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';
import { BottleneckPageQuery } from '@modules/bottleneck/domain/interfaces/bottleneck.interface';

export abstract class BottleneckRepository {
  // Stores the cases whose id isn't stored yet and leaves the others as they
  // are, deleted ones included.
  abstract insertNew(bottlenecks: BottleneckEntity[]): Promise<void>;

  // Scoped to the business, deleted cases included, so deleting one twice
  // finds it again instead of answering 404.
  abstract findById(
    id: string,
    businessId: string,
  ): Promise<BottleneckEntity | null>;

  // Up to query.limit visible cases, newest learnedAt first (ties by id).
  abstract findPage(query: BottleneckPageQuery): Promise<BottleneckEntity[]>;

  // Stores the case's deletion unless it was deleted already. True only for
  // the request that deleted it, so two deletes at once tell the engine once.
  abstract saveDeletion(bottleneck: BottleneckEntity): Promise<boolean>;
}
