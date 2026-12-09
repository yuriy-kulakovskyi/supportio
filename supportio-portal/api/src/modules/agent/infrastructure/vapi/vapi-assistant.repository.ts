import { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import { isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';

import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { AssistantRepository } from '@modules/agent/infrastructure/repositories/assistant.repository';
import {
  toAssistantSettings,
  toServer,
} from '@modules/agent/infrastructure/vapi/mappers/assistant.mapper';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

const VAPI_API_URL = 'https://api.vapi.ai';

interface VapiAssistant {
  id: string;
}

export class VapiAssistantRepository extends AssistantRepository {
  private readonly logger = new Logger(VapiAssistantRepository.name);

  constructor(
    private readonly http: HttpService,
    private readonly apiKey: string,
    // Where Vapi sends tool calls and end-of-call reports: the call engine.
    private readonly engineWebhookUrl: string,
    // The engine's secret for the assistant-request that starts each call:
    // one for every number, since no agent is known yet at that point.
    private readonly routingSecret: string,
  ) {
    super();
  }

  async create(agent: AgentEntity, webhookSecret: string): Promise<string> {
    try {
      const { data } = await firstValueFrom(
        this.http.post<VapiAssistant>(
          `${VAPI_API_URL}/assistant`,
          {
            ...toAssistantSettings(agent),
            server: toServer(this.engineWebhookUrl, webhookSecret),
          },
          { headers: this.headers },
        ),
      );
      return data.id;
    } catch (error) {
      throw this.unavailable('an assistant create', error);
    }
  }

  async update(assistantId: string, agent: AgentEntity): Promise<void> {
    await this.patch(
      `assistant/${assistantId}`,
      toAssistantSettings(agent),
      'an assistant update',
    );
  }

  async rotateSecret(
    assistantId: string,
    webhookSecret: string,
  ): Promise<void> {
    await this.patch(
      `assistant/${assistantId}`,
      { server: toServer(this.engineWebhookUrl, webhookSecret) },
      'a secret rotation',
    );
  }

  async delete(assistantId: string): Promise<void> {
    try {
      await firstValueFrom(
        this.http.delete(`${VAPI_API_URL}/assistant/${assistantId}`, {
          headers: this.headers,
        }),
      );
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 404) return;
      throw this.unavailable('an assistant delete', error);
    }
  }

  // No assistant on the number itself: Vapi then asks the number's server
  // which assistant answers each call.
  async routeNumber(vapiPhoneNumberId: string): Promise<void> {
    await this.patch(
      `phone-number/${vapiPhoneNumberId}`,
      {
        assistantId: null,
        server: toServer(this.engineWebhookUrl, this.routingSecret),
      },
      'a number route',
    );
  }

  // The server stays: a call to a detached number still reaches the engine,
  // which has no agent for it and refuses it with a spoken message.
  async detachNumber(vapiPhoneNumberId: string): Promise<void> {
    await this.patch(
      `phone-number/${vapiPhoneNumberId}`,
      { assistantId: null },
      'a number detach',
    );
  }

  private async patch(
    path: string,
    body: object,
    action: string,
  ): Promise<void> {
    try {
      await firstValueFrom(
        this.http.patch(`${VAPI_API_URL}/${path}`, body, {
          headers: this.headers,
        }),
      );
    } catch (error) {
      throw this.unavailable(action, error);
    }
  }

  private get headers() {
    return { Authorization: `Bearer ${this.apiKey}` };
  }

  // A 4xx here means our request or credentials are wrong, so it is worth a
  // log. Vapi's message says which field it rejected; the body we sent holds
  // the prompt and the secret, so it is never logged.
  private unavailable(
    action: string,
    error: unknown,
  ): UpstreamUnavailableError {
    if (isAxiosError<{ message?: unknown }>(error)) {
      const status = error.response?.status;
      if (status !== undefined && status < 500) {
        this.logger.error(
          `Vapi rejected ${action} with ${status}: ${JSON.stringify(error.response?.data?.message ?? '')}`,
        );
      }
    }
    return new UpstreamUnavailableError('Voice platform is unavailable.');
  }
}
