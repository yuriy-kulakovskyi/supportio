import { CallService } from '@modules/call/application/services/call.service';
import { GetCallUseCase } from '@modules/call/application/usecases/get-call.usecase';
import { CallEntity } from '@modules/call/domain/entities/call.entity';
import { CallNotFoundError } from '@modules/call/domain/errors/call.errors';
import { InMemoryCallRepository } from '@modules/call/tests/fakes/in-memory-call.repository';

const ID = '4f8a2c6e-1b3d-4e5f-8a9b-0c1d2e3f4a5b';
const NOW = new Date('2026-12-09T10:00:00Z');

describe('GetCallUseCase', () => {
  let useCase: GetCallUseCase;

  beforeEach(() => {
    const repo = new InMemoryCallRepository();
    repo.rows.set(
      ID,
      CallEntity.create(
        {
          id: ID,
          businessId: 'usr_1',
          agentId: '9e2b7f40-6a1c-4d8e-b3f5-2a7c9d0e1b64',
          vapiCallId: 'vapi-1',
          callerNumber: '+380509998877',
          callerName: null,
          calledAt: NOW,
          startedAt: null,
          endedAt: NOW,
          summary: null,
          transcript: 'AI: Hello',
          transcriptTruncated: false,
        },
        NOW,
      ),
    );
    useCase = new GetCallUseCase(new CallService(repo));
  });

  it("returns the business's call", async () => {
    const call = await useCase.execute({ businessId: 'usr_1', callId: ID });

    expect(call.transcript).toBe('AI: Hello');
  });

  it("hides another business's call", async () => {
    await expect(
      useCase.execute({ businessId: 'usr_2', callId: ID }),
    ).rejects.toThrow(CallNotFoundError);
  });

  it('finds no call for an unknown id', async () => {
    await expect(
      useCase.execute({ businessId: 'usr_1', callId: 'nope' }),
    ).rejects.toThrow(CallNotFoundError);
  });
});
