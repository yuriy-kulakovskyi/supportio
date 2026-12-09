import { Logger } from '@nestjs/common';

import { RecordCallUseCase } from '@modules/call/application/usecases/record-call.usecase';
import { CallRecordedHandler } from '@modules/call/controllers/call-recorded.handler';
import { InboundMessageRegistry } from '@modules/messaging/application/registries/inbound-message.registry';
import { Envelope } from '@modules/messaging/domain/entities/outbox-message.entity';

const EVENT = '7d0b6a52-3c1e-4f7a-9a51-2f0c8e4b9d10';

const envelope = (payload: Record<string, unknown> = {}): Envelope => ({
  event_id: EVENT,
  type: 'call.recorded',
  version: 1,
  occurred_at: '2026-12-09T10:05:14.204+00:00',
  payload: {
    call_id: '4f8a2c6e-1b3d-4e5f-8a9b-0c1d2e3f4a5b',
    vapi_call_id: 'vapi-1',
    agent_external_id: '9e2b7f40-6a1c-4d8e-b3f5-2a7c9d0e1b64',
    vapi_assistant_id: 'asst_1',
    business_id: 'usr_1',
    caller: { number: '+380509998877', name: null },
    started_at: null,
    ended_at: null,
    duration_seconds: null,
    summary: null,
    transcript: null,
    transcript_truncated: false,
    transcript_s3_key: null,
    resolved_cases: [],
    ...payload,
  },
});

describe('CallRecordedHandler', () => {
  let execute: jest.Mock;
  let registry: InboundMessageRegistry;
  let logged: jest.SpyInstance;

  beforeEach(() => {
    execute = jest.fn().mockResolvedValue('recorded');
    registry = new InboundMessageRegistry();
    logged = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    new CallRecordedHandler(registry, {
      execute,
    } as unknown as RecordCallUseCase).onModuleInit();
  });

  afterEach(() => jest.restoreAllMocks());

  const handle = (message: Envelope) =>
    registry.handlerFor('call.recorded')!(message);

  it('hands the contract payload to the use case with the event time', async () => {
    await handle(envelope());

    const [call, occurredAt] = execute.mock.calls[0] as [
      Record<string, unknown>,
      Date,
    ];
    expect(call.call_id).toBe('4f8a2c6e-1b3d-4e5f-8a9b-0c1d2e3f4a5b');
    // Fields the portal doesn't use are dropped, not refused.
    expect(call).not.toHaveProperty('vapi_assistant_id');
    expect(occurredAt).toEqual(new Date('2026-12-09T10:05:14.204Z'));
    expect(logged).not.toHaveBeenCalled();
  });

  it.each([
    ['without a caller', { caller: null }],
    ['without an agent', { agent_external_id: null }],
    [
      'with a case lacking its id',
      { resolved_cases: [{ problem: 'p', resolution: 'r' }] },
    ],
  ])('refuses a payload %s, so it is dead-lettered', async (_, broken) => {
    await expect(handle(envelope(broken))).rejects.toThrow();

    expect(execute).not.toHaveBeenCalled();
  });

  it('logs an outcome other than recorded by event id only', async () => {
    execute.mockResolvedValue('unknown_business');

    await handle(envelope());

    expect(logged).toHaveBeenCalledWith(
      `call.recorded ${EVENT}: unknown_business.`,
    );
  });
});
