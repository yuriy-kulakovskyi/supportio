import { Injectable } from '@nestjs/common';

import { SharedComponentService } from '@modules/shared_component/application/services/shared-component.service';
import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';
import { SharedComponentNotFoundError } from '@modules/shared_component/domain/errors/shared-component.errors';

export interface RevokeSharedComponentCommand {
  businessId: string;
  componentId: string;
}

// Its embeds start answering "unavailable" on their next request.
@Injectable()
export class RevokeSharedComponentUseCase {
  constructor(private readonly components: SharedComponentService) {}

  async execute(
    command: RevokeSharedComponentCommand,
  ): Promise<SharedComponentEntity> {
    const component = await this.components.findById(
      command.componentId,
      command.businessId,
    );
    if (!component) throw new SharedComponentNotFoundError();

    component.revoke(new Date());
    await this.components.save(component);
    return component;
  }
}
