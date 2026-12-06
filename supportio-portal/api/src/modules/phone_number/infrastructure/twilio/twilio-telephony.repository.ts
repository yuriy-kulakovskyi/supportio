import { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import { isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';

import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';
import { NumberSearchCriteria } from '@modules/phone_number/domain/value_objects/number-search-criteria';
import { TelephonyRepository } from '@modules/phone_number/infrastructure/repositories/telephony.repository';
import {
  toAvailablePhoneNumber,
  TwilioAvailableNumber,
} from '@modules/phone_number/infrastructure/twilio/mappers/available-phone-number.mapper';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

const TWILIO_API_URL = 'https://api.twilio.com/2010-04-01';

interface TwilioAvailableNumbersPage {
  available_phone_numbers: TwilioAvailableNumber[];
}

interface TwilioIncomingNumber {
  sid: string;
}

// Twilio's error code for a number that is no longer for sale.
const NUMBER_NOT_AVAILABLE = 21422;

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
    const url = `${this.accountUrl}/AvailablePhoneNumbers/${criteria.country}/Local.json`;

    try {
      const { data } = await firstValueFrom(
        this.http.get<TwilioAvailableNumbersPage>(url, {
          auth: this.auth,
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
      throw this.unavailable('a number search', error);
    }
  }

  async purchase(number: string): Promise<string | null> {
    const url = `${this.accountUrl}/IncomingPhoneNumbers.json`;

    try {
      const { data } = await firstValueFrom(
        this.http.post<TwilioIncomingNumber>(
          url,
          new URLSearchParams({ PhoneNumber: number }),
          { auth: this.auth },
        ),
      );
      return data.sid;
    } catch (error) {
      if (
        isAxiosError<{ code?: number }>(error) &&
        error.response?.data?.code === NUMBER_NOT_AVAILABLE
      ) {
        return null;
      }
      throw this.unavailable('a number purchase', error);
    }
  }

  async release(providerId: string): Promise<void> {
    const url = `${this.accountUrl}/IncomingPhoneNumbers/${providerId}.json`;

    try {
      await firstValueFrom(this.http.delete(url, { auth: this.auth }));
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 404) return;
      // The platform keeps paying for a number nobody releases, so whoever
      // runs the account has to be able to find it.
      this.logger.error(
        `Twilio number ${providerId} was not released; release it manually`,
      );
      throw this.unavailable('a number release', error);
    }
  }

  private get accountUrl(): string {
    return `${TWILIO_API_URL}/Accounts/${this.accountSid}`;
  }

  private get auth() {
    return { username: this.accountSid, password: this.authToken };
  }

  // A 4xx here means our request or credentials are wrong, not the client's
  // input (that was validated already), so it is worth a log.
  private unavailable(
    action: string,
    error: unknown,
  ): UpstreamUnavailableError {
    const status = isAxiosError(error) ? error.response?.status : undefined;
    if (status !== undefined && status < 500) {
      this.logger.error(`Twilio rejected ${action} with ${status}`);
    }
    return new UpstreamUnavailableError(
      'Phone number provider is unavailable.',
    );
  }
}
