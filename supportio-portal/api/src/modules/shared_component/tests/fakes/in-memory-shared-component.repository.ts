import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';
import { SharedComponentRepository } from '@modules/shared_component/infrastructure/repositories/shared-component.repository';

export class InMemorySharedComponentRepository extends SharedComponentRepository {
  readonly rows = new Map<string, SharedComponentEntity>();

  findById(
    id: string,
    businessId: string,
  ): Promise<SharedComponentEntity | null> {
    const row = this.rows.get(id);
    const live = row && row.businessId === businessId && !row.isRevoked;
    return Promise.resolve(live ? row : null);
  }

  findByPublicId(publicId: string): Promise<SharedComponentEntity | null> {
    const row = [...this.rows.values()].find(
      (component) => component.publicId === publicId,
    );
    return Promise.resolve(row ?? null);
  }

  findByBusiness(businessId: string): Promise<SharedComponentEntity[]> {
    const live = [...this.rows.values()]
      .filter((row) => row.businessId === businessId && !row.isRevoked)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          b.id.localeCompare(a.id),
      );
    return Promise.resolve(live);
  }

  save(component: SharedComponentEntity): Promise<void> {
    this.rows.set(component.id, component);
    return Promise.resolve();
  }
}
