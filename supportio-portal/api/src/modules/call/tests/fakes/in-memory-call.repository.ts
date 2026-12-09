import { CallEntity } from '@modules/call/domain/entities/call.entity';
import { CallPageQuery } from '@modules/call/domain/interfaces/call.interface';
import { CallRepository } from '@modules/call/infrastructure/repositories/call.repository';

// Same order as Postgres: UUIDs compare like their lowercase hex.
const newestFirst = (a: CallEntity, b: CallEntity) =>
  b.calledAt.getTime() - a.calledAt.getTime() ||
  (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

export class InMemoryCallRepository extends CallRepository {
  readonly rows = new Map<string, CallEntity>();

  // Like ON CONFLICT (id) DO NOTHING, and like the unique index on the Vapi
  // call id.
  insertNew(call: CallEntity): Promise<boolean> {
    if (this.rows.has(call.id)) return Promise.resolve(false);
    const vapiTaken = [...this.rows.values()].some(
      (row) => row.vapiCallId === call.vapiCallId,
    );
    if (vapiTaken) {
      return Promise.reject(
        new Error('duplicate key value violates unique constraint'),
      );
    }
    this.rows.set(call.id, call);
    return Promise.resolve(true);
  }

  findById(id: string, businessId: string): Promise<CallEntity | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row?.businessId === businessId ? row : null);
  }

  findPage(query: CallPageQuery): Promise<CallEntity[]> {
    const { after } = query;
    const matches = (row: CallEntity) =>
      row.businessId === query.businessId &&
      (!query.agentId || row.agentId === query.agentId) &&
      (!query.callerNumber || row.callerNumber.value === query.callerNumber) &&
      (!query.from || row.calledAt >= query.from) &&
      (!query.to || row.calledAt < query.to) &&
      (!after ||
        row.calledAt < after.calledAt ||
        (row.calledAt.getTime() === after.calledAt.getTime() &&
          row.id < after.id));

    const page = [...this.rows.values()]
      .filter(matches)
      .sort(newestFirst)
      .slice(0, query.limit);
    return Promise.resolve(page);
  }
}
