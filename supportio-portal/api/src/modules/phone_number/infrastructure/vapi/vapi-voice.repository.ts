import { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import { isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';

import { VoiceRepository } from '@modules/phone_number/infrastructure/repositories/voice.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

const VAPI_API_URL = 'https://api.vapi.ai';

interface VapiPhoneNumber {
  id: string;
}

export interface TwilioCredentials {
  accountSid: string;
  authToken: string;
}

export class VapiVoiceRepository extends VoiceRepository {
  private readonly logger = new Logger(VapiVoiceRepository.name);

  constructor(
    private readonly http: HttpService,
    private readonly apiKey: string,
    // Vapi answers calls on a Twilio number only with the account that owns it.
    private readonly twilio: TwilioCredentials,
  ) {
    super();
  }

  async importNumber(number: string): Promise<string> {
    try {
      const { data } = await firstValueFrom(
        this.http.post<VapiPhoneNumber>(
          `${VAPI_API_URL}/phone-number`,
          {
            provider: 'twilio',
            number,
            twilioAccountSid: this.twilio.accountSid,
            twilioAuthToken: this.twilio.authToken,
          },
          { headers: this.headers },
        ),
      );
      return data.id;
    } catch (error) {
      throw this.unavailable('a number import', error);
    }
  }

  async removeNumber(voiceId: string): Promise<void> {
    try {
      await firstValueFrom(
        this.http.delete(`${VAPI_API_URL}/phone-number/${voiceId}`, {
          headers: this.headers,
        }),
      );
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 404) return;
      // A number left in Vapi still answers calls with no owner behind it.
      this.logger.error(
        `Vapi number ${voiceId} was not removed; remove it manually`,
      );
      throw this.unavailable('a number removal', error);
    }
  }

  private get headers() {
    return { Authorization: `Bearer ${this.apiKey}` };
  }

  // A 4xx here means our request or credentials are wrong, so it is worth a log.
  private unavailable(
    action: string,
    error: unknown,
  ): UpstreamUnavailableError {
    const status = isAxiosError(error) ? error.response?.status : undefined;
    if (status !== undefined && status < 500) {
      this.logger.error(`Vapi rejected ${action} with ${status}`);
    }
    return new UpstreamUnavailableError('Voice platform is unavailable.');
  }
}
