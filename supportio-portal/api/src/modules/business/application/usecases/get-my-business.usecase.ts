import { Injectable } from '@nestjs/common';

import { BusinessService } from '@modules/business/application/services/business.service';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';

@Injectable()
export class GetMyBusinessUseCase {
  constructor(private readonly businesses: BusinessService) {}

  // Null when the user is authenticated but has not been synced yet.
  execute(authUserId: string): Promise<BusinessEntity | null> {
    return this.businesses.findById(authUserId);
  }
}
