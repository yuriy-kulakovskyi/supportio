import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { AssistantRepository } from '@modules/agent/infrastructure/repositories/assistant.repository';

const WEBHOOK_SECRET_BYTES = 32;

@Injectable()
export class AssistantService {
  constructor(private readonly assistants: AssistantRepository) {}

  // Brings the agent's assistant in line with the agent: creates it on the
  // first sync, updates it after that, and points the number at it. Every
  // step is safe to repeat, so a retry finishes a sync that failed halfway.
  async sync(
    agent: AgentEntity,
    vapiPhoneNumberId: string,
    previousVapiPhoneNumberId?: string,
  ): Promise<void> {
    if (agent.vapiAssistantId === null) {
      // Lives only in this call: never stored, logged or returned.
      const webhookSecret =
        randomBytes(WEBHOOK_SECRET_BYTES).toString('base64url');
      agent.linkAssistant(await this.assistants.create(agent, webhookSecret));
    } else {
      await this.assistants.update(agent.vapiAssistantId, agent);
    }

    if (
      previousVapiPhoneNumberId !== undefined &&
      previousVapiPhoneNumberId !== vapiPhoneNumberId
    ) {
      await this.assistants.attachNumber(previousVapiPhoneNumberId, null);
    }
    await this.assistants.attachNumber(
      vapiPhoneNumberId,
      agent.vapiAssistantId,
    );
    agent.markSynced();
  }
}
