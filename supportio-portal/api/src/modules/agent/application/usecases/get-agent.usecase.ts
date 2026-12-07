import { Injectable } from '@nestjs/common';

import { AgentService } from '@modules/agent/application/services/agent.service';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { AgentNotFoundError } from '@modules/agent/domain/errors/agent.errors';

export interface GetAgentQuery {
  businessId: string;
  agentId: string;
}

@Injectable()
export class GetAgentUseCase {
  constructor(private readonly agents: AgentService) {}

  async execute(query: GetAgentQuery): Promise<AgentEntity> {
    const agent = await this.agents.findById(query.agentId, query.businessId);
    if (!agent) throw new AgentNotFoundError();
    return agent;
  }
}
