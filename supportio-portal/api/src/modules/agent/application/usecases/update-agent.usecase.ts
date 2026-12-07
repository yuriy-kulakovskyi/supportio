import { Injectable } from '@nestjs/common';

import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
  AgentNotFoundError,
  AgentNotLiveError,
  PhoneNumberTakenError,
} from '@modules/agent/domain/errors/agent.errors';
import { AgentChanges } from '@modules/agent/domain/interfaces/agent.interface';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import {
  PhoneNumberBusyError,
  PhoneNumberNotFoundError,
} from '@modules/phone_number/domain/errors/phone-number.errors';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

export interface UpdateAgentCommand {
  businessId: string;
  agentId: string;
  changes: AgentChanges;
}

// Stores the change first, so a Vapi failure never loses it, then puts it
// live in Vapi.
@Injectable()
export class UpdateAgentUseCase {
  constructor(
    private readonly agents: AgentService,
    private readonly assistants: AssistantService,
    private readonly phoneNumbers: PhoneNumberService,
  ) {}

  async execute(command: UpdateAgentCommand): Promise<AgentEntity> {
    const agent = await this.agents.findById(
      command.agentId,
      command.businessId,
    );
    if (!agent) throw new AgentNotFoundError();

    // Release refuses a number that has an agent, so this one is rented.
    const current = await this.phoneNumbers.findActiveById(
      agent.phoneNumberId,
      command.businessId,
    );
    if (!current) throw new PhoneNumberNotFoundError();

    const target = command.changes.phoneNumberId;
    if (target === undefined || target === current.id) {
      return this.apply(agent, command.changes, current.vapiPhoneNumberId);
    }

    // A move follows the rules of a create: the number must be the
    // business's and still rented, and free (checked by the save).
    const phoneNumber = await this.phoneNumbers.findActiveById(
      target,
      command.businessId,
    );
    if (!phoneNumber) throw new PhoneNumberNotFoundError();

    // Held through the Vapi sync too, so a release can't remove the target
    // from Vapi while the assistant is being attached to it.
    const lock = await this.phoneNumbers.tryLock(phoneNumber.number);
    if (!lock) throw new PhoneNumberBusyError();

    try {
      // Looked up again under the lock: a release may have just finished.
      if (
        !(await this.phoneNumbers.findActiveById(target, command.businessId))
      ) {
        throw new PhoneNumberNotFoundError();
      }
      return await this.apply(
        agent,
        command.changes,
        phoneNumber.vapiPhoneNumberId,
        current.vapiPhoneNumberId,
      );
    } finally {
      await lock.release();
    }
  }

  private async apply(
    agent: AgentEntity,
    changes: AgentChanges,
    vapiPhoneNumberId: string,
    previousVapiPhoneNumberId?: string,
  ): Promise<AgentEntity> {
    agent.update(changes, new Date());
    if (!(await this.agents.save(agent))) throw new PhoneNumberTakenError();

    try {
      await this.assistants.sync(
        agent,
        vapiPhoneNumberId,
        previousVapiPhoneNumberId,
      );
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
