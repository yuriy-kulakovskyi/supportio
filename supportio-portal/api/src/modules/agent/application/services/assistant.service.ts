import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { AssistantRepository } from '@modules/agent/infrastructure/repositories/assistant.repository';

const WEBHOOK_SECRET_BYTES = 32;

@Injectable()
export class AssistantService {
  constructor(private readonly assistants: AssistantRepository) {}

  // Brings the agent's assistant in line with the agent: creates it on the
  // first sync, updates it after that, and routes the number's calls through
  // the engine, which knows the number's agent from the agent's snapshot. Every
  // step is safe to repeat, so a retry finishes a sync that failed halfway.
  // Returns the secret when it created the assistant, for the engine's
  // snapshot; null otherwise.
  async sync(
    agent: AgentEntity,
    vapiPhoneNumberId: string,
    previousVapiPhoneNumberId?: string,
  ): Promise<string | null> {
    let webhookSecret: string | null = null;
    if (agent.vapiAssistantId === null) {
      webhookSecret = newSecret();
      agent.linkAssistant(await this.assistants.create(agent, webhookSecret));
    } else {
      await this.assistants.update(agent.vapiAssistantId, agent);
    }

    if (
      previousVapiPhoneNumberId !== undefined &&
      previousVapiPhoneNumberId !== vapiPhoneNumberId
    ) {
      await this.assistants.detachNumber(previousVapiPhoneNumberId);
    }
    await this.assistants.routeNumber(vapiPhoneNumberId);
    agent.markSynced();
    return webhookSecret;
  }

  // Detaches the number first, so it never points at an assistant that no
  // longer exists, then deletes the assistant. Both steps are safe to repeat.
  async delete(assistantId: string, vapiPhoneNumberId: string): Promise<void> {
    await this.assistants.detachNumber(vapiPhoneNumberId);
    await this.assistants.delete(assistantId);
  }

  // A fresh secret for a rotation. The caller hands it to the engine first
  // and switches Vapi to it later (see rotateSecret).
  newWebhookSecret(): string {
    return newSecret();
  }

  // Vapi sends the new secret from the next webhook on, so the engine must
  // already have it: its grace period only covers the old one.
  async rotateSecret(
    assistantId: string,
    webhookSecret: string,
  ): Promise<void> {
    await this.assistants.rotateSecret(assistantId, webhookSecret);
  }
}

// Goes only to Vapi and to the outbox's secrets column, which is cleared once
// the message is sent: never in an agent, a response or a log.
function newSecret(): string {
  return randomBytes(WEBHOOK_SECRET_BYTES).toString('base64url');
}
