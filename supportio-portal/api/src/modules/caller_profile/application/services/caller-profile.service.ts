import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import {
  PAGE_SIZE_DEFAULT,
  PAGE_SIZE_MAX,
} from '@modules/caller_profile/domain/constants/caller-profile.constants';
import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import {
  CallerProfilePage,
  RecordedCall,
} from '@modules/caller_profile/domain/interfaces/caller-profile.interface';
import {
  CallerProfileCursor,
  toCursorToken,
} from '@modules/caller_profile/domain/value_objects/caller-profile-cursor';
import { CallerProfileSearch } from '@modules/caller_profile/domain/value_objects/caller-profile-search';
import { CallerProfileRepository } from '@modules/caller_profile/infrastructure/repositories/caller-profile.repository';

// The list as the business asks for it; everything but the business is
// optional.
export interface CallerProfileListRequest {
  businessId: string;
  search?: string;
  cursor?: string;
  limit?: number;
}

@Injectable()
export class CallerProfileService {
  constructor(private readonly profiles: CallerProfileRepository) {}

  findById(
    id: string,
    businessId: string,
  ): Promise<CallerProfileEntity | null> {
    return this.profiles.findById(id, businessId);
  }

  save(profile: CallerProfileEntity): Promise<void> {
    return this.profiles.save(profile);
  }

  // One row more than the page tells whether another page follows, without
  // counting the whole list.
  async findPage(
    request: CallerProfileListRequest,
  ): Promise<CallerProfilePage> {
    const limit = Math.min(
      Math.max(request.limit ?? PAGE_SIZE_DEFAULT, 1),
      PAGE_SIZE_MAX,
    );
    const rows = await this.profiles.findPage({
      businessId: request.businessId,
      search: request.search?.trim()
        ? new CallerProfileSearch(request.search)
        : null,
      after: request.cursor ? new CallerProfileCursor(request.cursor) : null,
      limit: limit + 1,
    });

    const profiles = rows.slice(0, limit);
    const hasMore = rows.length > limit;
    return {
      profiles,
      nextCursor: hasMore ? toCursorToken(profiles[profiles.length - 1]) : null,
    };
  }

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
