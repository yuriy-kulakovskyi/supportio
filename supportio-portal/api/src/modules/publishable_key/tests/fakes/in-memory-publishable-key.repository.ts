import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';
import { PublishableKeyRepository } from '@modules/publishable_key/infrastructure/repositories/publishable-key.repository';

export class InMemoryPublishableKeyRepository extends PublishableKeyRepository {
  readonly rows = new Map<string, PublishableKeyEntity>();

  findById(
    id: string,
    businessId: string,
  ): Promise<PublishableKeyEntity | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row?.businessId === businessId ? row : null);
  }

  findByKey(key: string): Promise<PublishableKeyEntity | null> {
    const row = [...this.rows.values()].find((item) => item.key === key);
    return Promise.resolve(row ?? null);
  }

  findByBusiness(businessId: string): Promise<PublishableKeyEntity[]> {
    const rows = [...this.rows.values()]
      .filter((row) => row.businessId === businessId)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          b.id.localeCompare(a.id),
      );
    return Promise.resolve(rows);
  }

  save(key: PublishableKeyEntity): Promise<void> {
    this.rows.set(key.id, key);
    return Promise.resolve();
  }
}
