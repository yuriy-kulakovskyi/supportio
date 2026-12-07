import { AsyncLocalStorage } from 'node:async_hooks';

import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { TransactionRunner } from '@shared/transactions/transaction-runner';

// The open transaction for the current async flow, so repositories find it
// without services and use cases passing it along.
const storage = new AsyncLocalStorage<NodePgDatabase>();

// The connection a repository should use: the open transaction when there is
// one, the plain database otherwise. A transaction has the same query API,
// so it stands in for the database.
export function currentDb(db: NodePgDatabase): NodePgDatabase {
  return storage.getStore() ?? db;
}

export class DrizzleTransactionRunner extends TransactionRunner {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  run<T>(work: () => Promise<T>): Promise<T> {
    // Joining the open transaction keeps one commit for the whole flow;
    // savepoints would let half of it commit on its own.
    if (storage.getStore()) return work();

    return this.db.transaction((tx) =>
      storage.run(tx as unknown as NodePgDatabase, work),
    );
  }
}
