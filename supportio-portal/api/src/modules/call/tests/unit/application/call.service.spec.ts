import { CallService } from '@modules/call/application/services/call.service';
import { NewCall } from '@modules/call/domain/interfaces/call.interface';
import { InMemoryCallRepository } from '@modules/call/tests/fakes/in-memory-call.repository';

const FIRST = new Date('2026-12-09T10:06:00Z');
const LATER = new Date('2026-12-09T10:20:00Z');
const CALL_ID = '4f8a2c6e-1b3d-4e5f-8a9b-0c1d2e3f4a5b';

const newCall = (overrides: Partial<NewCall> = {}): NewCall => ({
  id: CALL_ID,
  businessId: 'usr_1',
  agentId: '9e2b7f40-6a1c-4d8e-b3f5-2a7c9d0e1b64',
  vapiCallId: 'vapi-1',
  callerNumber: '+380509998877',
  callerName: 'Olena',
  calledAt: new Date('2026-12-09T10:05:14Z'),
  startedAt: new Date('2026-12-09T10:00:02Z'),
  endedAt: new Date('2026-12-09T10:05:14Z'),
  summary: 'Moved the cleaning to Friday.',
  transcript: 'AI: Hello',
  transcriptTruncated: false,
  ...overrides,
});

describe('CallService.record', () => {
  let repo: InMemoryCallRepository;
  let service: CallService;

  beforeEach(() => {
    repo = new InMemoryCallRepository();
    service = new CallService(repo);
  });

  it('stores a new call', async () => {
    await expect(service.record(newCall(), FIRST)).resolves.toBe(true);

    expect(repo.rows.get(CALL_ID)).toMatchObject({
      businessId: 'usr_1',
      callerName: 'Olena',
      createdAt: FIRST,
    });
  });

  it('leaves a redelivered call as it was', async () => {
    await service.record(newCall(), FIRST);
    const stored = repo.rows.get(CALL_ID);

    await expect(
      service.record(newCall({ summary: 'changed' }), LATER),
    ).resolves.toBe(false);

    expect(repo.rows.get(CALL_ID)).toBe(stored);
    expect(repo.rows.get(CALL_ID)?.summary).toBe(
      'Moved the cleaning to Friday.',
    );
  });

  it('fails the same Vapi call under another id', async () => {
    await service.record(newCall(), FIRST);

    await expect(
      service.record(
        newCall({ id: 'a1b2c3d4-0000-4000-8000-000000000001' }),
        FIRST,
      ),
    ).rejects.toThrow('unique');
  });
});
