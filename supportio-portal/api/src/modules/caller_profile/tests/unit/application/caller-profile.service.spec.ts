import { PAGE_SIZE_MAX } from '@modules/caller_profile/domain/constants/caller-profile.constants';
import { InvalidCursorError } from '@modules/caller_profile/domain/errors/caller-profile.errors';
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

describe('CallerProfileService.findPage', () => {
  let repo: InMemoryCallerProfileRepository;
  let service: CallerProfileService;

  // Profile n called at minute n, so a higher n is newer.
  const store = async (
    n: number,
    name: string | null,
    businessId = 'usr_1',
  ) => {
    const at = new Date(Date.UTC(2026, 11, 8, 9, n));
    await service.recordCall(
      {
        businessId,
        phoneNumber: `+1415555${String(n).padStart(4, '0')}`,
        name,
        calledAt: at,
      },
      at,
    );
  };
  const names = (page: { profiles: { getName(): string | null }[] }) =>
    page.profiles.map((p) => p.getName());

  beforeEach(async () => {
    repo = new InMemoryCallerProfileRepository();
    service = new CallerProfileService(repo);
    await store(1, 'Anna');
    await store(2, 'Bohdan');
    await store(3, 'Anastasia');
    await store(4, null, 'usr_2');
  });

  it("lists the business's live profiles, newest call first", async () => {
    const page = await service.findPage({ businessId: 'usr_1' });

    expect(names(page)).toEqual(['Anastasia', 'Bohdan', 'Anna']);
    expect(page.nextCursor).toBeNull();
  });

  it('pages through the list with the cursor', async () => {
    const first = await service.findPage({ businessId: 'usr_1', limit: 2 });
    const second = await service.findPage({
      businessId: 'usr_1',
      limit: 2,
      cursor: first.nextCursor!,
    });

    expect(names(first)).toEqual(['Anastasia', 'Bohdan']);
    expect(names(second)).toEqual(['Anna']);
    expect(second.nextCursor).toBeNull();
  });

  it('does not skip or repeat a profile when a new call arrives between pages', async () => {
    const first = await service.findPage({ businessId: 'usr_1', limit: 2 });
    await store(9, 'Newcomer');

    const second = await service.findPage({
      businessId: 'usr_1',
      limit: 2,
      cursor: first.nextCursor!,
    });

    expect(names(second)).toEqual(['Anna']);
  });

  it('searches the name, ignoring case', async () => {
    const page = await service.findPage({
      businessId: 'usr_1',
      search: ' an ',
    });

    expect(names(page)).toEqual(['Anastasia', 'Bohdan', 'Anna']);
  });

  it('searches the end of the number, in any common format', async () => {
    const plain = await service.findPage({
      businessId: 'usr_1',
      search: '0002',
    });
    const formatted = await service.findPage({
      businessId: 'usr_1',
      search: '555-0002',
    });

    expect(names(plain)).toEqual(['Bohdan']);
    expect(names(formatted)).toEqual(['Bohdan']);
  });

  it('treats a blank search as none', async () => {
    const page = await service.findPage({ businessId: 'usr_1', search: '  ' });

    expect(page.profiles).toHaveLength(3);
  });

  it('hides deleted profiles', async () => {
    const [newest] = (await service.findPage({ businessId: 'usr_1' })).profiles;
    newest.delete(new Date());
    await repo.save(newest);

    const page = await service.findPage({ businessId: 'usr_1' });

    expect(names(page)).toEqual(['Bohdan', 'Anna']);
  });

  it('caps the page size', async () => {
    for (let n = 10; n < 10 + PAGE_SIZE_MAX + 5; n++) await store(n, null);

    const page = await service.findPage({ businessId: 'usr_1', limit: 1000 });

    expect(page.profiles).toHaveLength(PAGE_SIZE_MAX);
    expect(page.nextCursor).not.toBeNull();
  });

  it('refuses a cursor it did not make', async () => {
    await expect(
      service.findPage({ businessId: 'usr_1', cursor: 'nope' }),
    ).rejects.toThrow(InvalidCursorError);
  });
});
