import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';

// The voice platform's copy of an agent: the assistant that answers calls.
export abstract class AssistantRepository {
  // Creates the assistant with the agent's settings and the secret the call
  // engine checks on every webhook. Returns the platform's assistant id.
  abstract create(agent: AgentEntity, webhookSecret: string): Promise<string>;

  // Applies the agent's current settings. The secret stays as it is.
  abstract update(assistantId: string, agent: AgentEntity): Promise<void>;

  abstract rotateSecret(
    assistantId: string,
    webhookSecret: string,
  ): Promise<void>;

  // Idempotent: an assistant that is already gone counts as deleted, so a
  // failed delete can be retried.
  abstract delete(assistantId: string): Promise<void>;

  // Sends the number's calls through the call engine, which names the
  // number's assistant at the start of each call, or refuses the call (a
  // withheld caller number, an agent that is off).
  abstract routeNumber(vapiPhoneNumberId: string): Promise<void>;

  // The number stops answering with any assistant.
  abstract detachNumber(vapiPhoneNumberId: string): Promise<void>;
}
