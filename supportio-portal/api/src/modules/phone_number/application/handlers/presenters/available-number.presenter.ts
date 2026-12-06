import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';

// No price until billing exists.
export interface AvailableNumberDto {
  number: string;
  locality: string | null;
  region: string | null;
  country: string;
  capabilities: { voice: boolean; sms: boolean };
}

export function toAvailableNumberDto(
  number: AvailablePhoneNumber,
): AvailableNumberDto {
  return {
    number: number.number,
    locality: number.locality,
    region: number.region,
    country: number.country,
    capabilities: {
      voice: number.capabilities.voice,
      sms: number.capabilities.sms,
    },
  };
}
