import { BottleneckService } from '@modules/bottleneck/application/services/bottleneck.service';
import { DeleteBottleneckUseCase } from '@modules/bottleneck/application/usecases/delete-bottleneck.usecase';
import { GetBottleneckUseCase } from '@modules/bottleneck/application/usecases/get-bottleneck.usecase';
import { ListBottlenecksUseCase } from '@modules/bottleneck/application/usecases/list-bottlenecks.usecase';
import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';
import {
  BottleneckNotFoundError,
  InvalidBottleneckCursorError,
} from '@modules/bottleneck/domain/errors/bottleneck.errors';
import { InMemoryBottleneckRepository } from '@modules/bottleneck/tests/fakes/in-memory-bottleneck.repository';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { InMemoryOutboxRepository } from '@modules/messaging/tests/fakes/in-memory-outbox.repository';
import { TransactionRunner } from '@shared/transactions/transaction-runner';
import { TransactionService } from '@shared/transactions/transaction.service';

const BUSINESS = 'usr_1';
const AGENT_A = 'aaaaaaaa-0000-4000-8000-000000000001';
const AGENT_B = 'bbbbbbbb-0000-4000-8000-000000000002';
const CALL = '4f8a2c6e-1b3d-4e5f-8a9b-0c1d2e3f4a5b';
const NOW = new Date('2026-12-09T12:00:00Z');
const at = (hour: number) => new Date(Date.UTC(2026, 11, 9, hour));

// Runs the work as it is: transactions themselves are checked against Postgres.
class PassThroughRunner extends TransactionRunner {
  run<T>(work: () => Promise<T>): Promise<T> {
    return work();
  }
}

let seq = 0;
const bottleneck = (
  learnedAt: Date,
  overrides: Partial<{
    businessId: string;
    agentId: string;
    problem: string;
  }> = {},
) => {
  seq += 1;
  return BottleneckEntity.create(
    {
      id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
      businessId: overrides.businessId ?? BUSINESS,
      agentId: overrides.agentId ?? AGENT_A,
      callId: CALL,
      problem: overrides.problem ?? 'Caller wants to move a booking.',
      resolution: 'Rebooked to Friday.',
      learnedAt,
    },
    learnedAt,
  );
};

describe('Reviewing resolved cases', () => {
  let repo: InMemoryBottleneckRepository;
  let outbox: InMemoryOutboxRepository;
  let list: ListBottlenecksUseCase;
  let remove: DeleteBottleneckUseCase;
  let get: GetBottleneckUseCase;

  const add = (...entities: BottleneckEntity[]) =>
    entities.forEach((b) => repo.rows.set(b.id, b));
  const ids = (page: { bottlenecks: BottleneckEntity[] }) =>
    page.bottlenecks.map((b) => b.id);
  const listed = (
    query: Partial<Parameters<ListBottlenecksUseCase['execute']>[0]> = {},
  ) => list.execute({ businessId: BUSINESS, ...query });

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    repo = new InMemoryBottleneckRepository();
    outbox = new InMemoryOutboxRepository();
    const service = new BottleneckService(repo);
    list = new ListBottlenecksUseCase(service);
    get = new GetBottleneckUseCase(service);
    remove = new DeleteBottleneckUseCase(
      service,
      new OutboxService(outbox),
      new TransactionService(new PassThroughRunner()),
    );
  });

  afterEach(() => jest.useRealTimers());

  describe('the list', () => {
    it("shows the business's cases newest first, without other businesses'", async () => {
      const old = bottleneck(at(8));
      const recent = bottleneck(at(10));
      add(old, recent, bottleneck(at(9), { businessId: 'usr_2' }));

      expect(ids(await listed())).toEqual([recent.id, old.id]);
    });

    it('hides deleted cases', async () => {
      const kept = bottleneck(at(8));
      const deleted = bottleneck(at(9));
      add(kept, deleted);

      await remove.execute({ businessId: BUSINESS, bottleneckId: deleted.id });

      expect(ids(await listed())).toEqual([kept.id]);
    });

    it('filters by agent', async () => {
      const bs = bottleneck(at(9), { agentId: AGENT_B });
      add(bs, bottleneck(at(10)));

      expect(ids(await listed({ agentId: AGENT_B }))).toEqual([bs.id]);
    });

    it('searches the problem, ignoring case', async () => {
      const refund = bottleneck(at(9), {
        problem: 'Caller asks for a REFUND.',
      });
      add(refund, bottleneck(at(10)));

      expect(ids(await listed({ search: '  refund ' }))).toEqual([refund.id]);
    });

    it('pages through cases learned at the same moment', async () => {
      add(...Array.from({ length: 5 }, () => bottleneck(at(10))));

      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await listed({ limit: 2, cursor });
        seen.push(...ids(page));
        cursor = page.nextCursor ?? undefined;
      } while (cursor);

      expect(new Set(seen).size).toBe(5);
    });

    it('refuses a cursor it did not issue', async () => {
      await expect(listed({ cursor: 'nope' })).rejects.toThrow(
        InvalidBottleneckCursorError,
      );
    });
  });

  describe('one case', () => {
    it("returns the business's case", async () => {
      const b = bottleneck(at(9));
      add(b);

      await expect(
        get.execute({ businessId: BUSINESS, bottleneckId: b.id }),
      ).resolves.toBe(b);
    });

    it('hides a deleted case', async () => {
      const b = bottleneck(at(9));
      add(b);
      await remove.execute({ businessId: BUSINESS, bottleneckId: b.id });

      await expect(
        get.execute({ businessId: BUSINESS, bottleneckId: b.id }),
      ).rejects.toThrow(BottleneckNotFoundError);
    });

    it("hides another business's case and unknown ids", async () => {
      const b = bottleneck(at(9), { businessId: 'usr_2' });
      add(b);

      await expect(
        get.execute({ businessId: BUSINESS, bottleneckId: b.id }),
      ).rejects.toThrow(BottleneckNotFoundError);
      await expect(
        get.execute({ businessId: BUSINESS, bottleneckId: 'nope' }),
      ).rejects.toThrow(BottleneckNotFoundError);
    });
  });

  describe('deleting', () => {
    it('hides the case and tells the engine once', async () => {
      const b = bottleneck(at(9));
      add(b);

      await remove.execute({ businessId: BUSINESS, bottleneckId: b.id });

      expect(b.deletedAt).toEqual(NOW);
      expect(outbox.rows).toHaveLength(1);
      expect(outbox.rows[0].type).toBe('bottleneck.deleted');
      expect(outbox.rows[0].payload).toEqual({
        bottleneck_id: b.id,
        business_id: BUSINESS,
        deleted_at: NOW.toISOString(),
      });
    });

    it('changes nothing when deleted twice, and tells the engine once', async () => {
      const b = bottleneck(at(9));
      add(b);
      await remove.execute({ businessId: BUSINESS, bottleneckId: b.id });
      jest.setSystemTime(new Date('2026-12-09T13:00:00Z'));

      await expect(
        remove.execute({ businessId: BUSINESS, bottleneckId: b.id }),
      ).resolves.toBeUndefined();

      expect(b.deletedAt).toEqual(NOW);
      expect(outbox.rows).toHaveLength(1);
    });

    it("refuses another business's case", async () => {
      const b = bottleneck(at(9), { businessId: 'usr_2' });
      add(b);

      await expect(
        remove.execute({ businessId: BUSINESS, bottleneckId: b.id }),
      ).rejects.toThrow(BottleneckNotFoundError);
      expect(b.isDeleted).toBe(false);
      expect(outbox.rows).toHaveLength(0);
    });
  });
});
