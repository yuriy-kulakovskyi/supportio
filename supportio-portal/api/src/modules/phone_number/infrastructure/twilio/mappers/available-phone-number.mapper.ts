import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';

// One entry of Twilio's AvailablePhoneNumbers response.
export interface TwilioAvailableNumber {
  phone_number: string;
  locality: string | null;
  region: string | null;
  iso_country: string;
  capabilities: { voice?: boolean; SMS?: boolean };
}

export function toAvailablePhoneNumber(
  number: TwilioAvailableNumber,
): AvailablePhoneNumber {
  return {
    number: number.phone_number,
    // Twilio sends empty strings for unknown places; null says so plainly.
    locality: number.locality || null,
    region: number.region || null,
    country: number.iso_country,
    capabilities: {
      voice: number.capabilities.voice ?? false,
      sms: number.capabilities.SMS ?? false,
    },
  };
}
