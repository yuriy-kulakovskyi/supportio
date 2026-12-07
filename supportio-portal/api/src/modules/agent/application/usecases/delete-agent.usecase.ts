import { Injectable } from '@nestjs/common';

import {
  AGENT_DELETED,
  toAgentDeletedPayload,
} from '@modules/agent/application/handlers/messages/agent-deleted.message';
import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { AgentNotFoundError } from '@modules/agent/domain/errors/agent.errors';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberNotFoundError } from '@modules/phone_number/domain/errors/phone-number.errors';
import { TransactionService } from '@shared/transactions/transaction.service';

export interface DeleteAgentCommand {
  businessId: string;
  agentId: string;
}

// Vapi first, then the portal: a Vapi failure leaves everything as it was
// (502), and both Vapi steps are safe to repeat, so the client just retries.
// The number stays rented and is free for a new agent afterwards.
@Injectable()
export class DeleteAgentUseCase {
  constructor(
    private readonly agents: AgentService,
    private readonly assistants: AssistantService,
    private readonly phoneNumbers: PhoneNumberService,
    private readonly outbox: OutboxService,
    private readonly transactions: TransactionService,
  ) {}

  async execute(command: DeleteAgentCommand): Promise<AgentEntity> {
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

    // An agent that never went live has nothing in Vapi.
    if (agent.vapiAssistantId !== null) {
      await this.assistants.delete(
        agent.vapiAssistantId,
        phoneNumber.vapiPhoneNumberId,
      );
    }

    const now = new Date();
    await this.transactions.run(async () => {
      agent.delete(now);
      await this.agents.save(agent);
      await this.outbox.enqueue(
        { type: AGENT_DELETED, payload: toAgentDeletedPayload(agent) },
        now,
      );
    });
    return agent;
  }
}
