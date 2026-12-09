import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { CallService } from '@modules/call/application/services/call.service';
import { DrizzleCallRepository } from '@modules/call/infrastructure/db/repositories/drizzle-call.repository';
import { CallRepository } from '@modules/call/infrastructure/repositories/call.repository';

@Module({
  providers: [
    {
      provide: CallRepository,
      useFactory: () => new DrizzleCallRepository(db),
    },
    CallService,
  ],
  exports: [CallService],
})
export class CallModule {}
