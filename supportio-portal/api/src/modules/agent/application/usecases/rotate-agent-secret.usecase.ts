import { Injectable } from '@nestjs/common';

import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
  AgentNotFoundError,
  AgentNotSyncedError,
} from '@modules/agent/domain/errors/agent.errors';

export interface RotateAgentSecretCommand {
  businessId: string;
  agentId: string;
}

// Gives the assistant a new webhook secret. The secret itself never leaves
// the sync: the response is the agent, as for every other route.
@Injectable()
export class RotateAgentSecretUseCase {
  constructor(
    private readonly agents: AgentService,
    private readonly assistants: AssistantService,
  ) {}

  async execute(command: RotateAgentSecretCommand): Promise<AgentEntity> {
    const agent = await this.agents.findById(
      command.agentId,
      command.businessId,
    );
    if (!agent) throw new AgentNotFoundError();
    if (agent.vapiAssistantId === null) throw new AgentNotSyncedError();

    // A Vapi failure leaves the old secret in place everywhere, so there is
    // nothing to record: the error reaches the client as a 502.
    await this.assistants.rotateSecret(agent.vapiAssistantId);
    agent.secretRotated(new Date());
    await this.agents.save(agent);
    return agent;
  }
}
