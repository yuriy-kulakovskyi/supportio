import { Injectable } from '@nestjs/common';

import { AuthService } from '@modules/auth/application/services/auth.service';
import { InvalidLoginCodeError } from '@modules/auth/domain/errors/auth.errors';
import { AuthIdentity } from '@modules/auth/infrastructure/repositories/auth.repository';
import { BusinessService } from '@modules/business/application/services/business.service';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';

// Exchanges the hosted page's login_code for a session and takes the
// business's snapshot on first login. Later logins leave it untouched, so
// local edits are never overwritten.
@Injectable()
export class LoginUseCase {
  constructor(
    private readonly auth: AuthService,
    private readonly businesses: BusinessService,
  ) {}

  async execute(loginCode: string): Promise<AuthIdentity> {
    const identity = await this.auth.exchangeLoginCode(loginCode);
    if (!identity) throw new InvalidLoginCodeError();

    const { user_id: id, email } = identity.user;
    if (!(await this.businesses.findById(id))) {
      await this.businesses.createIfAbsent(
        BusinessEntity.create(id, email, new Date()),
      );
    }

    return identity;
  }
}
