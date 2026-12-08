import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';

export abstract class CallerProfileRepository {
  abstract findById(
    id: string,
    businessId: string,
  ): Promise<CallerProfileEntity | null>;
  abstract findByBusiness(businessId: string): Promise<CallerProfileEntity[]>;
  // Creates or updates the profile; deleting is saving it with deletedAt set.
  abstract save(callerProfile: CallerProfileEntity): Promise<void>;
}
