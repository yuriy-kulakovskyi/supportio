import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import { GetMyBusinessUseCase } from '@modules/business/application/usecases/get-my-business.usecase';
import { SyncBusinessUseCase } from '@modules/business/application/usecases/sync-business.usecase';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { IUserResponse } from '@shared/interfaces/user/user.interface';

type AuthenticatedRequest = Request & { user: IUserResponse['user'] };

@Controller('business')
@UseGuards(AuthGuard)
export class BusinessController {
  constructor(
    private readonly syncBusiness: SyncBusinessUseCase,
    private readonly getMyBusiness: GetMyBusinessUseCase,
  ) {}

  // Called by the frontend right after it exchanges the login_code.
  // Always 200: syncing is idempotent, a repeat call creates nothing.
  @Post('sync')
  @HttpCode(HttpStatus.OK)
  async sync(@Req() request: AuthenticatedRequest) {
    const business = await this.syncBusiness.execute({
      authUserId: request.user.user_id,
      email: request.user.email,
    });
    return toResponse(business);
  }

  @Get('me')
  async me(@Req() request: AuthenticatedRequest) {
    const business = await this.getMyBusiness.execute(request.user.user_id);
    if (!business) {
      throw new NotFoundException('Business not found; sync it first.');
    }
    return toResponse(business);
  }
}

function toResponse(business: BusinessEntity) {
  return {
    success: true,
    business: {
      id: business.id,
      name: business.name,
      email: business.email,
      isOnboarded: business.isOnboarded,
      createdAt: business.createdAt.toISOString(),
    },
  };
}
