import { Injectable } from '@nestjs/common';

import { CallerProfileService } from '@modules/caller_profile/application/services/caller-profile.service';
import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { CallerProfileNotFoundError } from '@modules/caller_profile/domain/errors/caller-profile.errors';

export interface DeleteCallerProfileCommand {
  businessId: string;
  profileId: string;
}

// Soft: the caller's past calls keep their number, and the next call from it
// starts a new profile.
@Injectable()
export class DeleteCallerProfileUseCase {
  constructor(private readonly profiles: CallerProfileService) {}

  async execute(
    command: DeleteCallerProfileCommand,
  ): Promise<CallerProfileEntity> {
    const profile = await this.profiles.findById(
      command.profileId,
      command.businessId,
    );
    if (!profile) throw new CallerProfileNotFoundError();

    profile.delete(new Date());
    await this.profiles.save(profile);
    return profile;
  }
}
