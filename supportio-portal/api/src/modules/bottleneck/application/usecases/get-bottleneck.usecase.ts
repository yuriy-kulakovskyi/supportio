import { Injectable } from '@nestjs/common';

import { BottleneckService } from '@modules/bottleneck/application/services/bottleneck.service';
import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';
import { BottleneckNotFoundError } from '@modules/bottleneck/domain/errors/bottleneck.errors';

export interface GetBottleneckQuery {
  businessId: string;
  bottleneckId: string;
}

@Injectable()
export class GetBottleneckUseCase {
  constructor(private readonly bottlenecks: BottleneckService) {}

  // A deleted case is gone for the business, as in the list. The lookup
  // finds deleted ones (deleting twice relies on it), so this hides them.
  async execute(query: GetBottleneckQuery): Promise<BottleneckEntity> {
    const bottleneck = await this.bottlenecks.findById(
      query.bottleneckId,
      query.businessId,
    );
    if (!bottleneck || bottleneck.isDeleted) {
      throw new BottleneckNotFoundError();
    }
    return bottleneck;
  }
}
