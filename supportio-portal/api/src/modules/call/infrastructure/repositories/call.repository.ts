import { CallEntity } from '@modules/call/domain/entities/call.entity';
import { CallPageQuery } from '@modules/call/domain/interfaces/call.interface';

export abstract class CallRepository {
  // Stores the call unless one with its id is stored already; false then.
  // A redelivered call changes nothing.
  abstract insertNew(call: CallEntity): Promise<boolean>;

  // Scoped to the business, so another business's call is simply not found.
  abstract findById(id: string, businessId: string): Promise<CallEntity | null>;

  // Up to query.limit calls matching every filter given, newest calledAt
  // first (ties by id).
  abstract findPage(query: CallPageQuery): Promise<CallEntity[]>;
}
