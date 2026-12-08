import { Injectable } from '@nestjs/common';

import { CallerProfileService } from '@modules/caller_profile/application/services/caller-profile.service';
import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { CallerProfileNotFoundError } from '@modules/caller_profile/domain/errors/caller-profile.errors';

export interface GetCallerProfileQuery {
  businessId: string;
  profileId: string;
}

@Injectable()
export class GetCallerProfileUseCase {
  constructor(private readonly profiles: CallerProfileService) {}

  async execute(query: GetCallerProfileQuery): Promise<CallerProfileEntity> {
    const profile = await this.profiles.findById(
      query.profileId,
      query.businessId,
    );
    if (!profile) throw new CallerProfileNotFoundError();
    return profile;
  }
}
