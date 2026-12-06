import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { BusinessService } from '@modules/business/application/services/business.service';
import { GetMyBusinessUseCase } from '@modules/business/application/usecases/get-my-business.usecase';
import { SyncBusinessUseCase } from '@modules/business/application/usecases/sync-business.usecase';
import { UpdateBusinessNameUseCase } from '@modules/business/application/usecases/update-business-name.usecase';
import { BusinessController } from '@modules/business/controllers/business.controller';
import { DrizzleBusinessRepository } from '@modules/business/infrastructure/db/repositories/drizzle-business.repository';
import { BusinessRepository } from '@modules/business/infrastructure/repositories/business.repository';

@Module({
  // HttpModule backs the AuthGuard's call to Alt Auth.
  imports: [HttpModule],
  controllers: [BusinessController],
  providers: [
    {
      provide: BusinessRepository,
      useFactory: () => new DrizzleBusinessRepository(db),
    },
    BusinessService,
    SyncBusinessUseCase,
    GetMyBusinessUseCase,
    UpdateBusinessNameUseCase,
  ],
  // Other modules check that a business exists before acting for it.
  exports: [BusinessService],
})
export class BusinessModule {}
