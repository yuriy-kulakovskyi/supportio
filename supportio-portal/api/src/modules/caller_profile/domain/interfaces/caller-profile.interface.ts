import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { CallerProfileCursor } from '@modules/caller_profile/domain/value_objects/caller-profile-cursor';
import { CallerProfileSearch } from '@modules/caller_profile/domain/value_objects/caller-profile-search';

// A profile is born from the caller's first call.
export interface NewCallerProfile {
  id: string;
  businessId: string;
  phoneNumber: string;
  name: string | null;
  calledAt: Date;
}

// One stored call, as the call module hands it over. A hidden number is null.
export interface RecordedCall {
  businessId: string;
  phoneNumber: string | null;
  name: string | null;
  calledAt: Date;
}

// One page of the business's list, newest call first. search is null when
// blank; `after` is where the previous page ended.
export interface CallerProfilePageQuery {
  businessId: string;
  search: CallerProfileSearch | null;
  after: CallerProfileCursor | null;
  limit: number;
}

export interface CallerProfilePage {
  profiles: CallerProfileEntity[];
  // Null on the last page.
  nextCursor: string | null;
}
