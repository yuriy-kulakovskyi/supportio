import { IUserResponse } from '@shared/interfaces/user/user.interface';

export interface AuthIdentity {
  user: IUserResponse['user'];
  token: string;
}

export abstract class AuthRepository {
  abstract exchangeLoginCode(loginCode: string): Promise<AuthIdentity | null>;
}
