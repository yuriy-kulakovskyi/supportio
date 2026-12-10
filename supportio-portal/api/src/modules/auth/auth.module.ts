import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { BusinessModule } from '@modules/business/business.module';
import { AuthService } from '@modules/auth/application/services/auth.service';
import { LoginUseCase } from '@modules/auth/application/usecases/login.usecase';
import { AuthController } from '@modules/auth/controllers/auth.controller';
import { AltAuthRepository } from '@modules/auth/infrastructure/alt_auth/alt-auth.repository';
import { AuthRepository } from '@modules/auth/infrastructure/repositories/auth.repository';

@Module({
  imports: [HttpModule, BusinessModule],
  controllers: [AuthController],
  providers: [
    { provide: AuthRepository, useClass: AltAuthRepository },
    AuthService,
    LoginUseCase,
  ],
})
export class AuthModule {}
