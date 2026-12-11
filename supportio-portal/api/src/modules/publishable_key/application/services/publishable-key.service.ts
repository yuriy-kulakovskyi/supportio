import { randomBytes, randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import {
  PUBLISHABLE_KEY_BYTES,
  PUBLISHABLE_KEY_PREFIX,
} from '@modules/publishable_key/domain/constants/publishable-key.constants';
import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';
import { PublishableKeyRepository } from '@modules/publishable_key/infrastructure/repositories/publishable-key.repository';

@Injectable()
export class PublishableKeyService {
  constructor(private readonly keys: PublishableKeyRepository) {}

  async create(
    businessId: string,
    allowedOrigins: readonly string[],
    now: Date,
  ): Promise<PublishableKeyEntity> {
    const key = PublishableKeyEntity.create(
      {
        id: randomUUID(),
        businessId,
        // Unguessable, so a key can't be found by trying; not a secret.
        key: `${PUBLISHABLE_KEY_PREFIX}${randomBytes(PUBLISHABLE_KEY_BYTES).toString('base64url')}`,
        allowedOrigins,
      },
      now,
    );
    await this.keys.save(key);
    return key;
  }

  findById(
    id: string,
    businessId: string,
  ): Promise<PublishableKeyEntity | null> {
    return this.keys.findById(id, businessId);
  }

  findByKey(key: string): Promise<PublishableKeyEntity | null> {
    return this.keys.findByKey(key);
  }

  findByBusiness(businessId: string): Promise<PublishableKeyEntity[]> {
    return this.keys.findByBusiness(businessId);
  }

  save(key: PublishableKeyEntity): Promise<void> {
    return this.keys.save(key);
  }
}
