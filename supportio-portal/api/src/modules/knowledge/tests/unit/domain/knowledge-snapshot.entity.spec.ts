import { KnowledgeSnapshotEntity } from '@modules/knowledge/domain/entities/knowledge-snapshot.entity';

const at = (second: number) => new Date(Date.UTC(2026, 11, 8, 10, 0, second));

const snapshot = (
  lastSnapshotAt: Date | null,
  lastError: string | null = null,
  requestedAt = at(8),
) =>
  new KnowledgeSnapshotEntity(
    'usr_1',
    requestedAt,
    lastSnapshotAt,
    lastError,
    at(0),
  );

describe('KnowledgeSnapshotEntity', () => {
  describe('syncStatusOf', () => {
    it('is synced for a document changed before or at the last snapshot', () => {
      expect(snapshot(at(5)).syncStatusOf(at(4))).toBe('synced');
      expect(snapshot(at(5)).syncStatusOf(at(5))).toBe('synced');
    });

    it('is pending for a document changed after it', () => {
      expect(snapshot(at(5)).syncStatusOf(at(6))).toBe('pending');
    });

    it('is pending before any snapshot went out', () => {
      expect(snapshot(null).syncStatusOf(at(1))).toBe('pending');
    });

    it('is failed for a newer document while the latest attempt failed', () => {
      expect(snapshot(at(5), 'Sending failed.').syncStatusOf(at(6))).toBe(
        'failed',
      );
      expect(snapshot(null, 'Sending failed.').syncStatusOf(at(1))).toBe(
        'failed',
      );
    });

    it('keeps an older document synced through a later failure', () => {
      // The agents still have it: the failed snapshot only carried newer edits.
      expect(snapshot(at(5), 'Sending failed.').syncStatusOf(at(4))).toBe(
        'synced',
      );
    });
  });

  describe('isPending', () => {
    it('is pending until a snapshot goes out after the latest edit', () => {
      expect(snapshot(null).isPending).toBe(true);
      expect(snapshot(at(5), null, at(6)).isPending).toBe(true);
      expect(snapshot(at(7), null, at(6)).isPending).toBe(false);
    });
  });
});
