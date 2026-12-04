import { BusinessEntity } from '@modules/business/domain/entities/business.entity';

export abstract class BusinessRepository {
  abstract findById(id: string): Promise<BusinessEntity | null>;

  abstract insertIfAbsent(business: BusinessEntity): Promise<BusinessEntity>;

  abstract update(business: BusinessEntity): Promise<void>;
}
