import { Injectable } from '@nestjs/common';

import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';
import { SharedComponentRepository } from '@modules/shared_component/infrastructure/repositories/shared-component.repository';

@Injectable()
export class SharedComponentService {
  constructor(private readonly components: SharedComponentRepository) {}

  findById(
    id: string,
    businessId: string,
  ): Promise<SharedComponentEntity | null> {
    return this.components.findById(id, businessId);
  }

  findByBusiness(businessId: string): Promise<SharedComponentEntity[]> {
    return this.components.findByBusiness(businessId);
  }

  save(component: SharedComponentEntity): Promise<void> {
    return this.components.save(component);
  }
}
