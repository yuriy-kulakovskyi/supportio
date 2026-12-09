import { CallEntity } from '@modules/call/domain/entities/call.entity';

export abstract class CallRepository {
  // Stores the call unless one with its id is stored already; false then.
  // A redelivered call changes nothing.
  abstract insertNew(call: CallEntity): Promise<boolean>;
}
