import { CallerProfileService } from '@modules/caller_profile/application/services/caller-profile.service';
import { DeleteCallerProfileUseCase } from '@modules/caller_profile/application/usecases/delete-caller-profile.usecase';
import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { CallerProfileNotFoundError } from '@modules/caller_profile/domain/errors/caller-profile.errors';
import { InMemoryCallerProfileRepository } from '@modules/caller_profile/tests/fakes/in-memory-caller-profile.repository';

const CREATED_AT = new Date('2026-12-08T10:00:00Z');
const NOW = new Date('2026-12-09T10:00:00Z');
const ID = '0d87aef5-d133-41e3-9549-ddd859e92cc9';

describe('DeleteCallerProfileUseCase', () => {
  let repo: InMemoryCallerProfileRepository;
  let useCase: DeleteCallerProfileUseCase;

  const remove = (businessId = 'usr_1') =>
    useCase.execute({ businessId, profileId: ID });

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    repo = new InMemoryCallerProfileRepository();
    useCase = new DeleteCallerProfileUseCase(new CallerProfileService(repo));
    await repo.save(
      CallerProfileEntity.create(
        {
          id: ID,
          businessId: 'usr_1',
          phoneNumber: '+14155550123',
          name: 'Anna',
          calledAt: CREATED_AT,
        },
        CREATED_AT,
      ),
    );
  });

  afterEach(() => jest.useRealTimers());

  it('soft deletes the profile and returns it as it went', async () => {
    const deleted = await remove();

    expect(deleted.deletedAt).toEqual(NOW);
    expect(deleted.updatedAt).toEqual(NOW);
    expect(repo.rows.get(ID)?.isDeleted).toBe(true);
    expect(await repo.findById(ID, 'usr_1')).toBeNull();
  });

  it('answers 404 the second time', async () => {
    await remove();

    await expect(remove()).rejects.toThrow(CallerProfileNotFoundError);
  });

  it("answers 404 for another business's profile and leaves it", async () => {
    await expect(remove('usr_2')).rejects.toThrow(CallerProfileNotFoundError);
    expect(repo.rows.get(ID)?.isDeleted).toBe(false);
  });
});
