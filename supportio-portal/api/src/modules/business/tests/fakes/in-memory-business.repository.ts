import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import { BusinessRepository } from '@modules/business/infrastructure/repositories/business.repository';

export class InMemoryBusinessRepository extends BusinessRepository {
  readonly rows = new Map<string, BusinessEntity>();

  findById(id: string): Promise<BusinessEntity | null> {
    return Promise.resolve(this.rows.get(id) ?? null);
  }

  insertIfAbsent(business: BusinessEntity): Promise<BusinessEntity> {
    const existing = this.rows.get(business.id);
    if (existing) return Promise.resolve(existing);
    this.rows.set(business.id, business);
    return Promise.resolve(business);
  }

  update(business: BusinessEntity): Promise<void> {
    this.rows.set(business.id, business);
    return Promise.resolve();
  }
}
