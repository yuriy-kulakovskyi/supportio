import { AgentService } from '@modules/agent/application/services/agent.service';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { InMemoryAgentRepository } from '@modules/agent/tests/fakes/in-memory-agent.repository';
import { BottleneckService } from '@modules/bottleneck/application/services/bottleneck.service';
import { InMemoryBottleneckRepository } from '@modules/bottleneck/tests/fakes/in-memory-bottleneck.repository';
import { BusinessService } from '@modules/business/application/services/business.service';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import { InMemoryBusinessRepository } from '@modules/business/tests/fakes/in-memory-business.repository';
import { CallRecordedDto } from '@modules/call/application/handlers/dto/call-recorded.dto';
import { CallService } from '@modules/call/application/services/call.service';
import { RecordCallUseCase } from '@modules/call/application/usecases/record-call.usecase';
import { CallAgentNotFoundError } from '@modules/call/domain/errors/call.errors';
import { InMemoryCallRepository } from '@modules/call/tests/fakes/in-memory-call.repository';
import { CallerProfileService } from '@modules/caller_profile/application/services/caller-profile.service';
import { InMemoryCallerProfileRepository } from '@modules/caller_profile/tests/fakes/in-memory-caller-profile.repository';

const BUSINESS = 'usr_1';
const AGENT = '9e2b7f40-6a1c-4d8e-b3f5-2a7c9d0e1b64';
const OTHER_AGENT = '9e2b7f40-6a1c-4d8e-b3f5-2a7c9d0e1b65';
const CALL = '4f8a2c6e-1b3d-4e5f-8a9b-0c1d2e3f4a5b';
const CASE = 'b6d4e1f2-3a5c-4b7d-9e8f-1a2b3c4d5e6f';
const NUMBER = '+380509998877';
const OCCURRED = new Date('2026-12-09T10:05:15Z');
const NOW = new Date('2026-12-09T10:05:20Z');

const payload = (
  overrides: Partial<CallRecordedDto> = {},
): CallRecordedDto => ({
  call_id: CALL,
  vapi_call_id: 'vapi-1',
  agent_external_id: AGENT,
  business_id: BUSINESS,
  caller: { number: NUMBER, name: 'Olena' },
  started_at: '2026-12-09T10:00:02.118+00:00',
  ended_at: '2026-12-09T10:05:14.204+00:00',
  summary: 'Moved the cleaning to Friday.',
  transcript: 'AI: Acme Dental, how can I help?',
  transcript_truncated: false,
  resolved_cases: [
    { id: CASE, problem: 'Move a booking.', resolution: 'Rebooked to Friday.' },
  ],
  ...overrides,
});

const agent = (id: string, businessId: string) =>
  AgentEntity.create(
    {
      id,
      businessId,
      phoneNumberId: `pn-${id}`,
      name: 'Ann',
      systemPrompt: 'Help.',
    },
    NOW,
  );

describe('RecordCallUseCase', () => {
  let calls: InMemoryCallRepository;
  let profiles: InMemoryCallerProfileRepository;
  let bottlenecks: InMemoryBottleneckRepository;
  let agents: InMemoryAgentRepository;
  let useCase: RecordCallUseCase;

  const profile = () => profiles.findLiveByNumber(NUMBER, BUSINESS);

  beforeEach(() => {
    calls = new InMemoryCallRepository();
    profiles = new InMemoryCallerProfileRepository();
    bottlenecks = new InMemoryBottleneckRepository();
    agents = new InMemoryAgentRepository();
    const businesses = new InMemoryBusinessRepository();
    businesses.rows.set(
      BUSINESS,
      BusinessEntity.create(BUSINESS, 'a@b.co', NOW),
    );
    businesses.rows.set('usr_2', BusinessEntity.create('usr_2', 'c@d.co', NOW));
    agents.rows.set(AGENT, agent(AGENT, BUSINESS));
    agents.rows.set(OTHER_AGENT, agent(OTHER_AGENT, 'usr_2'));

    useCase = new RecordCallUseCase(
      new CallService(calls),
      new BusinessService(businesses),
      new AgentService(agents),
      new CallerProfileService(profiles),
      new BottleneckService(bottlenecks),
    );
  });

  it('stores the call, the caller profile and the resolved cases', async () => {
    await expect(useCase.execute(payload(), OCCURRED, NOW)).resolves.toBe(
      'recorded',
    );

    const ended = new Date('2026-12-09T10:05:14.204Z');
    expect(calls.rows.get(CALL)).toMatchObject({
      businessId: BUSINESS,
      agentId: AGENT,
      callerName: 'Olena',
      calledAt: ended,
      startedAt: new Date('2026-12-09T10:00:02.118Z'),
      endedAt: ended,
      createdAt: NOW,
    });
    expect((await profile())?.callsCount).toBe(1);
    expect((await profile())?.lastCallAt).toEqual(ended);
    expect(bottlenecks.rows.get(CASE)).toMatchObject({
      agentId: AGENT,
      callId: CALL,
      learnedAt: ended,
    });
  });

  it('changes nothing when the same call comes again', async () => {
    await useCase.execute(payload(), OCCURRED, NOW);

    await expect(
      useCase.execute(payload({ summary: 'changed' }), OCCURRED, NOW),
    ).resolves.toBe('duplicate');

    expect((await profile())?.callsCount).toBe(1);
    expect(calls.rows.get(CALL)?.summary).toBe('Moved the cleaning to Friday.');
    expect(bottlenecks.rows.size).toBe(1);
  });

  it("refuses another business's agent and stores nothing", async () => {
    await expect(
      useCase.execute(
        payload({ agent_external_id: OTHER_AGENT }),
        OCCURRED,
        NOW,
      ),
    ).rejects.toThrow(CallAgentNotFoundError);

    expect(calls.rows.size).toBe(0);
    expect(await profile()).toBeNull();
    expect(bottlenecks.rows.size).toBe(0);
  });

  it('keeps the cases of an agent deleted before the call was recorded', async () => {
    agents.rows.get(AGENT)?.delete(NOW);

    await expect(useCase.execute(payload(), OCCURRED, NOW)).resolves.toBe(
      'recorded',
    );

    expect(bottlenecks.rows.get(CASE)?.agentId).toBe(AGENT);
  });

  it('drops a call for a business the portal does not know', async () => {
    await expect(
      useCase.execute(payload({ business_id: 'usr_unknown' }), OCCURRED, NOW),
    ).resolves.toBe('unknown_business');

    expect(calls.rows.size).toBe(0);
    expect(bottlenecks.rows.size).toBe(0);
  });

  it('dates the call by its start, or by the event, when times are missing', async () => {
    await useCase.execute(payload({ ended_at: null }), OCCURRED, NOW);
    expect(calls.rows.get(CALL)?.calledAt).toEqual(
      new Date('2026-12-09T10:00:02.118Z'),
    );

    const second = 'a1b2c3d4-0000-4000-8000-000000000002';
    await useCase.execute(
      payload({
        call_id: second,
        vapi_call_id: 'vapi-2',
        started_at: null,
        ended_at: null,
        resolved_cases: [],
      }),
      OCCURRED,
      NOW,
    );
    expect(calls.rows.get(second)?.calledAt).toEqual(OCCURRED);
    expect(calls.rows.get(second)?.durationSeconds).toBeNull();
  });
});
