import { phoneNumbers } from '@drizzle/db/schema';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import { E164Number } from '@modules/phone_number/domain/value_objects/e164-number';

export type PhoneNumberRow = typeof phoneNumbers.$inferSelect;

export function toEntity(row: PhoneNumberRow): PhoneNumberEntity {
  return new PhoneNumberEntity(
    row.id,
    row.businessId,
    new E164Number(row.number),
    row.twilioSid,
    row.vapiPhoneNumberId,
    row.rentedAt,
    row.createdAt,
    row.releasedAt,
  );
}

export function toRow(phoneNumber: PhoneNumberEntity): PhoneNumberRow {
  return {
    id: phoneNumber.id,
    businessId: phoneNumber.businessId,
    number: phoneNumber.number,
    twilioSid: phoneNumber.twilioSid,
    vapiPhoneNumberId: phoneNumber.vapiPhoneNumberId,
    rentedAt: phoneNumber.rentedAt,
    createdAt: phoneNumber.createdAt,
    releasedAt: phoneNumber.releasedAt,
  };
}
