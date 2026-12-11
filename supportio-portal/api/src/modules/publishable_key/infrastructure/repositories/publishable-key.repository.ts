import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';

export abstract class PublishableKeyRepository {
  // Scoped to the business, so another business's key is simply not found.
  abstract findById(
    id: string,
    businessId: string,
  ): Promise<PublishableKeyEntity | null>;

  // Revoked keys too: the caller decides, and answers them like unknown ones.
  abstract findByKey(key: string): Promise<PublishableKeyEntity | null>;

  // The business's keys, revoked ones included, newest first.
  abstract findByBusiness(businessId: string): Promise<PublishableKeyEntity[]>;

  abstract save(key: PublishableKeyEntity): Promise<void>;
}
