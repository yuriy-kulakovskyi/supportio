import { HttpModule, HttpService } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { requireEnv } from '@infrastructure/config/require-env';
import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { CreateAgentUseCase } from '@modules/agent/application/usecases/create-agent.usecase';
import { DeleteAgentUseCase } from '@modules/agent/application/usecases/delete-agent.usecase';
import { GetAgentUseCase } from '@modules/agent/application/usecases/get-agent.usecase';
import { ListAgentsUseCase } from '@modules/agent/application/usecases/list-agents.usecase';
import { RotateAgentSecretUseCase } from '@modules/agent/application/usecases/rotate-agent-secret.usecase';
import { SyncAgentUseCase } from '@modules/agent/application/usecases/sync-agent.usecase';
import { SwitchAgentSecretUseCase } from '@modules/agent/application/usecases/switch-agent-secret.usecase';
import { UpdateAgentUseCase } from '@modules/agent/application/usecases/update-agent.usecase';
import { AgentSecretSwitchHandler } from '@modules/agent/controllers/agent-secret-switch.handler';
import { AgentController } from '@modules/agent/controllers/agent.controller';
import { DrizzleAgentRepository } from '@modules/agent/infrastructure/db/repositories/drizzle-agent.repository';
import { AgentRepository } from '@modules/agent/infrastructure/repositories/agent.repository';
import { AssistantRepository } from '@modules/agent/infrastructure/repositories/assistant.repository';
import { VapiAssistantRepository } from '@modules/agent/infrastructure/vapi/vapi-assistant.repository';
import { KnowledgeModule } from '@modules/knowledge/knowledge.module';
import { MessagingModule } from '@modules/messaging/messaging.module';
import { PhoneNumberModule } from '@modules/phone_number/phone-number.module';

@Module({
  // HttpModule backs the AuthGuard and the Vapi adapter; PhoneNumberModule
  // lets a create check that the number is the business's and still rented;
  // MessagingModule carries the snapshots to the call engine;
  // KnowledgeModule lets a new agent request the business's knowledge.
  imports: [HttpModule, PhoneNumberModule, MessagingModule, KnowledgeModule],
  controllers: [AgentController],
  providers: [
    {
      provide: AgentRepository,
      useFactory: () => new DrizzleAgentRepository(db),
    },
    {
      provide: AssistantRepository,
      inject: [HttpService],
      useFactory: (http: HttpService) =>
        new VapiAssistantRepository(
          http,
          requireEnv('VAPI_API_KEY'),
          requireEnv('ENGINE_WEBHOOK_URL'),
          requireEnv('VAPI_ROUTING_SECRET'),
        ),
    },
    AgentService,
    AssistantService,
    CreateAgentUseCase,
    GetAgentUseCase,
    ListAgentsUseCase,
    UpdateAgentUseCase,
    SyncAgentUseCase,
    RotateAgentSecretUseCase,
    SwitchAgentSecretUseCase,
    DeleteAgentUseCase,
    AgentSecretSwitchHandler,
  ],
  // The call module checks that a call's agent is the business's.
  exports: [AgentService],
})
export class AgentModule {}
