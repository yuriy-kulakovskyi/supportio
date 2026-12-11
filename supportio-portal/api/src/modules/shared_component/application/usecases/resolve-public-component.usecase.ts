import { Injectable } from '@nestjs/common';

import { BusinessService } from '@modules/business/application/services/business.service';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PublishableKeyService } from '@modules/publishable_key/application/services/publishable-key.service';
import {
  LAST_USED_WRITE_INTERVAL_MS,
  PUBLISHABLE_KEY_PATTERN,
} from '@modules/publishable_key/domain/constants/publishable-key.constants';
import {
  InvalidPublishableKeyError,
  OriginNotAllowedError,
} from '@modules/publishable_key/domain/errors/publishable-key.errors';
import { SharedComponentService } from '@modules/shared_component/application/services/shared-component.service';
import { ComponentResolution } from '@modules/shared_component/domain/interfaces/component-resolution.interface';
import { ComponentPublicId } from '@modules/shared_component/domain/value_objects/component-public-id';

export interface ResolvePublicComponentQuery {
  publicId: string;
  // The embed's publishable key (X-Supportio-Key).
  key: string | null;
  // The page's Origin header; browsers always send it on this request.
  origin: string | null;
}

const UNAVAILABLE: ComponentResolution = { status: 'unavailable' };

// The number a business's embed shows, worked out on every request, so a
// suspension, revocation or release takes effect on the very next one.
@Injectable()
export class ResolvePublicComponentUseCase {
  constructor(
    private readonly components: SharedComponentService,
    private readonly publishableKeys: PublishableKeyService,
    private readonly businesses: BusinessService,
    private readonly phoneNumbers: PhoneNumberService,
  ) {}

  async execute(
    query: ResolvePublicComponentQuery,
  ): Promise<ComponentResolution> {
    // Throws on a malformed id, so junk never reaches the database.
    const id = new ComponentPublicId(query.publicId);

    // Checked before any lookup, for the same reason; an sk_ secret key is
    // never accepted here.
    if (!query.key || !PUBLISHABLE_KEY_PATTERN.test(query.key)) {
      throw new InvalidPublishableKeyError();
    }
    const key = await this.publishableKeys.findByKey(query.key);
    if (!key || key.isRevoked) throw new InvalidPublishableKeyError();
    if (!key.allows(query.origin)) throw new OriginNotAllowedError();

    const now = new Date();
    if (
      !key.lastUsedAt ||
      now.getTime() - key.lastUsedAt.getTime() > LAST_USED_WRITE_INTERVAL_MS
    ) {
      key.markUsed(now);
      await this.publishableKeys.save(key);
    }

    // Another business's component answers like an unknown one: a key only
    // ever shows its own business's numbers.
    const component = await this.components.findByPublicId(id.value);
    if (
      !component ||
      component.isRevoked ||
      component.businessId !== key.businessId
    ) {
      return UNAVAILABLE;
    }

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
