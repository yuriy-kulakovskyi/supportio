import { CallService } from '@modules/call/application/services/call.service';
import { ListCallsUseCase } from '@modules/call/application/usecases/list-calls.usecase';
import { PAGE_SIZE_MAX } from '@modules/call/domain/constants/call.constants';
import { CallEntity } from '@modules/call/domain/entities/call.entity';
import { InvalidCallCursorError } from '@modules/call/domain/errors/call.errors';
import { InMemoryCallRepository } from '@modules/call/tests/fakes/in-memory-call.repository';
import { CallerProfileService } from '@modules/caller_profile/application/services/caller-profile.service';
import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { CallerProfileNotFoundError } from '@modules/caller_profile/domain/errors/caller-profile.errors';
import { InMemoryCallerProfileRepository } from '@modules/caller_profile/tests/fakes/in-memory-caller-profile.repository';

const BUSINESS = 'usr_1';
const AGENT_A = 'aaaaaaaa-0000-4000-8000-000000000001';
const AGENT_B = 'bbbbbbbb-0000-4000-8000-000000000002';
const OLENA = '+380509998877';
const PETRO = '+380509998800';
const PROFILE = '0d87aef5-d133-41e3-9549-ddd859e92cc9';
const at = (hour: number) => new Date(Date.UTC(2026, 11, 9, hour));

let seq = 0;
const call = (
  calledAt: Date,
  overrides: Partial<{
    businessId: string;
    agentId: string;
    callerNumber: string;
    id: string;
  }> = {},
) => {
  seq += 1;
  return CallEntity.create(
    {
      id:
        overrides.id ??
        `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
      businessId: overrides.businessId ?? BUSINESS,
      agentId: overrides.agentId ?? AGENT_A,
      vapiCallId: `vapi-${seq}`,
      callerNumber: overrides.callerNumber ?? OLENA,
      callerName: null,
      calledAt,
      startedAt: null,
      endedAt: calledAt,
      summary: null,
      transcript: 'secret transcript',
      transcriptTruncated: false,
    },
    calledAt,
  );
};

describe('ListCallsUseCase', () => {
  let calls: InMemoryCallRepository;
  let profiles: InMemoryCallerProfileRepository;
  let useCase: ListCallsUseCase;

  const add = (...entities: CallEntity[]) =>
    entities.forEach((c) => calls.rows.set(c.id, c));
  const list = (
    query: Partial<Parameters<ListCallsUseCase['execute']>[0]> = {},
  ) => useCase.execute({ businessId: BUSINESS, ...query });
  const ids = (page: { calls: CallEntity[] }) => page.calls.map((c) => c.id);

  beforeEach(() => {
    calls = new InMemoryCallRepository();
    profiles = new InMemoryCallerProfileRepository();
    useCase = new ListCallsUseCase(
      new CallService(calls),
      new CallerProfileService(profiles),
    );
  });

  it("lists the business's calls newest first, without other businesses'", async () => {
    const old = call(at(8));
    const recent = call(at(10));
    add(old, recent, call(at(9), { businessId: 'usr_2' }));

    const page = await list();

    expect(ids(page)).toEqual([recent.id, old.id]);
    expect(page.nextCursor).toBeNull();
  });

  it('pages through calls made at the same moment without repeats or gaps', async () => {
    const same = Array.from({ length: 5 }, () => call(at(10)));
    add(...same, call(at(9)));

    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ limit: 2, cursor });
      seen.push(...ids(page));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);

    expect(seen).toHaveLength(6);
    expect(new Set(seen).size).toBe(6);
  });

  it('filters by agent and by a from–to window', async () => {
    const early = call(at(8), { agentId: AGENT_B });
    const inWindow = call(at(9), { agentId: AGENT_B });
    const atEnd = call(at(10), { agentId: AGENT_B });
    add(early, inWindow, atEnd, call(at(9)));

    const page = await list({
      agentId: AGENT_B,
      from: at(9).toISOString(),
      to: at(10).toISOString(),
    });

    expect(ids(page)).toEqual([inWindow.id]);
  });

  it("lists a caller profile's calls by its number", async () => {
    profiles.rows.set(
      PROFILE,
      CallerProfileEntity.create(
        {
          id: PROFILE,
          businessId: BUSINESS,
          phoneNumber: OLENA,
          name: 'Olena',
          calledAt: at(10),
        },
        at(10),
      ),
    );
    const olenas = call(at(10));
    add(olenas, call(at(9), { callerNumber: PETRO }));

    const page = await list({ callerProfileId: PROFILE });

    expect(ids(page)).toEqual([olenas.id]);
  });

  it("refuses another business's caller profile", async () => {
    profiles.rows.set(
      PROFILE,
      CallerProfileEntity.create(
        {
          id: PROFILE,
          businessId: 'usr_2',
          phoneNumber: OLENA,
          name: null,
          calledAt: at(10),
        },
        at(10),
      ),
    );

    await expect(list({ callerProfileId: PROFILE })).rejects.toThrow(
      CallerProfileNotFoundError,
    );
  });

  it('caps the page size', async () => {
    add(
      ...Array.from({ length: PAGE_SIZE_MAX + 5 }, (_, i) => call(at(i % 24))),
    );

    const page = await list({ limit: 1000 });

    expect(page.calls).toHaveLength(PAGE_SIZE_MAX);
    expect(page.nextCursor).not.toBeNull();
  });

  it('refuses a cursor it did not issue', async () => {
    await expect(list({ cursor: 'not-a-cursor' })).rejects.toThrow(
      InvalidCallCursorError,
    );
  });
});
