import { randomBytes } from 'node:crypto';

import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { loginSchema } from '@modules/auth/application/handlers/dto/login.dto';
import type { LoginDto } from '@modules/auth/application/handlers/dto/login.dto';
import { LoginUseCase } from '@modules/auth/application/usecases/login.usecase';
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  SESSION_COOKIE_OPTIONS,
  SESSION_MAX_AGE_MS,
} from '@presentation/constants/session.constants';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { CsrfGuard } from '@presentation/guards/csrf.guard';
import { IUserResponse } from '@shared/interfaces/user/user.interface';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';

type SessionRequest = Request & { user: IUserResponse['user'] };

@Controller('auth')
export class AuthController {
  constructor(private readonly loginUseCase: LoginUseCase) {}

  // The token goes only into the HttpOnly cookie, never into the body.
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: IUserResponse['user'] }> {
    const identity = await this.loginUseCase.execute(body.loginCode);

    response.cookie(SESSION_COOKIE, identity.token, {
      ...SESSION_COOKIE_OPTIONS,
      httpOnly: true,
      maxAge: SESSION_MAX_AGE_MS,
    });
    response.cookie(CSRF_COOKIE, randomBytes(32).toString('base64url'), {
      ...SESSION_COOKIE_OPTIONS,
      httpOnly: false,
      maxAge: SESSION_MAX_AGE_MS,
    });

    return { user: identity.user };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@Req() request: SessionRequest): { user: IUserResponse['user'] } {
    return { user: request.user };
  }

  // No session check: an expired session must still be able to clear its
  // cookies. CSRF-checked, so another site can't log the user out.
  @Post('logout')
  @HttpCode(200)
  @UseGuards(CsrfGuard)
  logout(@Res({ passthrough: true }) response: Response): { loggedOut: true } {
    response.clearCookie(SESSION_COOKIE, SESSION_COOKIE_OPTIONS);
    response.clearCookie(CSRF_COOKIE, SESSION_COOKIE_OPTIONS);
    return { loggedOut: true };
  }
}
