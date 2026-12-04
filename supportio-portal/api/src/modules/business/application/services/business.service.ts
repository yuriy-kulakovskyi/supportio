import { Injectable } from '@nestjs/common';

import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import { BusinessRepository } from '@modules/business/infrastructure/repositories/business.repository';

@Injectable()
export class BusinessService {
  constructor(private readonly businesses: BusinessRepository) {}

  findById(id: string): Promise<BusinessEntity | null> {
    return this.businesses.findById(id);
  }

  // Idempotent: concurrent first logins end up with the same stored business.
  createIfAbsent(business: BusinessEntity): Promise<BusinessEntity> {
    return this.businesses.insertIfAbsent(business);
  }

  // update business name
  async update(business: BusinessEntity): Promise<BusinessEntity> {
    return this.businesses.update(business).then(() => business);
  }
}
