import {
  Controller,
  Delete,
  Get,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';

import {
  type ListCallerProfilesDto,
  listCallerProfilesSchema,
} from '@modules/caller_profile/application/handlers/dto/list-caller-profiles.dto';
import {
  CallerProfileDto,
  CallerProfilePageDto,
  toCallerProfileDto,
  toCallerProfilePageDto,
} from '@modules/caller_profile/application/handlers/presenters/caller-profile.presenter';
import { DeleteCallerProfileUseCase } from '@modules/caller_profile/application/usecases/delete-caller-profile.usecase';
import { GetCallerProfileUseCase } from '@modules/caller_profile/application/usecases/get-caller-profile.usecase';
import { ListCallerProfilesUseCase } from '@modules/caller_profile/application/usecases/list-caller-profiles.usecase';
import { BusinessId } from '@presentation/decorators/business-id.decorator';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { BusinessThrottlerGuard } from '@presentation/guards/business-throttler.guard';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';

@Controller('caller-profiles')
// AuthGuard first: the throttler counts per business, which AuthGuard resolves.
@UseGuards(AuthGuard, BusinessThrottlerGuard)
export class CallerProfileController {
  constructor(
    private readonly listCallerProfilesUseCase: ListCallerProfilesUseCase,
    private readonly getCallerProfileUseCase: GetCallerProfileUseCase,
    private readonly deleteCallerProfileUseCase: DeleteCallerProfileUseCase,
  ) {}

  @Get()
  async listCallerProfiles(
    @Query(new ZodValidationPipe(listCallerProfilesSchema))
    query: ListCallerProfilesDto,
    @BusinessId() businessId: string,
  ): Promise<CallerProfilePageDto> {
    const page = await this.listCallerProfilesUseCase.execute({
      ...query,
      businessId,
    });
    return toCallerProfilePageDto(page);
  }

  @Get(':id')
  async getCallerProfile(
    @BusinessId() businessId: string,
    @Param('id') profileId: string,
  ): Promise<CallerProfileDto> {
    const profile = await this.getCallerProfileUseCase.execute({
      businessId,
      profileId,
    });
    return toCallerProfileDto(profile);
  }

  // The profile as it was deleted, so the client can still show what went.
  @Delete(':id')
  async deleteCallerProfile(
    @BusinessId() businessId: string,
    @Param('id') profileId: string,
  ): Promise<CallerProfileDto> {
    const profile = await this.deleteCallerProfileUseCase.execute({
      businessId,
      profileId,
    });
    return toCallerProfileDto(profile);
  }
}
