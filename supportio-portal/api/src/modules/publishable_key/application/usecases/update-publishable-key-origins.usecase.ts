import { Injectable } from '@nestjs/common';

import { PublishableKeyService } from '@modules/publishable_key/application/services/publishable-key.service';
import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';
import { PublishableKeyNotFoundError } from '@modules/publishable_key/domain/errors/publishable-key.errors';

export interface UpdatePublishableKeyOriginsCommand {
  businessId: string;
  keyId: string;
  allowedOrigins: string[];
}

// The key stays the same, so sites that embed it keep working.
@Injectable()
export class UpdatePublishableKeyOriginsUseCase {
  constructor(private readonly keys: PublishableKeyService) {}

  async execute(
    command: UpdatePublishableKeyOriginsCommand,
  ): Promise<PublishableKeyEntity> {
    const key = await this.keys.findById(command.keyId, command.businessId);
    if (!key) throw new PublishableKeyNotFoundError();

    key.updateOrigins(command.allowedOrigins);
    await this.keys.save(key);
    return key;
  }
}
