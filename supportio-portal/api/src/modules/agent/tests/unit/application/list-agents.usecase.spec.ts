import { AgentService } from '@modules/agent/application/services/agent.service';
import { ListAgentsUseCase } from '@modules/agent/application/usecases/list-agents.usecase';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { InMemoryAgentRepository } from '@modules/agent/tests/fakes/in-memory-agent.repository';
import {
  toEntity,
  toRow,
} from '@modules/agent/infrastructure/db/mappers/agent.mapper';

const created = (
  id: string,
  businessId: string,
  phoneNumberId: string,
  createdAt: string,
): AgentEntity =>
  AgentEntity.create(
    {
      id,
      businessId,
      phoneNumberId,
      name: 'Front desk',
      systemPrompt: 'You answer calls for Acme.',
    },
    new Date(createdAt),
  );

describe('ListAgentsUseCase', () => {
  let agents: InMemoryAgentRepository;
  let useCase: ListAgentsUseCase;

  beforeEach(() => {
    agents = new InMemoryAgentRepository();
    useCase = new ListAgentsUseCase(new AgentService(agents));
  });

  it('lists the business’s agents, newest first', async () => {
    await agents.save(
      created('agent_1', 'usr_1', 'pn_1', '2026-12-01T10:00:00Z'),
    );
    await agents.save(
      created('agent_2', 'usr_1', 'pn_2', '2026-12-05T10:00:00Z'),
    );

    const listed = await useCase.execute('usr_1');

    expect(listed.map((agent) => agent.id)).toEqual(['agent_2', 'agent_1']);
  });

  it('never lists another business’s agents', async () => {
    await agents.save(
      created('agent_1', 'usr_2', 'pn_1', '2026-12-01T10:00:00Z'),
    );

    await expect(useCase.execute('usr_1')).resolves.toEqual([]);
  });

  it('leaves out deleted agents', async () => {
    // No delete() on the entity until AG-4: a deleted row, as the mapper reads it.
    const live = created('agent_1', 'usr_1', 'pn_1', '2026-12-01T10:00:00Z');
    await agents.save(toEntity({ ...toRow(live), deletedAt: new Date() }));

    await expect(useCase.execute('usr_1')).resolves.toEqual([]);
  });
});
