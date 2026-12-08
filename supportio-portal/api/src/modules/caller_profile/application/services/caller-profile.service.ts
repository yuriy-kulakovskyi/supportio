import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { RecordedCall } from '@modules/caller_profile/domain/interfaces/caller-profile.interface';
import { CallerProfileRepository } from '@modules/caller_profile/infrastructure/repositories/caller-profile.repository';

@Injectable()
export class CallerProfileService {
  constructor(private readonly profiles: CallerProfileRepository) {}

  // Called inside the call's transaction, so the profile row stays locked
  // until the call commits. Two first calls at once: the second save hits the
  // unique index, the call's transaction rolls back, and the redelivered
  // message finds the profile the first one made.
  async recordCall(call: RecordedCall, now: Date): Promise<void> {
    if (!call.phoneNumber) return;

    const profile = await this.profiles.findLiveByNumber(
      call.phoneNumber,
      call.businessId,
    );

    if (profile) {
      profile.recordCall(call.calledAt, call.name, now);
      await this.profiles.save(profile);
      return;
    }

    await this.profiles.save(
      CallerProfileEntity.create(
        {
          id: randomUUID(),
          businessId: call.businessId,
          phoneNumber: call.phoneNumber,
          name: call.name,
          calledAt: call.calledAt,
        },
        now,
      ),
    );
  }
}
