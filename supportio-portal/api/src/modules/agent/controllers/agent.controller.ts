import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import {
  type CreateAgentDto,
  createAgentSchema,
} from '@modules/agent/application/handlers/dto/create-agent.dto';
import {
  type UpdateAgentDto,
  updateAgentSchema,
} from '@modules/agent/application/handlers/dto/update-agent.dto';
import {
  AgentDto,
  toAgentDto,
} from '@modules/agent/application/handlers/presenters/agent.presenter';
import { CreateAgentUseCase } from '@modules/agent/application/usecases/create-agent.usecase';
import { GetAgentUseCase } from '@modules/agent/application/usecases/get-agent.usecase';
import { ListAgentsUseCase } from '@modules/agent/application/usecases/list-agents.usecase';
import { UpdateAgentUseCase } from '@modules/agent/application/usecases/update-agent.usecase';
import { BusinessId } from '@presentation/decorators/business-id.decorator';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { BusinessThrottlerGuard } from '@presentation/guards/business-throttler.guard';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';

@Controller('agents')
// AuthGuard first: the throttler counts per business, which AuthGuard resolves.
@UseGuards(AuthGuard, BusinessThrottlerGuard)
export class AgentController {
  constructor(
    private readonly createAgentUseCase: CreateAgentUseCase,
    private readonly getAgentUseCase: GetAgentUseCase,
    private readonly listAgentsUseCase: ListAgentsUseCase,
    private readonly updateAgentUseCase: UpdateAgentUseCase,
  ) {}

  @Post()
  async createAgent(
    @Body(new ZodValidationPipe(createAgentSchema)) body: CreateAgentDto,
    @BusinessId() businessId: string,
  ): Promise<AgentDto> {
    const agent = await this.createAgentUseCase.execute({
      ...body,
      businessId,
    });
    return toAgentDto(agent);
  }

  @Get()
  async listAgents(@BusinessId() businessId: string): Promise<AgentDto[]> {
    const agents = await this.listAgentsUseCase.execute(businessId);
    return agents.map(toAgentDto);
  }

  @Get(':id')
  async getAgent(
    @BusinessId() businessId: string,
    @Param('id') agentId: string,
  ): Promise<AgentDto> {
    const agent = await this.getAgentUseCase.execute({ businessId, agentId });
    return toAgentDto(agent);
  }

  @Patch(':id')
  async updateAgent(
    @Body(new ZodValidationPipe(updateAgentSchema)) body: UpdateAgentDto,
    @BusinessId() businessId: string,
    @Param('id') agentId: string,
  ): Promise<AgentDto> {
    const agent = await this.updateAgentUseCase.execute({
      businessId,
      agentId,
      changes: body,
    });
    return toAgentDto(agent);
  }
}
