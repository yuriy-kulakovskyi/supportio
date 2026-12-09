import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';

const LEARNED_AT = new Date('2026-12-09T09:00:00Z');
const NOW = new Date('2026-12-09T10:00:00Z');
const LATER = new Date('2026-12-09T11:00:00Z');

const create = () =>
  BottleneckEntity.create(
    {
      id: 'b6d4e1f2-3a5c-4b7d-9e8f-1a2b3c4d5e6f',
      businessId: 'usr_1',
      agentId: 'agent_1',
      callId: 'call_1',
      problem: 'Caller wants to move a booked cleaning.',
      resolution: 'Rebooked to a free Friday slot.',
      learnedAt: LEARNED_AT,
    },
    NOW,
  );

describe('BottleneckEntity', () => {
  it("is created visible, keeping the engine's id and content", () => {
    const bottleneck = create();

    expect(bottleneck.id).toBe('b6d4e1f2-3a5c-4b7d-9e8f-1a2b3c4d5e6f');
    expect(bottleneck.agentId).toBe('agent_1');
    expect(bottleneck.callId).toBe('call_1');
    expect(bottleneck.problem).toBe('Caller wants to move a booked cleaning.');
    expect(bottleneck.resolution).toBe('Rebooked to a free Friday slot.');
    expect(bottleneck.learnedAt).toBe(LEARNED_AT);
    expect(bottleneck.createdAt).toBe(NOW);
    expect(bottleneck.deletedAt).toBeNull();
    expect(bottleneck.isDeleted).toBe(false);
  });

  it('is soft deleted', () => {
    const bottleneck = create();

    bottleneck.delete(LATER);

    expect(bottleneck.isDeleted).toBe(true);
    expect(bottleneck.deletedAt).toBe(LATER);
  });

  it('keeps the first deletion date when deleted twice', () => {
    const bottleneck = create();
    bottleneck.delete(NOW);

    bottleneck.delete(LATER);

    expect(bottleneck.deletedAt).toBe(NOW);
  });
});
