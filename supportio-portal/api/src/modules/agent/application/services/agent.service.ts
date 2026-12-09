import { Injectable } from '@nestjs/common';

import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { AgentRepository } from '@modules/agent/infrastructure/repositories/agent.repository';

@Injectable()
export class AgentService {
  constructor(private readonly agents: AgentRepository) {}

  findById(id: string, businessId: string): Promise<AgentEntity | null> {
    return this.agents.findById(id, businessId);
  }

  belongsTo(id: string, businessId: string): Promise<boolean> {
    return this.agents.belongsTo(id, businessId);
  }

  findByBusiness(businessId: string): Promise<AgentEntity[]> {
    return this.agents.findByBusiness(businessId);
  }

  save(agent: AgentEntity): Promise<boolean> {
    return this.agents.save(agent);
  }
}
