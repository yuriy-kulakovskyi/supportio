import { BottleneckService } from '@modules/bottleneck/application/services/bottleneck.service';
import { ResolvedCases } from '@modules/bottleneck/domain/interfaces/bottleneck.interface';
import { InMemoryBottleneckRepository } from '@modules/bottleneck/tests/fakes/in-memory-bottleneck.repository';

const LEARNED = new Date('2026-12-09T09:00:00Z');
const FIRST = new Date('2026-12-09T09:01:00Z');
const LATER = new Date('2026-12-09T10:00:00Z');

const CASE_A = '0b6f1c2e-0000-4000-8000-00000000000a';
const CASE_B = '0b6f1c2e-0000-4000-8000-00000000000b';

const call = (overrides: Partial<ResolvedCases> = {}): ResolvedCases => ({
  businessId: 'usr_1',
  agentId: 'agent-1',
  callId: 'call-1',
  learnedAt: LEARNED,
  cases: [
    { id: CASE_A, problem: 'Card declined', resolution: 'Retry with 3DS' },
    { id: CASE_B, problem: 'Lost receipt', resolution: 'Resend by email' },
  ],
  ...overrides,
});

describe('BottleneckService.recordFromCall', () => {
  let repo: InMemoryBottleneckRepository;
  let service: BottleneckService;

  beforeEach(() => {
    repo = new InMemoryBottleneckRepository();
    service = new BottleneckService(repo);
  });

  it('stores every case of the call', async () => {
    await service.recordFromCall(call(), FIRST);

    expect(repo.rows.size).toBe(2);
    const stored = repo.rows.get(CASE_A);
    expect(stored).toMatchObject({
      businessId: 'usr_1',
      agentId: 'agent-1',
      callId: 'call-1',
      problem: 'Card declined',
      resolution: 'Retry with 3DS',
      learnedAt: LEARNED,
      createdAt: FIRST,
      deletedAt: null,
    });
  });

  it('changes nothing when the call is redelivered', async () => {
    await service.recordFromCall(call(), FIRST);
    const before = repo.rows.get(CASE_A);

    await service.recordFromCall(call(), LATER);

    expect(repo.rows.size).toBe(2);
    expect(repo.rows.get(CASE_A)).toBe(before);
    expect(repo.rows.get(CASE_A)?.createdAt).toBe(FIRST);
  });

  it('keeps a deleted case deleted when the call is redelivered', async () => {
    await service.recordFromCall(call(), FIRST);
    repo.rows.get(CASE_A)?.delete(FIRST);

    await service.recordFromCall(call(), LATER);

    expect(repo.rows.get(CASE_A)?.isDeleted).toBe(true);
    expect(repo.rows.get(CASE_A)?.deletedAt).toBe(FIRST);
  });

  it('stores nothing for a call without cases', async () => {
    await service.recordFromCall(call({ cases: [] }), FIRST);

    expect(repo.rows.size).toBe(0);
  });
});
