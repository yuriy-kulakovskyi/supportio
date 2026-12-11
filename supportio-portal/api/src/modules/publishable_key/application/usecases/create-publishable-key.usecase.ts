import { Injectable } from '@nestjs/common';

import { PublishableKeyService } from '@modules/publishable_key/application/services/publishable-key.service';
import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';

export interface CreatePublishableKeyCommand {
  businessId: string;
  allowedOrigins: string[];
}

@Injectable()
export class CreatePublishableKeyUseCase {
  constructor(private readonly keys: PublishableKeyService) {}

  execute(command: CreatePublishableKeyCommand): Promise<PublishableKeyEntity> {
    return this.keys.create(
      command.businessId,
      command.allowedOrigins,
      new Date(),
    );
  }
}
