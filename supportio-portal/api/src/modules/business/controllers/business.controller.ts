import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import { GetMyBusinessUseCase } from '@modules/business/application/usecases/get-my-business.usecase';
import { SyncBusinessUseCase } from '@modules/business/application/usecases/sync-business.usecase';
import { UpdateBusinessNameUseCase } from '@modules/business/application/usecases/update-business-name.usecase';
import {
  BusinessDto,
  toBusinessDto,
} from '@modules/business/application/handlers/presenters/business.presenter';
import {
  type UpdateBusinessNameDto,
  updateBusinessNameSchema,
} from '@modules/business/application/handlers/dto/update-business-name.dto';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { BusinessThrottlerGuard } from '@presentation/guards/business-throttler.guard';
import { IUserResponse } from '@shared/interfaces/user/user.interface';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';

type AuthenticatedRequest = Request & { user: IUserResponse['user'] };

@Controller('business')
// AuthGuard first: the throttler counts per business, which AuthGuard resolves.
@UseGuards(AuthGuard, BusinessThrottlerGuard)
export class BusinessController {
  constructor(
    private readonly syncBusiness: SyncBusinessUseCase,
    private readonly getMyBusiness: GetMyBusinessUseCase,
    private readonly updateBusinessName: UpdateBusinessNameUseCase,
  ) {}

  // Called by the frontend right after it exchanges the login_code.
  // Always 200: syncing is idempotent, a repeat call creates nothing.
  @Post('sync')
  @HttpCode(HttpStatus.OK)
  async sync(@Req() request: AuthenticatedRequest): Promise<BusinessDto> {
    const business = await this.syncBusiness.execute({
      authUserId: request.user.user_id,
      email: request.user.email,
    });
    return toBusinessDto(business);
  }

  @Get('me')
  async me(@Req() request: AuthenticatedRequest): Promise<BusinessDto> {
    const business = await this.getMyBusiness.execute(request.user.user_id);
    return toBusinessDto(business);
  }

  @Patch('me/name')
  async updateName(
    @Req() request: AuthenticatedRequest,
    @Body(new ZodValidationPipe(updateBusinessNameSchema))
    body: UpdateBusinessNameDto,
  ): Promise<BusinessDto> {
    const updated = await this.updateBusinessName.execute(
      request.user.user_id,
      body.name,
    );
    return toBusinessDto(updated);
  }
}
