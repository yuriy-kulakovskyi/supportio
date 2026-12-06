import { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import { isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';

import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';
import { NumberSearchCriteria } from '@modules/phone_number/domain/value_objects/number-search-criteria';
import { TelephonyRepository } from '@modules/phone_number/infrastructure/repositories/telephony.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

const TWILIO_API_URL = 'https://api.twilio.com/2010-04-01';

interface TwilioAvailableNumber {
  phone_number: string;
  locality: string | null;
  region: string | null;
  iso_country: string;
  capabilities: { voice?: boolean; SMS?: boolean };
}

interface TwilioAvailableNumbersPage {
  available_phone_numbers: TwilioAvailableNumber[];
}

export class TwilioTelephonyRepository extends TelephonyRepository {
  private readonly logger = new Logger(TwilioTelephonyRepository.name);

  constructor(
    private readonly http: HttpService,
    private readonly accountSid: string,
    private readonly authToken: string,
  ) {
    super();
  }

  async searchAvailable(
    criteria: NumberSearchCriteria,
  ): Promise<AvailablePhoneNumber[]> {
    const url = `${TWILIO_API_URL}/Accounts/${this.accountSid}/AvailablePhoneNumbers/${criteria.country}/Local.json`;

    try {
      const { data } = await firstValueFrom(
        this.http.get<TwilioAvailableNumbersPage>(url, {
          auth: { username: this.accountSid, password: this.authToken },
          params: {
            AreaCode: criteria.areaCode ?? undefined,
            Contains: criteria.contains ?? undefined,
            PageSize: criteria.limit,
          },
        }),
      );
      return data.available_phone_numbers.map(toAvailablePhoneNumber);
    } catch (error) {
      // Twilio answers 404 when it has no local inventory for a country,
      // which for the business simply means nothing is on offer.
      if (isAxiosError(error) && error.response?.status === 404) return [];

      // Any other 4xx means our request or credentials are wrong, not the
      // client's input (that was validated already), so it is worth a log.
      const status = isAxiosError(error) ? error.response?.status : undefined;
      if (status !== undefined && status < 500) {
        this.logger.error(`Twilio rejected a number search with ${status}`);
      }
      throw new UpstreamUnavailableError(
        'Phone number provider is unavailable.',
      );
    }
  }
}

function toAvailablePhoneNumber(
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
