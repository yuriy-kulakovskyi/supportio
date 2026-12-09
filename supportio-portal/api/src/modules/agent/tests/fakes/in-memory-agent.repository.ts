import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { AgentRepository } from '@modules/agent/infrastructure/repositories/agent.repository';

export class InMemoryAgentRepository extends AgentRepository {
  readonly rows = new Map<string, AgentEntity>();

  findById(id: string, businessId: string): Promise<AgentEntity | null> {
    const row = this.rows.get(id);
    const live = row && row.businessId === businessId && !row.deletedAt;
    return Promise.resolve(live ? row : null);
  }

  belongsTo(id: string, businessId: string): Promise<boolean> {
    return Promise.resolve(this.rows.get(id)?.businessId === businessId);
  }

  findByBusiness(businessId: string): Promise<AgentEntity[]> {
    const live = [...this.rows.values()]
      .filter((row) => row.businessId === businessId && !row.deletedAt)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          b.id.localeCompare(a.id),
      );
    return Promise.resolve(live);
  }

  // Like the partial unique index: one live agent per number.
  save(agent: AgentEntity): Promise<boolean> {
    const taken =
      !agent.deletedAt &&
      [...this.rows.values()].some(
        (row) =>
          row.id !== agent.id &&
          row.phoneNumberId === agent.phoneNumberId &&
          !row.deletedAt,
      );
    if (!taken) this.rows.set(agent.id, agent);
    return Promise.resolve(!taken);
  }
}
