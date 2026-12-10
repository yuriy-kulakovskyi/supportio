import { Injectable } from '@nestjs/common';

import { AuthIdentity } from '@modules/auth/infrastructure/repositories/auth.repository';
import { AuthRepository } from '@modules/auth/infrastructure/repositories/auth.repository';

@Injectable()
export class AuthService {
  constructor(private readonly auth: AuthRepository) {}

  exchangeLoginCode(loginCode: string): Promise<AuthIdentity | null> {
    return this.auth.exchangeLoginCode(loginCode);
  }
}
