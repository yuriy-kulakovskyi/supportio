import { Injectable } from '@nestjs/common';

import { SharedComponentService } from '@modules/shared_component/application/services/shared-component.service';
import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';
import { SharedComponentNotFoundError } from '@modules/shared_component/domain/errors/shared-component.errors';

export interface GetSharedComponentQuery {
  businessId: string;
  componentId: string;
}

@Injectable()
export class GetSharedComponentUseCase {
  constructor(private readonly components: SharedComponentService) {}

  async execute(
    query: GetSharedComponentQuery,
  ): Promise<SharedComponentEntity> {
    const component = await this.components.findById(
      query.componentId,
      query.businessId,
    );
    if (!component) throw new SharedComponentNotFoundError();
    return component;
  }
}
