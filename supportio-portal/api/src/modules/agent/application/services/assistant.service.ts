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
      agent.linkAssistant(await this.assistants.create(agent, newSecret()));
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

  // Vapi sends the new secret from the next webhook on. The engine has to
  // know it by then; its grace period only covers the old one.
  async rotateSecret(assistantId: string): Promise<void> {
    await this.assistants.rotateSecret(assistantId, newSecret());
  }
}

// Lives only in the call that makes it: never stored, logged or returned.
function newSecret(): string {
  return randomBytes(WEBHOOK_SECRET_BYTES).toString('base64url');
}
