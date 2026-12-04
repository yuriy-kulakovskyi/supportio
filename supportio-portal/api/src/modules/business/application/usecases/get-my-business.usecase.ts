import { Injectable } from '@nestjs/common';

import { BusinessService } from '@modules/business/application/services/business.service';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import { BusinessNotFoundError } from '@modules/business/domain/errors/business.errors';

@Injectable()
export class GetMyBusinessUseCase {
  constructor(private readonly businesses: BusinessService) {}

  async execute(authUserId: string): Promise<BusinessEntity> {
    const business = await this.businesses.findById(authUserId);
    if (!business) throw new BusinessNotFoundError();
    return business;
  }
}
