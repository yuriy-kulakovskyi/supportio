import { HttpModule, HttpService } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { BusinessModule } from '@modules/business/business.module';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { TelephonyService } from '@modules/phone_number/application/services/telephony.service';
import { VoiceService } from '@modules/phone_number/application/services/voice.service';
import { ListPhoneNumbersUseCase } from '@modules/phone_number/application/usecases/list-phone-numbers.usecase';
import { ReleasePhoneNumberUseCase } from '@modules/phone_number/application/usecases/release-phone-number.usecase';
import { RentPhoneNumberUseCase } from '@modules/phone_number/application/usecases/rent-phone-number.usecase';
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
  // HttpModule backs the AuthGuard and the Twilio and Vapi adapters;
  // BusinessModule lets a rent check that the business exists.
  imports: [HttpModule, BusinessModule],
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
    PhoneNumberService,
    TelephonyService,
    VoiceService,
    SearchAvailableNumbersUseCase,
    RentPhoneNumberUseCase,
    ListPhoneNumbersUseCase,
    ReleasePhoneNumberUseCase,
  ],
  // Agents check that their number is the business's and still rented.
  exports: [PhoneNumberService],
})
export class PhoneNumberModule {}
