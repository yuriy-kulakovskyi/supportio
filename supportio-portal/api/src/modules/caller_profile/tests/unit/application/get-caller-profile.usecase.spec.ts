import { CallerProfileService } from '@modules/caller_profile/application/services/caller-profile.service';
import { GetCallerProfileUseCase } from '@modules/caller_profile/application/usecases/get-caller-profile.usecase';
import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { CallerProfileNotFoundError } from '@modules/caller_profile/domain/errors/caller-profile.errors';
import { InMemoryCallerProfileRepository } from '@modules/caller_profile/tests/fakes/in-memory-caller-profile.repository';

const NOW = new Date('2026-12-08T10:00:00Z');
const ID = '0d87aef5-d133-41e3-9549-ddd859e92cc9';

describe('GetCallerProfileUseCase', () => {
  let repo: InMemoryCallerProfileRepository;
  let useCase: GetCallerProfileUseCase;
  let profile: CallerProfileEntity;

  const get = (profileId = ID, businessId = 'usr_1') =>
    useCase.execute({ businessId, profileId });

  beforeEach(async () => {
    repo = new InMemoryCallerProfileRepository();
    useCase = new GetCallerProfileUseCase(new CallerProfileService(repo));
    profile = CallerProfileEntity.create(
      {
        id: ID,
        businessId: 'usr_1',
        phoneNumber: '+14155550123',
        name: 'Anna',
        calledAt: NOW,
      },
      NOW,
    );
    await repo.save(profile);
  });

  it("returns the business's profile", async () => {
    expect(await get()).toBe(profile);
  });

  it("answers 404 for another business's profile", async () => {
    await expect(get(ID, 'usr_2')).rejects.toThrow(CallerProfileNotFoundError);
  });

  it('answers 404 for a deleted profile', async () => {
    profile.delete(NOW);
    await repo.save(profile);

    await expect(get()).rejects.toThrow(CallerProfileNotFoundError);
  });

  it('answers 404 for an unknown id', async () => {
    await expect(get('nope')).rejects.toThrow(CallerProfileNotFoundError);
  });
});
