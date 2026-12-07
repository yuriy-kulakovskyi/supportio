import { Injectable } from '@nestjs/common';

import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
  AgentNotFoundError,
  AgentNotLiveError,
} from '@modules/agent/domain/errors/agent.errors';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberNotFoundError } from '@modules/phone_number/domain/errors/phone-number.errors';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

export interface SyncAgentCommand {
  businessId: string;
  agentId: string;
}

// The retry after a failed sync. Runs for a synced agent too: every step is
// safe to repeat, and it puts back settings someone changed in Vapi by hand.
@Injectable()
export class SyncAgentUseCase {
  constructor(
    private readonly agents: AgentService,
    private readonly assistants: AssistantService,
    private readonly phoneNumbers: PhoneNumberService,
  ) {}

  async execute(command: SyncAgentCommand): Promise<AgentEntity> {
    const agent = await this.agents.findById(
      command.agentId,
      command.businessId,
    );
    if (!agent) throw new AgentNotFoundError();

    // Release refuses a number that has an agent, so this one is rented.
    const phoneNumber = await this.phoneNumbers.findActiveById(
      agent.phoneNumberId,
      command.businessId,
    );
    if (!phoneNumber) throw new PhoneNumberNotFoundError();

    try {
      await this.assistants.sync(agent, phoneNumber.vapiPhoneNumberId);
    } catch (error) {
      if (!(error instanceof UpstreamUnavailableError)) throw error;
      agent.markFailed();
      await this.agents.save(agent);
      throw new AgentNotLiveError();
    }
    await this.agents.save(agent);
    return agent;
  }
}
