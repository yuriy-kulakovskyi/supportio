import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { CallerProfileService } from '@modules/caller_profile/application/services/caller-profile.service';
import { DeleteCallerProfileUseCase } from '@modules/caller_profile/application/usecases/delete-caller-profile.usecase';
import { GetCallerProfileUseCase } from '@modules/caller_profile/application/usecases/get-caller-profile.usecase';
import { ListCallerProfilesUseCase } from '@modules/caller_profile/application/usecases/list-caller-profiles.usecase';
import { CallerProfileController } from '@modules/caller_profile/controllers/caller-profile.controller';
import { DrizzleCallerProfileRepository } from '@modules/caller_profile/infrastructure/db/repositories/drizzle-caller-profile.repository';
import { CallerProfileRepository } from '@modules/caller_profile/infrastructure/repositories/caller-profile.repository';

@Module({
  // HttpModule backs the AuthGuard.
  imports: [HttpModule],
  controllers: [CallerProfileController],
  providers: [
    {
      provide: CallerProfileRepository,
      useFactory: () => new DrizzleCallerProfileRepository(db),
    },
    CallerProfileService,
    ListCallerProfilesUseCase,
    GetCallerProfileUseCase,
    DeleteCallerProfileUseCase,
  ],
  // The call module records each stored call's caller through the service.
  exports: [CallerProfileService],
})
export class CallerProfileModule {}
