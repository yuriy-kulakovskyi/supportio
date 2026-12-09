import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { AgentModule } from '@modules/agent/agent.module';
import { BottleneckModule } from '@modules/bottleneck/bottleneck.module';
import { BusinessModule } from '@modules/business/business.module';
import { CallService } from '@modules/call/application/services/call.service';
import { GetCallUseCase } from '@modules/call/application/usecases/get-call.usecase';
import { ListCallsUseCase } from '@modules/call/application/usecases/list-calls.usecase';
import { RecordCallUseCase } from '@modules/call/application/usecases/record-call.usecase';
import { CallController } from '@modules/call/controllers/call.controller';
import { CallRecordedHandler } from '@modules/call/controllers/call-recorded.handler';
import { DrizzleCallRepository } from '@modules/call/infrastructure/db/repositories/drizzle-call.repository';
import { CallRepository } from '@modules/call/infrastructure/repositories/call.repository';
import { CallerProfileModule } from '@modules/caller_profile/caller-profile.module';
import { MessagingModule } from '@modules/messaging/messaging.module';

@Module({
  // A recorded call checks its business and agent, and updates the caller's
  // profile and the agents' resolved cases; it arrives through messaging.
  // HttpModule backs the AuthGuard.
  imports: [
    HttpModule,
    MessagingModule,
    BusinessModule,
    AgentModule,
    CallerProfileModule,
    BottleneckModule,
  ],
  controllers: [CallController],
  providers: [
    {
      provide: CallRepository,
      useFactory: () => new DrizzleCallRepository(db),
    },
    CallService,
    RecordCallUseCase,
    ListCallsUseCase,
    GetCallUseCase,
    CallRecordedHandler,
  ],
  exports: [CallService],
})
export class CallModule {}
