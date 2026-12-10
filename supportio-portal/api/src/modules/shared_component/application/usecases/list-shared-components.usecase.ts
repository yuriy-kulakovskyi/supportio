import { Injectable } from '@nestjs/common';

import { SharedComponentService } from '@modules/shared_component/application/services/shared-component.service';
import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';

@Injectable()
export class ListSharedComponentsUseCase {
  constructor(private readonly components: SharedComponentService) {}

  execute(businessId: string): Promise<SharedComponentEntity[]> {
    return this.components.findByBusiness(businessId);
  }
}
