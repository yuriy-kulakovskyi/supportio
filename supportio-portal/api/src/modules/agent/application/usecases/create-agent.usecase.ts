import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import {
  AGENT_UPSERTED,
  toAgentUpsertedPayload,
} from '@modules/agent/application/handlers/messages/agent-upserted.message';
import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
  AgentNotLiveError,
  PhoneNumberTakenError,
} from '@modules/agent/domain/errors/agent.errors';
import { NewAgent } from '@modules/agent/domain/interfaces/agent.interface';
import { knowledgeSnapshotMessage } from '@modules/knowledge/application/handlers/messages/knowledge-snapshot.message';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import {
  PhoneNumberBusyError,
  PhoneNumberNotFoundError,
} from '@modules/phone_number/domain/errors/phone-number.errors';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';
import { TransactionService } from '@shared/transactions/transaction.service';

export type CreateAgentCommand = Omit<NewAgent, 'id'>;

// Stores the agent first, so a Vapi failure never loses what the business
// entered, then puts it live in Vapi and tells the call engine.
@Injectable()
export class CreateAgentUseCase {
  constructor(
    private readonly agents: AgentService,
    private readonly assistants: AssistantService,
    private readonly phoneNumbers: PhoneNumberService,
    private readonly outbox: OutboxService,
    private readonly knowledgeSnapshots: KnowledgeSnapshotService,
    private readonly transactions: TransactionService,
  ) {}

  async execute(command: CreateAgentCommand): Promise<AgentEntity> {
    // Scoped to the business, so a foreign or released number is a 404.
    const phoneNumber = await this.phoneNumbers.findActiveById(
      command.phoneNumberId,
      command.businessId,
    );
    if (!phoneNumber) throw new PhoneNumberNotFoundError();

    // Held through the Vapi sync too, so a release can't remove the number
    // from Vapi while the assistant is being attached to it.
    const lock = await this.phoneNumbers.tryLock(phoneNumber.number);
    if (!lock) throw new PhoneNumberBusyError();

    try {
      // Looked up again under the lock: a release may have just finished.
      if (
        !(await this.phoneNumbers.findActiveById(
          phoneNumber.id,
          command.businessId,
        ))
      ) {
        throw new PhoneNumberNotFoundError();
      }

      const agent = AgentEntity.create(
        { ...command, id: randomUUID() },
        new Date(),
      );
      if (!(await this.agents.save(agent))) throw new PhoneNumberTakenError();

      let webhookSecret: string | null;
      try {
        webhookSecret = await this.assistants.sync(
          agent,
          phoneNumber.vapiPhoneNumberId,
        );
      } catch (error) {
        if (!(error instanceof UpstreamUnavailableError)) throw error;
        agent.markFailed();
        await this.agents.save(agent);
        throw new AgentNotLiveError();
      }

      // One commit: the engine hears of the agent only once it is stored
      // as live. The business's knowledge follows it, so a first agent
      // answers from the knowledge written before it existed.
      await this.transactions.run(async () => {
        const now = new Date();
        await this.agents.save(agent);
        await this.outbox.enqueue(
          {
            type: AGENT_UPSERTED,
            payload: toAgentUpsertedPayload(agent, phoneNumber),
            secrets: webhookSecret
              ? { webhook_secret: webhookSecret }
              : undefined,
          },
          now,
        );
        await this.knowledgeSnapshots.request(agent.businessId, now);
        await this.outbox.enqueue(
          knowledgeSnapshotMessage(agent.businessId, now),
          now,
        );
      });
      return agent;
    } finally {
      await lock.release();
    }
  }
}
