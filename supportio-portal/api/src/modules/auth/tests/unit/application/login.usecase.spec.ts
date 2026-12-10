import { AuthService } from '@modules/auth/application/services/auth.service';
import { LoginUseCase } from '@modules/auth/application/usecases/login.usecase';
import { InvalidLoginCodeError } from '@modules/auth/domain/errors/auth.errors';
import {
  AuthIdentity,
  AuthRepository,
} from '@modules/auth/infrastructure/repositories/auth.repository';
import { BusinessService } from '@modules/business/application/services/business.service';
import { InMemoryBusinessRepository } from '@modules/business/tests/fakes/in-memory-business.repository';
import { IUserResponse } from '@shared/interfaces/user/user.interface';

const NOW = new Date('2026-12-10T10:00:00.000Z');

const user: IUserResponse['user'] = {
  user_id: 'usr_1',
  email: 'owner@acme.com',
  first_name: 'Owner',
  last_name: 'Acme',
  role: 'user',
  picture: '',
  external_id: '',
};

class FakeAuthRepository extends AuthRepository {
  identity: AuthIdentity | null = { user, token: 'session-token' };

  exchangeLoginCode(): Promise<AuthIdentity | null> {
    return Promise.resolve(this.identity);
  }
}

describe('LoginUseCase', () => {
  let businesses: InMemoryBusinessRepository;
  let auth: FakeAuthRepository;
  let useCase: LoginUseCase;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    businesses = new InMemoryBusinessRepository();
    auth = new FakeAuthRepository();
    useCase = new LoginUseCase(
      new AuthService(auth),
      new BusinessService(businesses),
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('returns the session and creates the business on first login', async () => {
    await expect(useCase.execute('code')).resolves.toEqual({
      user,
      token: 'session-token',
    });

    const business = await businesses.findById('usr_1');
    expect(business?.email).toBe('owner@acme.com');
    expect(business?.balance.value).toBe(0);
    expect(business?.createdAt).toEqual(NOW);
  });

  it('leaves an existing business untouched on later logins', async () => {
    await useCase.execute('code');
    const business = await businesses.findById('usr_1');
    business?.rename('Acme Support');
    jest.setSystemTime(new Date('2026-12-11T10:00:00.000Z'));

    await useCase.execute('code');

    const again = await businesses.findById('usr_1');
    expect(again?.name).toBe('Acme Support');
    expect(again?.createdAt).toEqual(NOW);
  });

  it('refuses an invalid code and creates nothing', async () => {
    auth.identity = null;

    await expect(useCase.execute('code')).rejects.toThrow(
      InvalidLoginCodeError,
    );
    expect(businesses.rows.size).toBe(0);
  });
});
