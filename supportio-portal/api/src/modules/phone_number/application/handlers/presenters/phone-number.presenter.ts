import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';

export interface PhoneNumberDto {
  id: string;
  number: string;
  // Null while the number is free for an agent.
  agentId: string | null;
  rentedAt: string;
  createdAt: string;
  releasedAt?: string | null;
}

// A number just rented or released has no agent, so only the list passes one.
export function toPhoneNumberDto(
  phoneNumber: PhoneNumberEntity,
  agentId: string | null = null,
): PhoneNumberDto {
  return {
    id: phoneNumber.id,
    number: phoneNumber.number,
    agentId,
    rentedAt: phoneNumber.rentedAt.toISOString(),
    createdAt: phoneNumber.createdAt.toISOString(),
    releasedAt: phoneNumber.releasedAt?.toISOString() ?? null,
  };
}
