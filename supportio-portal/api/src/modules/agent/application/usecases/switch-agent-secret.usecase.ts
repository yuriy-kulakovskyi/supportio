import { Injectable } from '@nestjs/common';

import { AgentSecretSwitch } from '@modules/agent/application/handlers/messages/agent-secret-switch.message';
import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';

// Not yet: the relay retries the switch later with the usual backoff.
export class EngineNotToldYetError extends Error {
  constructor() {
    super('The engine has not been sent the new secret yet.');
  }
}

// The second half of a rotation, run by the outbox about a minute after it:
// points the Vapi assistant at the new secret once the engine has been sent
// it.
@Injectable()
export class SwitchAgentSecretUseCase {
  constructor(
    private readonly agents: AgentService,
    private readonly assistants: AssistantService,
    private readonly outbox: OutboxService,
  ) {}

  async execute(command: AgentSecretSwitch): Promise<void> {
    if (!(await this.outbox.isSent(command.upserted_event_id))) {
      throw new EngineNotToldYetError();
    }

    // A deleted agent has no assistant left to switch.
    const agent = await this.agents.findById(
      command.agent_id,
      command.business_id,
    );
    if (agent?.vapiAssistantId == null) return;

    await this.assistants.rotateSecret(
      agent.vapiAssistantId,
      command.webhook_secret,
    );
  }
}
