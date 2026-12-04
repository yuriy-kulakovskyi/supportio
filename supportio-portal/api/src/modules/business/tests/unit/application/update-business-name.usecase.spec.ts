import { BusinessService } from '@modules/business/application/services/business.service';
import { UpdateBusinessNameUseCase } from '@modules/business/application/usecases/update-business-name.usecase';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import {
  BusinessNotFoundError,
  InvalidBusinessNameError,
} from '@modules/business/domain/errors/business.errors';
import { InMemoryBusinessRepository } from '@modules/business/tests/fakes/in-memory-business.repository';

describe('UpdateBusinessNameUseCase', () => {
  let repository: InMemoryBusinessRepository;
  let useCase: UpdateBusinessNameUseCase;

  beforeEach(async () => {
    repository = new InMemoryBusinessRepository();
    useCase = new UpdateBusinessNameUseCase(new BusinessService(repository));
    await repository.insertIfAbsent(
      BusinessEntity.create(
        'usr_1',
        'owner@acme.com',
        new Date('2026-12-04T10:00:00Z'),
      ),
    );
  });

  it('sets the name during onboarding and stores it', async () => {
    const updated = await useCase.execute('usr_1', '  Acme Support ');

    expect(updated.name).toBe('Acme Support');
    expect(updated.isOnboarded).toBe(true);
    const stored = await repository.findById('usr_1');
    expect(stored?.name).toBe('Acme Support');
  });

  it('renames an already onboarded business', async () => {
    await useCase.execute('usr_1', 'Acme Support');

    const updated = await useCase.execute('usr_1', 'Acme Help Desk');

    expect(updated.name).toBe('Acme Help Desk');
  });

  it('rejects a user who has not been synced', async () => {
    await expect(useCase.execute('usr_unknown', 'Acme')).rejects.toThrow(
      BusinessNotFoundError,
    );
  });

  it('rejects an invalid name and keeps the stored one', async () => {
    await expect(useCase.execute('usr_1', 'a')).rejects.toThrow(
      InvalidBusinessNameError,
    );
    const stored = await repository.findById('usr_1');
    expect(stored?.name).toBeNull();
  });
});
