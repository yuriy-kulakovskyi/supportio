import { Injectable } from '@nestjs/common';

import { BusinessService } from '@modules/business/application/services/business.service';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { SharedComponentService } from '@modules/shared_component/application/services/shared-component.service';
import { ComponentResolution } from '@modules/shared_component/domain/interfaces/component-resolution.interface';
import { ComponentPublicId } from '@modules/shared_component/domain/value_objects/component-public-id';

const UNAVAILABLE: ComponentResolution = { status: 'unavailable' };

// The number a business's embed shows, worked out on every request, so a
// suspension, revocation or release takes effect on the very next one.
@Injectable()
export class ResolvePublicComponentUseCase {
  constructor(
    private readonly components: SharedComponentService,
    private readonly businesses: BusinessService,
    private readonly phoneNumbers: PhoneNumberService,
  ) {}

  async execute(publicId: string): Promise<ComponentResolution> {
    // Throws on a malformed id, so junk never reaches the database.
    const id = new ComponentPublicId(publicId);

    const component = await this.components.findByPublicId(id.value);
    if (!component || component.isRevoked) return UNAVAILABLE;

    const business = await this.businesses.findById(component.businessId);
    if (!business || business.isSuspended) return UNAVAILABLE;

    // Scoped to the component's business, so it can only ever show that
    // business's own, still rented number.
    const phoneNumber = await this.phoneNumbers.findActiveById(
      component.phoneNumberId,
      component.businessId,
    );
    if (!phoneNumber) return UNAVAILABLE;

    return {
      status: 'available',
      number: phoneNumber.number,
      label: component.label,
    };
  }
}
