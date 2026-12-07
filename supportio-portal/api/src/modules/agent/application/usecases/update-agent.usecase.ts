import { Injectable } from '@nestjs/common';

import { AgentService } from '@modules/agent/application/services/agent.service';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
  AgentNotFoundError,
  PhoneNumberTakenError,
} from '@modules/agent/domain/errors/agent.errors';
import { AgentChanges } from '@modules/agent/domain/interfaces/agent.interface';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberNotFoundError } from '@modules/phone_number/domain/errors/phone-number.errors';

export interface UpdateAgentCommand {
  businessId: string;
  agentId: string;
  changes: AgentChanges;
}

// Local only for now: the change waits as pending until it is synced to Vapi.
@Injectable()
export class UpdateAgentUseCase {
  constructor(
    private readonly agents: AgentService,
    private readonly phoneNumbers: PhoneNumberService,
  ) {}

  async execute(command: UpdateAgentCommand): Promise<AgentEntity> {
    const agent = await this.agents.findById(
      command.agentId,
      command.businessId,
    );
    if (!agent) throw new AgentNotFoundError();

    // A move follows the rules of a create: the number must be the
    // business's and still rented, and free (checked by the save).
    const target = command.changes.phoneNumberId;
    if (target !== undefined && target !== agent.phoneNumberId) {
      const phoneNumber = await this.phoneNumbers.findActiveById(
        target,
        command.businessId,
      );
      if (!phoneNumber) throw new PhoneNumberNotFoundError();
    }

    agent.update(command.changes, new Date());
    if (!(await this.agents.save(agent))) throw new PhoneNumberTakenError();
    return agent;
  }
}
