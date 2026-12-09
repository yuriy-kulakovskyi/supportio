import { CallEntity } from '@modules/call/domain/entities/call.entity';
import { CallRepository } from '@modules/call/infrastructure/repositories/call.repository';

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
}
