import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';

export abstract class SharedComponentRepository {
  // Scoped to the business, so another business's component is simply not
  // found. Revoked components are not found either.
  abstract findById(
    id: string,
    businessId: string,
  ): Promise<SharedComponentEntity | null>;

  // Revoked ones too, so the public resolver can answer "unavailable" for
  // them; the caller checks isRevoked.
  abstract findByPublicId(
    publicId: string,
  ): Promise<SharedComponentEntity | null>;

  // The business's live components, newest first.
  abstract findByBusiness(businessId: string): Promise<SharedComponentEntity[]>;

  abstract save(component: SharedComponentEntity): Promise<void>;
}
