import { Injectable } from '@nestjs/common';

import { PublishableKeyService } from '@modules/publishable_key/application/services/publishable-key.service';
import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';

@Injectable()
export class ListPublishableKeysUseCase {
  constructor(private readonly keys: PublishableKeyService) {}

  execute(businessId: string): Promise<PublishableKeyEntity[]> {
    return this.keys.findByBusiness(businessId);
  }
}
