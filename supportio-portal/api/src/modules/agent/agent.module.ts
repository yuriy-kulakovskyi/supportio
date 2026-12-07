import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { AgentService } from '@modules/agent/application/services/agent.service';
import { CreateAgentUseCase } from '@modules/agent/application/usecases/create-agent.usecase';
import { GetAgentUseCase } from '@modules/agent/application/usecases/get-agent.usecase';
import { ListAgentsUseCase } from '@modules/agent/application/usecases/list-agents.usecase';
import { UpdateAgentUseCase } from '@modules/agent/application/usecases/update-agent.usecase';
import { AgentController } from '@modules/agent/controllers/agent.controller';
import { DrizzleAgentRepository } from '@modules/agent/infrastructure/db/repositories/drizzle-agent.repository';
import { AgentRepository } from '@modules/agent/infrastructure/repositories/agent.repository';
import { PhoneNumberModule } from '@modules/phone_number/phone-number.module';

@Module({
  // HttpModule backs the AuthGuard; PhoneNumberModule lets a create check
  // that the number is the business's and still rented.
  imports: [HttpModule, PhoneNumberModule],
  controllers: [AgentController],
  providers: [
    {
      provide: AgentRepository,
      useFactory: () => new DrizzleAgentRepository(db),
    },
    AgentService,
    CreateAgentUseCase,
    GetAgentUseCase,
    ListAgentsUseCase,
    UpdateAgentUseCase,
  ],
})
export class AgentModule {}
