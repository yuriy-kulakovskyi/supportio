import { CallerProfileService } from '@modules/caller_profile/application/services/caller-profile.service';
import { RecordedCall } from '@modules/caller_profile/domain/interfaces/caller-profile.interface';
import { InMemoryCallerProfileRepository } from '@modules/caller_profile/tests/fakes/in-memory-caller-profile.repository';

const FIRST = new Date('2026-12-08T09:00:00Z');
const SECOND = new Date('2026-12-08T10:00:00Z');
const NUMBER = '+14155550123';

const call = (overrides: Partial<RecordedCall> = {}): RecordedCall => ({
  businessId: 'usr_1',
  phoneNumber: NUMBER,
  name: 'Anna',
  calledAt: FIRST,
  ...overrides,
});

describe('CallerProfileService.recordCall', () => {
  let repo: InMemoryCallerProfileRepository;
  let service: CallerProfileService;

  const live = () => repo.findLiveByNumber(NUMBER, 'usr_1');

  beforeEach(() => {
    repo = new InMemoryCallerProfileRepository();
    service = new CallerProfileService(repo);
  });

  it('creates a profile on the first call', async () => {
    await service.recordCall(call(), FIRST);

    const profile = await live();
    expect(profile?.callsCount).toBe(1);
    expect(profile?.getName()).toBe('Anna');
    expect(profile?.lastCallAt).toBe(FIRST);
    expect(profile?.createdAt).toBe(FIRST);
  });

  it('counts a repeat call on the same profile', async () => {
    await service.recordCall(call(), FIRST);
    const id = (await live())?.id;

    await service.recordCall(call({ calledAt: SECOND }), SECOND);

    const profile = await live();
    expect(repo.rows.size).toBe(1);
    expect(profile?.id).toBe(id);
    expect(profile?.callsCount).toBe(2);
    expect(profile?.lastCallAt).toBe(SECOND);
    expect(profile?.updatedAt).toBe(SECOND);
  });

  it('keeps the known name when a call brings none', async () => {
    await service.recordCall(call(), FIRST);

    await service.recordCall(call({ name: null, calledAt: SECOND }), SECOND);

    expect((await live())?.getName()).toBe('Anna');
  });

  it('does not move lastCallAt back for an older call', async () => {
    await service.recordCall(call({ calledAt: SECOND }), SECOND);

    await service.recordCall(call({ calledAt: FIRST }), SECOND);

    const profile = await live();
    expect(profile?.callsCount).toBe(2);
    expect(profile?.lastCallAt).toBe(SECOND);
  });

  it('creates nothing for a hidden number', async () => {
    await service.recordCall(call({ phoneNumber: null }), FIRST);

    expect(repo.rows.size).toBe(0);
  });

  it("starts a new profile for a deleted profile's number", async () => {
    await service.recordCall(call(), FIRST);
    const old = await live();
    old?.delete(FIRST);
    await repo.save(old!);

    await service.recordCall(call({ calledAt: SECOND }), SECOND);

    const fresh = await live();
    expect(fresh?.id).not.toBe(old?.id);
    expect(fresh?.callsCount).toBe(1);
    expect(repo.rows.size).toBe(2);
  });

  it("keeps each business's profile apart", async () => {
    await service.recordCall(call(), FIRST);

    await service.recordCall(call({ businessId: 'usr_2' }), FIRST);

    expect((await live())?.callsCount).toBe(1);
    expect((await repo.findLiveByNumber(NUMBER, 'usr_2'))?.callsCount).toBe(1);
  });
});
