import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';

export interface PhoneNumberDto {
  id: string;
  number: string;
  rentedAt: string;
  createdAt: string;
  releasedAt?: string | null;
}

export function toPhoneNumberDto(
  phoneNumber: PhoneNumberEntity,
): PhoneNumberDto {
  return {
    id: phoneNumber.id,
    number: phoneNumber.number,
    rentedAt: phoneNumber.rentedAt.toISOString(),
    createdAt: phoneNumber.createdAt.toISOString(),
    releasedAt: phoneNumber.releasedAt?.toISOString() ?? null,
  };
}
