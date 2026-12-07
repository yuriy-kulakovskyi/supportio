import { Injectable } from '@nestjs/common';

import {
  AGENT_SECRET_SWITCH,
  AgentSecretSwitchPayload,
} from '@modules/agent/application/handlers/messages/agent-secret-switch.message';
import {
  AGENT_UPSERTED,
  toAgentUpsertedPayload,
} from '@modules/agent/application/handlers/messages/agent-upserted.message';
import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { SECRET_SWITCH_DELAY_MS } from '@modules/agent/domain/constants/agent.constants';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
  AgentNotFoundError,
  AgentNotSyncedError,
} from '@modules/agent/domain/errors/agent.errors';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberNotFoundError } from '@modules/phone_number/domain/errors/phone-number.errors';
import { TransactionService } from '@shared/transactions/transaction.service';

export interface RotateAgentSecretCommand {
  businessId: string;
  agentId: string;
}

// The engine gets the new secret first and keeps the old one valid for an
// hour; Vapi switches to it a minute later, once the engine has been sent
// it. Done the other way round, the engine would refuse calls in between.
@Injectable()
export class RotateAgentSecretUseCase {
  constructor(
    private readonly agents: AgentService,
    private readonly assistants: AssistantService,
    private readonly phoneNumbers: PhoneNumberService,
    private readonly outbox: OutboxService,
    private readonly transactions: TransactionService,
  ) {}

  async execute(command: RotateAgentSecretCommand): Promise<AgentEntity> {
    const agent = await this.agents.findById(
      command.agentId,
      command.businessId,
    );
    if (!agent) throw new AgentNotFoundError();
    if (agent.vapiAssistantId === null) throw new AgentNotSyncedError();

    // Release refuses a number that has an agent, so this one is rented.
    const phoneNumber = await this.phoneNumbers.findActiveById(
      agent.phoneNumberId,
      command.businessId,
    );
    if (!phoneNumber) throw new PhoneNumberNotFoundError();

    const webhookSecret = this.assistants.newWebhookSecret();
    const now = new Date();

    await this.transactions.run(async () => {
      agent.secretRotated(now);
      await this.agents.save(agent);
      const upserted = await this.outbox.enqueue(
        {
          type: AGENT_UPSERTED,
          payload: toAgentUpsertedPayload(agent, phoneNumber),
          secrets: { webhook_secret: webhookSecret },
        },
        now,
      );
      const payload: AgentSecretSwitchPayload = {
        agent_id: agent.id,
        business_id: agent.businessId,
        upserted_event_id: upserted.id,
      };
      await this.outbox.enqueue(
        {
          type: AGENT_SECRET_SWITCH,
          payload: { ...payload },
          secrets: { webhook_secret: webhookSecret },
          availableAt: new Date(now.getTime() + SECRET_SWITCH_DELAY_MS),
        },
        now,
      );
    });
    return agent;
  }
}
