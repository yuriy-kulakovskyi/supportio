import { Injectable } from '@nestjs/common';

import { PublishableKeyService } from '@modules/publishable_key/application/services/publishable-key.service';
import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';
import { PublishableKeyNotFoundError } from '@modules/publishable_key/domain/errors/publishable-key.errors';

// Every embed using the key stops on its next page view.
@Injectable()
export class RevokePublishableKeyUseCase {
  constructor(private readonly keys: PublishableKeyService) {}

  async execute(
    keyId: string,
    businessId: string,
  ): Promise<PublishableKeyEntity> {
    const key = await this.keys.findById(keyId, businessId);
    if (!key) throw new PublishableKeyNotFoundError();

    key.revoke(new Date());
    await this.keys.save(key);
    return key;
  }
}
