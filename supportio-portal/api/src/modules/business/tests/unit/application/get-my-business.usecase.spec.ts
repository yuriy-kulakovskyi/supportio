import { BusinessService } from '@modules/business/application/services/business.service';
import { GetMyBusinessUseCase } from '@modules/business/application/usecases/get-my-business.usecase';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import { BusinessNotFoundError } from '@modules/business/domain/errors/business.errors';
import { InMemoryBusinessRepository } from '@modules/business/tests/fakes/in-memory-business.repository';

describe('GetMyBusinessUseCase', () => {
  let repository: InMemoryBusinessRepository;
  let useCase: GetMyBusinessUseCase;

  beforeEach(() => {
    repository = new InMemoryBusinessRepository();
    useCase = new GetMyBusinessUseCase(new BusinessService(repository));
  });

  it('returns the business of the authenticated user', async () => {
    const stored = BusinessEntity.create(
      'usr_1',
      'owner@acme.com',
      new Date('2026-12-04T10:00:00Z'),
    );
    await repository.insertIfAbsent(stored);

    await expect(useCase.execute('usr_1')).resolves.toBe(stored);
  });

  it('rejects a user who has not been synced', async () => {
    await expect(useCase.execute('usr_unknown')).rejects.toThrow(
      BusinessNotFoundError,
    );
  });
});
