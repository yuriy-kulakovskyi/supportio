import { AgentService } from '@modules/agent/application/services/agent.service';
import { GetAgentUseCase } from '@modules/agent/application/usecases/get-agent.usecase';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { AgentNotFoundError } from '@modules/agent/domain/errors/agent.errors';
import { InMemoryAgentRepository } from '@modules/agent/tests/fakes/in-memory-agent.repository';

describe('GetAgentUseCase', () => {
  let agents: InMemoryAgentRepository;
  let useCase: GetAgentUseCase;
  let stored: AgentEntity;

  beforeEach(async () => {
    agents = new InMemoryAgentRepository();
    useCase = new GetAgentUseCase(new AgentService(agents));
    stored = AgentEntity.create(
      {
        id: 'agent_1',
        businessId: 'usr_1',
        phoneNumberId: 'pn_1',
        name: 'Front desk',
        systemPrompt: 'You answer calls for Acme.',
      },
      new Date('2026-12-07T10:00:00Z'),
    );
    await agents.save(stored);
  });

  it('returns the business’s agent', async () => {
    await expect(
      useCase.execute({ businessId: 'usr_1', agentId: 'agent_1' }),
    ).resolves.toBe(stored);
  });

  it.each([
    ['another business', 'usr_2', 'agent_1'],
    ['an unknown id', 'usr_1', 'agent_2'],
  ])('answers 404 for %s', async (_case, businessId, agentId) => {
    await expect(useCase.execute({ businessId, agentId })).rejects.toThrow(
      AgentNotFoundError,
    );
  });
});
