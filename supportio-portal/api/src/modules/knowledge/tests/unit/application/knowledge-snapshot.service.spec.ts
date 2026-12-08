import {
  KNOWLEDGE_SNAPSHOT,
  knowledgeSnapshotMessage,
} from '@modules/knowledge/application/handlers/messages/knowledge-snapshot.message';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { InMemoryKnowledgeSnapshotRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-snapshot.repository';

const at = (second: number) => new Date(Date.UTC(2026, 11, 8, 10, 0, second));

describe('KnowledgeSnapshotService', () => {
  let snapshots: KnowledgeSnapshotService;

  beforeEach(() => {
    snapshots = new KnowledgeSnapshotService(
      new InMemoryKnowledgeSnapshotRepository(),
    );
  });

  describe('request', () => {
    it('creates the business’s row on its first edit', async () => {
      await snapshots.request('usr_1', at(1));

      const row = await snapshots.find('usr_1');
      expect(row?.requestedAt).toEqual(at(1));
      expect(row?.createdAt).toEqual(at(1));
      expect(row?.lastSnapshotAt).toBeNull();
      expect(row?.lastError).toBeNull();
    });

    it('keeps one row per business and moves requestedAt forward', async () => {
      await snapshots.request('usr_1', at(1));
      await snapshots.request('usr_1', at(3));
      await snapshots.request('usr_2', at(2));

      expect((await snapshots.find('usr_1'))?.requestedAt).toEqual(at(3));
      expect((await snapshots.find('usr_1'))?.createdAt).toEqual(at(1));
      expect((await snapshots.find('usr_2'))?.requestedAt).toEqual(at(2));
    });

    it('never moves requestedAt back', async () => {
      await snapshots.request('usr_1', at(3));
      await snapshots.request('usr_1', at(2));

      expect((await snapshots.find('usr_1'))?.requestedAt).toEqual(at(3));
    });
  });

  it('makes every message but the latest stale', async () => {
    await snapshots.request('usr_1', at(1));
    await snapshots.request('usr_1', at(2));
    const row = await snapshots.find('usr_1');

    expect(row?.isStale(at(1))).toBe(true);
    expect(row?.isStale(at(2))).toBe(false);
  });

  describe('the result', () => {
    beforeEach(() => snapshots.request('usr_1', at(1)));

    it('keeps an error until a snapshot goes out', async () => {
      await snapshots.recordError('usr_1', 'Storage unavailable.');
      expect((await snapshots.find('usr_1'))?.lastError).toBe(
        'Storage unavailable.',
      );

      await snapshots.recordSent('usr_1', at(5));
      const row = await snapshots.find('usr_1');
      expect(row?.lastSnapshotAt).toEqual(at(5));
      expect(row?.lastError).toBeNull();
    });

    it('keeps the last snapshot time through a later error', async () => {
      await snapshots.recordSent('usr_1', at(5));
      await snapshots.recordError('usr_1', 'Storage unavailable.');

      expect((await snapshots.find('usr_1'))?.lastSnapshotAt).toEqual(at(5));
    });

    it('never moves the last snapshot time back', async () => {
      await snapshots.recordSent('usr_1', at(6));
      await snapshots.recordSent('usr_1', at(5));

      expect((await snapshots.find('usr_1'))?.lastSnapshotAt).toEqual(at(6));
    });
  });
});

describe('knowledgeSnapshotMessage', () => {
  it('is a local message for the business that waits 5 seconds', () => {
    expect(knowledgeSnapshotMessage('usr_1', at(1))).toEqual({
      type: KNOWLEDGE_SNAPSHOT,
      payload: { business_id: 'usr_1', requested_at: at(1).toISOString() },
      availableAt: at(6),
    });
  });
});
