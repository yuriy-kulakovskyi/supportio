import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { GetKnowledgeStatusUseCase } from '@modules/knowledge/application/usecases/get-knowledge-status.usecase';
import { InMemoryKnowledgeSnapshotRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-snapshot.repository';

const at = (second: number) => new Date(Date.UTC(2026, 11, 8, 10, 0, second));

describe('GetKnowledgeStatusUseCase', () => {
  let snapshots: InMemoryKnowledgeSnapshotRepository;
  let useCase: GetKnowledgeStatusUseCase;

  beforeEach(() => {
    snapshots = new InMemoryKnowledgeSnapshotRepository();
    useCase = new GetKnowledgeStatusUseCase(
      new KnowledgeSnapshotService(snapshots),
    );
  });

  it('is empty before the business ever edited its knowledge', async () => {
    await expect(useCase.execute('usr_1')).resolves.toEqual({
      lastSnapshotAt: null,
      lastError: null,
      pending: false,
    });
  });

  it('is pending after an edit, until a snapshot goes out', async () => {
    await snapshots.request('usr_1', at(1));
    await expect(useCase.execute('usr_1')).resolves.toEqual({
      lastSnapshotAt: null,
      lastError: null,
      pending: true,
    });

    await snapshots.recordSent('usr_1', at(6));
    await expect(useCase.execute('usr_1')).resolves.toEqual({
      lastSnapshotAt: at(6),
      lastError: null,
      pending: false,
    });
  });

  it('is pending again after a newer edit', async () => {
    await snapshots.request('usr_1', at(1));
    await snapshots.recordSent('usr_1', at(6));
    await snapshots.request('usr_1', at(8));

    expect((await useCase.execute('usr_1')).pending).toBe(true);
  });

  it('shows a failure, keeping the last snapshot the agents still have', async () => {
    await snapshots.request('usr_1', at(1));
    await snapshots.recordSent('usr_1', at(6));
    await snapshots.request('usr_1', at(8));
    await snapshots.recordError('usr_1', 'Sending failed.');

    await expect(useCase.execute('usr_1')).resolves.toEqual({
      lastSnapshotAt: at(6),
      lastError: 'Sending failed.',
      pending: true,
    });
  });

  it('shows only the business’s own status', async () => {
    await snapshots.request('usr_2', at(1));

    expect((await useCase.execute('usr_1')).pending).toBe(false);
  });
});
