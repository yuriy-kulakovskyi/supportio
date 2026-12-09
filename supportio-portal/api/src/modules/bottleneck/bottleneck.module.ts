import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { BottleneckService } from '@modules/bottleneck/application/services/bottleneck.service';
import { DrizzleBottleneckRepository } from '@modules/bottleneck/infrastructure/db/repositories/drizzle-bottleneck.repository';
import { BottleneckRepository } from '@modules/bottleneck/infrastructure/repositories/bottleneck.repository';

@Module({
  providers: [
    {
      provide: BottleneckRepository,
      useFactory: () => new DrizzleBottleneckRepository(db),
    },
    BottleneckService,
  ],
  // The call module stores each call's resolved cases through the service.
  exports: [BottleneckService],
})
export class BottleneckModule {}
