import { callerProfiles } from '@drizzle/db/schema';

import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { CallerName } from '@modules/caller_profile/domain/value_objects/caller-name';
import { E164Number } from '@modules/phone_number/domain/value_objects/e164-number';

export type CallerProfileRow = typeof callerProfiles.$inferSelect;

export function toEntity(row: CallerProfileRow): CallerProfileEntity {
  return new CallerProfileEntity(
    row.id,
    row.businessId,
    new E164Number(row.phoneNumber),
    row.name ? new CallerName(row.name) : null,
    row.callsCount,
    row.lastCallAt,
    row.createdAt,
    row.updatedAt,
    row.deletedAt,
  );
}

export function toRow(profile: CallerProfileEntity): CallerProfileRow {
  return {
    id: profile.id,
    businessId: profile.businessId,
    phoneNumber: profile.getPhoneNumber(),
    name: profile.getName(),
    callsCount: profile.callsCount,
    lastCallAt: profile.lastCallAt,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
    deletedAt: profile.deletedAt,
  };
}
