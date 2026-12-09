import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { BottleneckService } from '@modules/bottleneck/application/services/bottleneck.service';
import { DeleteBottleneckUseCase } from '@modules/bottleneck/application/usecases/delete-bottleneck.usecase';
import { ListBottlenecksUseCase } from '@modules/bottleneck/application/usecases/list-bottlenecks.usecase';
import { GetBottleneckUseCase } from '@modules/bottleneck/application/usecases/get-bottleneck.usecase';
import { BottleneckController } from '@modules/bottleneck/controllers/bottleneck.controller';
import { DrizzleBottleneckRepository } from '@modules/bottleneck/infrastructure/db/repositories/drizzle-bottleneck.repository';
import { BottleneckRepository } from '@modules/bottleneck/infrastructure/repositories/bottleneck.repository';
import { MessagingModule } from '@modules/messaging/messaging.module';

@Module({
  // HttpModule backs the AuthGuard; MessagingModule tells the engine about
  // deleted cases.
  imports: [HttpModule, MessagingModule],
  controllers: [BottleneckController],
  providers: [
    {
      provide: BottleneckRepository,
      useFactory: () => new DrizzleBottleneckRepository(db),
    },
    BottleneckService,
    ListBottlenecksUseCase,
    DeleteBottleneckUseCase,
    GetBottleneckUseCase,
  ],
  // The call module stores each call's resolved cases through the service.
  exports: [BottleneckService],
})
export class BottleneckModule {}
