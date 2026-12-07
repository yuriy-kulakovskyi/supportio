import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';

export abstract class AgentRepository {
  // Scoped to the business, so another business's agent is simply not found
  // and ids can't be probed. Deleted agents are not found either.
  abstract findById(
    id: string,
    businessId: string,
  ): Promise<AgentEntity | null>;

  // The business's live agents, newest first.
  abstract findByBusiness(businessId: string): Promise<AgentEntity[]>;

  // Creates or updates the agent. False when its number already has another
  // live agent: decided by the unique index, so two concurrent creates or
  // moves onto one number can't both succeed.
  abstract save(agent: AgentEntity): Promise<boolean>;
}
