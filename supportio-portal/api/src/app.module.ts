import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';

import { BusinessModule } from '@modules/business/business.module';
import { AllExceptionsFilter } from '@shared/filters/all-exceptions.filter';
import { SuccessResponseInterceptor } from '@shared/interceptors/success-response.interceptor';

@Module({
  imports: [BusinessModule],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: SuccessResponseInterceptor },
  ],
})
export class AppModule {}
