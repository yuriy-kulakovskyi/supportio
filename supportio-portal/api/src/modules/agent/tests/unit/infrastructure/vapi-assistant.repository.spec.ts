import { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import { AxiosError, AxiosResponse } from 'axios';
import { of, throwError } from 'rxjs';

import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { ENGINE_TOOLS } from '@modules/agent/infrastructure/vapi/engine-tools';
import { VapiAssistantRepository } from '@modules/agent/infrastructure/vapi/vapi-assistant.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

const ENGINE_URL = 'https://engine.test/vapi/webhook';
const AUTH = { headers: { Authorization: 'Bearer vapi-key' } };

const failure = (status?: number, message?: unknown): AxiosError =>
  new AxiosError(
    'request failed',
    undefined,
    undefined,
    undefined,
    status === undefined
      ? undefined
      : ({ status, data: { message }, headers: {} } as AxiosResponse),
  );

const agent = (greeting: string | null = 'Hi, Acme here.') =>
  AgentEntity.create(
    {
      id: 'agent_1',
      businessId: 'usr_1',
      phoneNumberId: 'pn_1',
      name: 'Front desk',
      systemPrompt: 'You answer calls for Acme.',
      description: 'Bookings for Acme',
      greeting,
      voice: 'vapi:Lily',
      language: 'uk',
      maxCallDuration: 300,
    },
    new Date('2026-12-07T10:00:00Z'),
  );

const SETTINGS = {
  name: 'Front desk',
  firstMessage: 'Hi, Acme here.',
  firstMessageMode: 'assistant-speaks-first',
  model: {
    provider: 'groq',
    model: 'openai/gpt-oss-120b',
    temperature: 0.7,
    messages: [{ role: 'system', content: 'You answer calls for Acme.' }],
    tools: ENGINE_TOOLS,
  },
  voice: { provider: 'vapi', voiceId: 'Lily' },
  transcriber: { provider: 'deepgram', model: 'nova-2', language: 'uk' },
  maxDurationSeconds: 300,
  serverMessages: ['tool-calls', 'end-of-call-report'],
  analysisPlan: {
    minMessagesThreshold: 2,
    summaryPrompt:
      "Summarize the call in 2-3 concise bullet points covering the caller's issue and resolution. Return ONLY the results, don't respond like to a human, you are displaying the results to the portal for users to see the call summary",
    structuredDataPrompt:
      "Extract the caller's intent and urgency level from the transcript.",
    structuredDataSchema: {
      type: 'object',
      properties: {
        intent: { type: 'string' },
        urgency: {
          type: 'string',
          enum: ['low', 'medium', 'high'],
        },
      },
      required: ['intent', 'urgency'],
    },
    successEvaluationPrompt:
      "Did the assistant accurately address the caller's main request?",
    successEvaluationRubric: 'PassFail',
  },
};

describe('VapiAssistantRepository', () => {
  let post: jest.Mock;
  let patch: jest.Mock;
  let repository: VapiAssistantRepository;

  beforeEach(() => {
    post = jest.fn();
    patch = jest.fn().mockReturnValue(of({ data: {} }));
    repository = new VapiAssistantRepository(
      { post, patch } as unknown as HttpService,
      'vapi-key',
      ENGINE_URL,
      'routing-secret',
    );
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates the assistant with the settings, the engine tools and the secret', async () => {
    post.mockReturnValue(of({ data: { id: 'asst_1' } }));

    await expect(repository.create(agent(), 'secret-1')).resolves.toBe(
      'asst_1',
    );
    expect(post).toHaveBeenCalledWith(
      'https://api.vapi.ai/assistant',
      {
        ...SETTINGS,
        server: {
          url: ENGINE_URL,
          headers: { 'X-Vapi-Secret': 'secret-1' },
        },
      },
      AUTH,
    );
  });

  it('lets the model open the call when there is no greeting', async () => {
    post.mockReturnValue(of({ data: { id: 'asst_1' } }));

    await repository.create(agent(null), 'secret-1');

    const [, body] = post.mock.calls[0] as [string, Record<string, unknown>];
    expect(body.firstMessage).toBeUndefined();
    expect(body.firstMessageMode).toBe(
      'assistant-speaks-first-with-model-generated-message',
    );
  });

  it('never sends the description to Vapi', async () => {
    post.mockReturnValue(of({ data: { id: 'asst_1' } }));

    await repository.create(agent(), 'secret-1');

    expect(JSON.stringify(post.mock.calls[0])).not.toContain(
      'Bookings for Acme',
    );
  });

  it('updates the settings without touching the secret', async () => {
    await repository.update('asst_1', agent());

    expect(patch).toHaveBeenCalledWith(
      'https://api.vapi.ai/assistant/asst_1',
      SETTINGS,
      AUTH,
    );
  });

  it('rotates the secret on the server only', async () => {
    await repository.rotateSecret('asst_1', 'secret-2');

    expect(patch).toHaveBeenCalledWith(
      'https://api.vapi.ai/assistant/asst_1',
      {
        server: {
          url: ENGINE_URL,
          headers: { 'X-Vapi-Secret': 'secret-2' },
        },
      },
      AUTH,
    );
  });

  it('routes the number through the engine with the routing secret', async () => {
    await repository.routeNumber('vapi_pn_1');

    expect(patch).toHaveBeenCalledWith(
      'https://api.vapi.ai/phone-number/vapi_pn_1',
      {
        assistantId: null,
        server: {
          url: ENGINE_URL,
          headers: { 'X-Vapi-Secret': 'routing-secret' },
        },
      },
      AUTH,
    );
  });

  it('detaches the number', async () => {
    await repository.detachNumber('vapi_pn_1');

    expect(patch).toHaveBeenCalledWith(
      'https://api.vapi.ai/phone-number/vapi_pn_1',
      { assistantId: null },
      AUTH,
    );
  });

  it.each([undefined, 400, 503])(
    'reports Vapi as unavailable when a create fails with %p',
    async (status) => {
      post.mockReturnValue(throwError(() => failure(status)));

      await expect(repository.create(agent(), 'secret-1')).rejects.toThrow(
        UpstreamUnavailableError,
      );
    },
  );

  it('logs what Vapi rejected, but never the secret or the prompt', async () => {
    const logged = jest.spyOn(Logger.prototype, 'error');
    post.mockReturnValue(
      throwError(() => failure(400, ['voice.voiceId must be valid'])),
    );

    await expect(repository.create(agent(), 'secret-1')).rejects.toThrow(
      UpstreamUnavailableError,
    );

    const line = String(logged.mock.calls[0]?.[0]);
    expect(line).toContain('voice.voiceId must be valid');
    expect(line).not.toContain('secret-1');
    expect(line).not.toContain('You answer calls for Acme.');
  });

  it('reports Vapi as unavailable when a patch fails', async () => {
    patch.mockReturnValue(throwError(() => failure(503)));

    await expect(repository.update('asst_1', agent())).rejects.toThrow(
      UpstreamUnavailableError,
    );
  });

  describe('delete', () => {
    let del: jest.Mock;

    beforeEach(() => {
      del = jest.fn().mockReturnValue(of({ data: {} }));
      repository = new VapiAssistantRepository(
        { post, patch, delete: del } as unknown as HttpService,
        'vapi-key',
        ENGINE_URL,
        'routing-secret',
      );
    });

    it('deletes the assistant', async () => {
      await repository.delete('asst_1');

      expect(del).toHaveBeenCalledWith(
        'https://api.vapi.ai/assistant/asst_1',
        AUTH,
      );
    });

    it('counts an assistant that is already gone as deleted', async () => {
      del.mockReturnValue(throwError(() => failure(404)));

      await expect(repository.delete('asst_1')).resolves.toBeUndefined();
    });

    it.each([undefined, 400, 503])(
      'reports Vapi as unavailable when a delete fails with %p',
      async (status) => {
        del.mockReturnValue(throwError(() => failure(status)));

        await expect(repository.delete('asst_1')).rejects.toThrow(
          UpstreamUnavailableError,
        );
      },
    );
  });
});
