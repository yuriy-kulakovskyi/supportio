import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { AssistantRepository } from '@modules/agent/infrastructure/repositories/assistant.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

export class FakeAssistantRepository extends AssistantRepository {
  // Assistant id → the secret it was created with.
  readonly created = new Map<string, string>();
  readonly updated: string[] = [];
  // Vapi phone number id → true while routed through the engine, false once
  // detached.
  readonly numbers = new Map<string, boolean>();
  failCreate = false;
  failUpdate = false;
  failAttach = false;
  failDelete = false;
  readonly deleted: string[] = [];

  create(_agent: AgentEntity, webhookSecret: string): Promise<string> {
    if (this.failCreate) return this.unavailable();
    const id = `asst_${this.created.size + 1}`;
    this.created.set(id, webhookSecret);
    return Promise.resolve(id);
  }

  update(assistantId: string): Promise<void> {
    if (this.failUpdate) return this.unavailable();
    this.updated.push(assistantId);
    return Promise.resolve();
  }

  rotateSecret(assistantId: string, webhookSecret: string): Promise<void> {
    this.created.set(assistantId, webhookSecret);
    return Promise.resolve();
  }

  delete(assistantId: string): Promise<void> {
    if (this.failDelete) return this.unavailable();
    this.deleted.push(assistantId);
    return Promise.resolve();
  }

  routeNumber(vapiPhoneNumberId: string): Promise<void> {
    if (this.failAttach) return this.unavailable();
    this.numbers.set(vapiPhoneNumberId, true);
    return Promise.resolve();
  }

  detachNumber(vapiPhoneNumberId: string): Promise<void> {
    if (this.failAttach) return this.unavailable();
    this.numbers.set(vapiPhoneNumberId, false);
    return Promise.resolve();
  }

  private unavailable<T>(): Promise<T> {
    return Promise.reject(
      new UpstreamUnavailableError('Voice platform is unavailable.'),
    );
  }
}
