import { Injectable } from '@nestjs/common';

import {
  CallerProfileListRequest,
  CallerProfileService,
} from '@modules/caller_profile/application/services/caller-profile.service';
import { CallerProfilePage } from '@modules/caller_profile/domain/interfaces/caller-profile.interface';

@Injectable()
export class ListCallerProfilesUseCase {
  constructor(private readonly profiles: CallerProfileService) {}

  execute(query: CallerProfileListRequest): Promise<CallerProfilePage> {
    return this.profiles.findPage(query);
  }
}
