import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { RotateAgentSecretUseCase } from '@modules/agent/application/usecases/rotate-agent-secret.usecase';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
  AgentNotFoundError,
  AgentNotSyncedError,
} from '@modules/agent/domain/errors/agent.errors';
import { FakeAssistantRepository } from '@modules/agent/tests/fakes/fake-assistant.repository';
import { InMemoryAgentRepository } from '@modules/agent/tests/fakes/in-memory-agent.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

const CREATED_AT = new Date('2026-12-07T10:00:00Z');
const NOW = new Date('2026-12-08T10:00:00Z');

describe('RotateAgentSecretUseCase', () => {
  let agents: InMemoryAgentRepository;
  let assistants: FakeAssistantRepository;
  let useCase: RotateAgentSecretUseCase;
  let agent: AgentEntity;

  const rotate = (agentId = 'agent_1', businessId = 'usr_1') =>
    useCase.execute({ businessId, agentId });

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    agents = new InMemoryAgentRepository();
    assistants = new FakeAssistantRepository();
    useCase = new RotateAgentSecretUseCase(
      new AgentService(agents),
      new AssistantService(assistants),
    );
    agent = AgentEntity.create(
      {
        id: 'agent_1',
        businessId: 'usr_1',
        phoneNumberId: 'pn_1',
        name: 'Front desk',
        systemPrompt: 'You answer calls for Acme.',
      },
      CREATED_AT,
    );
    agent.linkAssistant('asst_1');
    agent.markSynced();
    await agents.save(agent);
    assistants.created.set('asst_1', 'old-secret');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('gives the assistant a fresh 32-byte secret', async () => {
    await rotate();

    const secret = assistants.created.get('asst_1')!;
    expect(secret).not.toBe('old-secret');
    expect(Buffer.from(secret, 'base64url')).toHaveLength(32);
  });

  it('moves updatedAt so the engine takes the new secret', async () => {
    const rotated = await rotate();

    expect(rotated.updatedAt).toEqual(NOW);
    expect(rotated.createdAt).toEqual(CREATED_AT);
    expect(agents.rows.get('agent_1')?.updatedAt).toEqual(NOW);
  });

  it('never puts the secret on the agent', async () => {
    const rotated = await rotate();

    expect(JSON.stringify(rotated)).not.toContain(
      assistants.created.get('asst_1'),
    );
  });

  it('answers 409 for an agent that was never synced', async () => {
    const pending = AgentEntity.create(
      {
        id: 'agent_2',
        businessId: 'usr_1',
        phoneNumberId: 'pn_2',
        name: 'Reception',
        systemPrompt: 'You answer calls for Acme.',
      },
      CREATED_AT,
    );
    await agents.save(pending);

    await expect(rotate('agent_2')).rejects.toThrow(AgentNotSyncedError);
  });

  it('changes nothing when Vapi fails', async () => {
    jest
      .spyOn(assistants, 'rotateSecret')
      .mockRejectedValue(new UpstreamUnavailableError('down'));

    await expect(rotate()).rejects.toThrow(UpstreamUnavailableError);
    expect(agents.rows.get('agent_1')?.updatedAt).toEqual(CREATED_AT);
  });

  it.each([
    ['another business', 'agent_1', 'usr_2'],
    ['an unknown id', 'agent_9', 'usr_1'],
  ])('answers 404 for %s', async (_case, agentId, businessId) => {
    await expect(rotate(agentId, businessId)).rejects.toThrow(
      AgentNotFoundError,
    );
  });
});
