import { Injectable } from '@nestjs/common';

import { BusinessService } from '@modules/business/application/services/business.service';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import { BusinessNotFoundError } from '@modules/business/domain/errors/business.errors';

@Injectable()
export class UpdateBusinessNameUseCase {
  constructor(private readonly businessService: BusinessService) {}

  async execute(businessId: string, newName: string): Promise<BusinessEntity> {
    const business = await this.businessService.findById(businessId);
    if (!business) throw new BusinessNotFoundError();

    business.rename(newName);
    return this.businessService.update(business);
  }
}
