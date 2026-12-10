import { Injectable } from '@nestjs/common';

import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberNotFoundError } from '@modules/phone_number/domain/errors/phone-number.errors';
import { SharedComponentService } from '@modules/shared_component/application/services/shared-component.service';
import {
  SharedComponentChanges,
  SharedComponentEntity,
} from '@modules/shared_component/domain/entities/shared-component.entity';
import { SharedComponentNotFoundError } from '@modules/shared_component/domain/errors/shared-component.errors';

export interface UpdateSharedComponentCommand {
  businessId: string;
  componentId: string;
  changes: SharedComponentChanges;
}

@Injectable()
export class UpdateSharedComponentUseCase {
  constructor(
    private readonly components: SharedComponentService,
    private readonly phoneNumbers: PhoneNumberService,
  ) {}

  async execute(
    command: UpdateSharedComponentCommand,
  ): Promise<SharedComponentEntity> {
    const component = await this.components.findById(
      command.componentId,
      command.businessId,
    );
    if (!component) throw new SharedComponentNotFoundError();

    // The same check as on create, so an update can't point a component at
    // a foreign or released number.
    const { phoneNumberId } = command.changes;
    if (
      phoneNumberId !== undefined &&
      !(await this.phoneNumbers.findActiveById(
        phoneNumberId,
        command.businessId,
      ))
    ) {
      throw new PhoneNumberNotFoundError();
    }

    component.update(command.changes, new Date());
    await this.components.save(component);
    return component;
  }
}
