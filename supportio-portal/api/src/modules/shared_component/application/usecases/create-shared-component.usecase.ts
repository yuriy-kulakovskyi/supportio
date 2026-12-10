import { randomBytes, randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberNotFoundError } from '@modules/phone_number/domain/errors/phone-number.errors';
import { SharedComponentService } from '@modules/shared_component/application/services/shared-component.service';
import {
  PUBLIC_ID_BYTES,
  PUBLIC_ID_PREFIX,
} from '@modules/shared_component/domain/constants/shared-component.constants';
import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';

export interface CreateSharedComponentCommand {
  businessId: string;
  phoneNumberId: string;
  label?: string | null;
}

@Injectable()
export class CreateSharedComponentUseCase {
  constructor(
    private readonly components: SharedComponentService,
    private readonly phoneNumbers: PhoneNumberService,
  ) {}

  async execute(
    command: CreateSharedComponentCommand,
  ): Promise<SharedComponentEntity> {
    // Scoped to the business, so a foreign or released number is a 404.
    const phoneNumber = await this.phoneNumbers.findActiveById(
      command.phoneNumberId,
      command.businessId,
    );
    if (!phoneNumber) throw new PhoneNumberNotFoundError();

    const component = SharedComponentEntity.create(
      {
        id: randomUUID(),
        businessId: command.businessId,
        publicId: `${PUBLIC_ID_PREFIX}${randomBytes(PUBLIC_ID_BYTES).toString('base64url')}`,
        phoneNumberId: phoneNumber.id,
        label: command.label,
      },
      new Date(),
    );
    await this.components.save(component);
    return component;
  }
}
