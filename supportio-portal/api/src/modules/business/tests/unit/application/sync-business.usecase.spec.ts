import { BusinessService } from '@modules/business/application/services/business.service';
import { SyncBusinessUseCase } from '@modules/business/application/usecases/sync-business.usecase';
import { InvalidEmailError } from '@modules/business/domain/errors/business.errors';
import { InMemoryBusinessRepository } from '@modules/business/tests/fakes/in-memory-business.repository';

const FIRST_LOGIN = new Date('2026-12-04T10:00:00Z');
const LATER_LOGIN = new Date('2026-12-10T10:00:00Z');

describe('SyncBusinessUseCase', () => {
  let repository: InMemoryBusinessRepository;
  let useCase: SyncBusinessUseCase;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(FIRST_LOGIN);
    repository = new InMemoryBusinessRepository();
    useCase = new SyncBusinessUseCase(new BusinessService(repository));
  });

  afterEach(() => jest.useRealTimers());

  it('takes the snapshot on first login', async () => {
    const business = await useCase.execute({
      authUserId: 'usr_1',
      email: 'Owner@Acme.com',
    });

    expect(business.id).toBe('usr_1');
    expect(business.email).toBe('owner@acme.com');
    expect(business.name).toBeNull();
    expect(business.createdAt).toEqual(FIRST_LOGIN);
    expect(repository.rows.size).toBe(1);
  });

  it('keeps the stored business and its local edits on later logins', async () => {
    const first = await useCase.execute({
      authUserId: 'usr_1',
      email: 'owner@acme.com',
    });
    first.rename('Acme Support');
    await repository.update(first);

    jest.setSystemTime(LATER_LOGIN);
    const again = await useCase.execute({
      authUserId: 'usr_1',
      email: 'changed@acme.com',
    });

    expect(again.name).toBe('Acme Support');
    expect(again.email).toBe('owner@acme.com');
    expect(again.createdAt).toEqual(FIRST_LOGIN);
    expect(repository.rows.size).toBe(1);
  });

  it('rejects an Alt Auth user with an invalid email', async () => {
    await expect(
      useCase.execute({ authUserId: 'usr_1', email: 'nope' }),
    ).rejects.toThrow(InvalidEmailError);
    expect(repository.rows.size).toBe(0);
  });
});
