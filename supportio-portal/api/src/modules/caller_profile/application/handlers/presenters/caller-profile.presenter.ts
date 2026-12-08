import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { CallerProfilePage } from '@modules/caller_profile/domain/interfaces/caller-profile.interface';

// The number is returned in full: the business owns its callers' numbers.
export interface CallerProfileDto {
  id: string;
  phoneNumber: string;
  name: string | null;
  callsCount: number;
  lastCallAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CallerProfilePageDto {
  items: CallerProfileDto[];
  // Pass back as ?cursor= for the next page; null on the last one.
  nextCursor: string | null;
}

export function toCallerProfileDto(
  profile: CallerProfileEntity,
): CallerProfileDto {
  return {
    id: profile.id,
    phoneNumber: profile.getPhoneNumber(),
    name: profile.getName(),
    callsCount: profile.callsCount,
    lastCallAt: profile.lastCallAt.toISOString(),
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };
}

export function toCallerProfilePageDto(
  page: CallerProfilePage,
): CallerProfilePageDto {
  return {
    items: page.profiles.map(toCallerProfileDto),
    nextCursor: page.nextCursor,
  };
}
