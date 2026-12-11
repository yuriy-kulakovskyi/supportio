import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';

import { AgentModule } from '@modules/agent/agent.module';
import { ApiKeyModule } from '@modules/api_key/api-key.module';
import { AuthModule } from '@modules/auth/auth.module';
import { BottleneckModule } from '@modules/bottleneck/bottleneck.module';
import { BusinessModule } from '@modules/business/business.module';
import { CallModule } from '@modules/call/call.module';
import { CallerProfileModule } from '@modules/caller_profile/caller-profile.module';
import { HealthModule } from '@modules/health/health.module';
import { KnowledgeModule } from '@modules/knowledge/knowledge.module';
import { MessagingModule } from '@modules/messaging/messaging.module';
import { PhoneNumberModule } from '@modules/phone_number/phone-number.module';
import { PublishableKeyModule } from '@modules/publishable_key/publishable-key.module';
import { SharedComponentModule } from '@modules/shared_component/shared-component.module';
import { createThrottlerStorage } from '@infrastructure/throttler/throttler-storage';
import { TransactionsModule } from '@infrastructure/transactions/transactions.module';
import {
  BUSINESS_LIMIT,
  BUSINESS_THROTTLER,
  IP_LIMIT,
  IP_THROTTLER,
  RATE_LIMIT_WINDOW_MS,
} from '@presentation/constants/rate-limit.constants';
import { IpThrottlerGuard } from '@presentation/guards/ip-throttler.guard';
import { AllExceptionsFilter } from '@shared/filters/all-exceptions.filter';
import { SuccessResponseInterceptor } from '@shared/interceptors/success-response.interceptor';

@Module({
  imports: [
    // Async, so the Redis connection opens when the app starts, not on import.
    ThrottlerModule.forRootAsync({
      useFactory: () => ({
        throttlers: [
          { name: IP_THROTTLER, ttl: RATE_LIMIT_WINDOW_MS, limit: IP_LIMIT },
          {
            name: BUSINESS_THROTTLER,
            ttl: RATE_LIMIT_WINDOW_MS,
            limit: BUSINESS_LIMIT,
          },
        ],
        storage: createThrottlerStorage(),
      }),
    }),
    TransactionsModule,
    BusinessModule,
    PhoneNumberModule,
    AgentModule,
    ApiKeyModule,
    PublishableKeyModule,
    AuthModule,
    SharedComponentModule,
    KnowledgeModule,
    MessagingModule,
    CallerProfileModule,
    BottleneckModule,
    CallModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: IpThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: SuccessResponseInterceptor },
  ],
})
export class AppModule {}
