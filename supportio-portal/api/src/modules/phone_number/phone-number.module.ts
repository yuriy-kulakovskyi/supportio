import { HttpModule, HttpService } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { TelephonyService } from '@modules/phone_number/application/services/telephony.service';
import { SearchAvailableNumbersUseCase } from '@modules/phone_number/application/usecases/search-available-numbers.usecase';
import { PhoneNumberController } from '@modules/phone_number/controllers/phone_number.controller';
import { DrizzlePhoneNumberRepository } from '@modules/phone_number/infrastructure/db/repositories/drizzle-phone-number.repository';
import { PhoneNumberRepository } from '@modules/phone_number/infrastructure/repositories/phone-number.repository';
import { TelephonyRepository } from '@modules/phone_number/infrastructure/repositories/telephony.repository';
import { VoiceRepository } from '@modules/phone_number/infrastructure/repositories/voice.repository';
import { TwilioTelephonyRepository } from '@modules/phone_number/infrastructure/twilio/twilio-telephony.repository';
import { VapiVoiceRepository } from '@modules/phone_number/infrastructure/vapi/vapi-voice.repository';

// Fails at boot, so missing credentials never surface later as 502s.
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

@Module({
  // HttpModule backs the AuthGuard and the Twilio and Vapi adapters.
  imports: [HttpModule],
  controllers: [PhoneNumberController],
  providers: [
    {
      provide: PhoneNumberRepository,
      useFactory: () => new DrizzlePhoneNumberRepository(db, db.$client),
    },
    {
      provide: TelephonyRepository,
      inject: [HttpService],
      useFactory: (http: HttpService) =>
        new TwilioTelephonyRepository(
          http,
          requireEnv('TWILIO_ACCOUNT_SID'),
          requireEnv('TWILIO_AUTH_TOKEN'),
        ),
    },
    {
      provide: VoiceRepository,
      inject: [HttpService],
      useFactory: (http: HttpService) =>
        new VapiVoiceRepository(http, requireEnv('VAPI_API_KEY'), {
          accountSid: requireEnv('TWILIO_ACCOUNT_SID'),
          authToken: requireEnv('TWILIO_AUTH_TOKEN'),
        }),
    },
    TelephonyService,
    SearchAvailableNumbersUseCase,
  ],
})
export class PhoneNumberModule {}
