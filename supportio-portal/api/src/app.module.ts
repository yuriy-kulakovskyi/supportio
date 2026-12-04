import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { BusinessModule } from '@modules/business/business.module';
import { AllExceptionsFilter } from '@shared/filters/all-exceptions.filter';

@Module({
  imports: [BusinessModule],
  providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
})
export class AppModule {}
