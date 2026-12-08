import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { CallerProfilePageQuery } from '@modules/caller_profile/domain/interfaces/caller-profile.interface';

export abstract class CallerProfileRepository {
  abstract findById(
    id: string,
    businessId: string,
  ): Promise<CallerProfileEntity | null>;
  // Up to query.limit live profiles, newest lastCallAt first (ties by id),
  // matching the search as CallerProfileSearch describes.
  abstract findPage(
    query: CallerProfilePageQuery,
  ): Promise<CallerProfileEntity[]>;
  // Locks the profile for the rest of the transaction.
  abstract findLiveByNumber(
    phoneNumber: string,
    businessId: string,
  ): Promise<CallerProfileEntity | null>;
  // Creates or updates the profile; deleting is saving it with deletedAt set.
  abstract save(callerProfile: CallerProfileEntity): Promise<void>;
}
