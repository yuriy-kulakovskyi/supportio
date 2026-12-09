import { Injectable, OnModuleInit } from '@nestjs/common';

import {
  AGENT_SECRET_SWITCH,
  AgentSecretSwitch,
} from '@modules/agent/application/handlers/messages/agent-secret-switch.message';
import { SwitchAgentSecretUseCase } from '@modules/agent/application/usecases/switch-agent-secret.usecase';
import { LocalMessageRegistry } from '@modules/messaging/application/registries/local-message.registry';

// The entry point for the outbox's agent.secret-switch messages, as a
// controller is for a request: it registers with the relay at start-up and
// hands each message to the use case.
@Injectable()
export class AgentSecretSwitchHandler implements OnModuleInit {
  constructor(
    private readonly registry: LocalMessageRegistry,
    private readonly switchSecret: SwitchAgentSecretUseCase,
  ) {}

  onModuleInit(): void {
    this.registry.register(AGENT_SECRET_SWITCH, (envelope) =>
      this.switchSecret.execute(
        envelope.payload as unknown as AgentSecretSwitch,
      ),
    );
  }
}
