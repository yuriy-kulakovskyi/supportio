import { Injectable } from '@nestjs/common';

import { AgentService } from '@modules/agent/application/services/agent.service';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';

@Injectable()
export class ListAgentsUseCase {
  constructor(private readonly agents: AgentService) {}

  execute(businessId: string): Promise<AgentEntity[]> {
    return this.agents.findByBusiness(businessId);
  }
}
