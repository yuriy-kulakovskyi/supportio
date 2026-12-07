import {
  DEFAULT_CALL_DURATION_SECONDS,
  DEFAULT_LANGUAGE,
  DEFAULT_VOICE,
  SyncStatus,
} from '@modules/agent/domain/constants/agent.constants';
import { AgentAlreadyDeletedError } from '@modules/agent/domain/errors/agent.errors';
import { AgentPersona } from '@modules/agent/domain/value_objects/agent-persona';
import { CallSettings } from '@modules/agent/domain/value_objects/call-settings';
import {
  AgentChanges,
  NewAgent,
} from '@modules/agent/domain/interfaces/agent.interface';

// The AI assistant that answers one rented phone number. The portal owns it:
// changes go to Vapi first, then to the call engine as a snapshot.
export class AgentEntity {
  constructor(
    public readonly id: string,
    public readonly businessId: string,
    private assignedPhoneNumberId: string,
    private agentPersona: AgentPersona,
    private agentCallSettings: CallSettings,
    private active: boolean,
    private assistantId: string | null,
    private status: SyncStatus,
    public readonly createdAt: Date,
    private updateDate: Date,
    // Deleted agents are kept, so calls and cases can still show them.
    private deletionDate: Date | null,
  ) {}

  // Pending until Vapi has the assistant.
  public static create(data: NewAgent, now: Date): AgentEntity {
    return new AgentEntity(
      data.id,
      data.businessId,
      data.phoneNumberId,
      new AgentPersona(data),
      new CallSettings({
        voice: data.voice ?? DEFAULT_VOICE,
        language: data.language ?? DEFAULT_LANGUAGE,
        maxCallDuration: data.maxCallDuration ?? DEFAULT_CALL_DURATION_SECONDS,
      }),
      true,
      null,
      'pending',
      now,
      now,
      null,
    );
  }

  // Both value objects are rebuilt from the merged values, so an update meets
  // the same rules as a create. Pending again until Vapi has the change.
  public update(changes: AgentChanges, now: Date): void {
    const persona = new AgentPersona({
      name: changes.name ?? this.agentPersona.name,
      systemPrompt: changes.systemPrompt ?? this.agentPersona.systemPrompt,
      description:
        changes.description !== undefined
          ? changes.description
          : this.agentPersona.description,
      greeting:
        changes.greeting !== undefined
          ? changes.greeting
          : this.agentPersona.greeting,
    });
    const callSettings = new CallSettings({
      voice: changes.voice ?? this.agentCallSettings.voice,
      language: changes.language ?? this.agentCallSettings.language,
      maxCallDuration:
        changes.maxCallDuration ?? this.agentCallSettings.maxCallDuration,
    });

    this.assignedPhoneNumberId =
      changes.phoneNumberId ?? this.assignedPhoneNumberId;
    this.agentPersona = persona;
    this.agentCallSettings = callSettings;
    this.status = 'pending';
    this.updateDate = now;
  }

  // The sync methods below leave updatedAt alone: syncing is not a change
  // to the agent, and the engine compares updatedAt to drop stale snapshots.

  // Kept as soon as Vapi returns it, so a sync that fails later never makes
  // a retry create a second assistant.
  public linkAssistant(assistantId: string): void {
    this.assistantId = assistantId;
  }

  public markSynced(): void {
    this.status = 'synced';
  }

  public markFailed(): void {
    this.status = 'failed';
  }

  // Once: the row stays for the calls and cases that refer to it, and its
  // number is free again. updatedAt moves so the engine applies it.
  public delete(now: Date): void {
    if (this.deletionDate !== null) throw new AgentAlreadyDeletedError();
    this.deletionDate = now;
    this.updateDate = now;
  }

  // A new secret is a change the engine must take, so updatedAt moves:
  // otherwise its stale check would drop the snapshot that carries it.
  public secretRotated(now: Date): void {
    this.updateDate = now;
  }

  public get phoneNumberId(): string {
    return this.assignedPhoneNumberId;
  }

  public get persona(): AgentPersona {
    return this.agentPersona;
  }

  public get callSettings(): CallSettings {
    return this.agentCallSettings;
  }

  public get isActive(): boolean {
    return this.active;
  }

  public get vapiAssistantId(): string | null {
    return this.assistantId;
  }

  public get syncStatus(): SyncStatus {
    return this.status;
  }

  // Sent to the engine as updated_at, so it can drop a stale snapshot.
  public get updatedAt(): Date {
    return this.updateDate;
  }

  public get deletedAt(): Date | null {
    return this.deletionDate;
  }
}
