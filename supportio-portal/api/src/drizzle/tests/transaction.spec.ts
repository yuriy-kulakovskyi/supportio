import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { currentDb, DrizzleTransactionRunner } from '@drizzle/transaction';

// Stands in for Drizzle: `transaction` hands the callback a distinct tx
// object, so the tests can tell which connection a repository would get.
const fakeDb = () => {
  const tx = { name: 'tx' };
  const db = {
    name: 'db',
    transaction: jest.fn((work: (t: typeof tx) => Promise<unknown>) =>
      work(tx),
    ),
  };
  return {
    db: db as unknown as NodePgDatabase,
    tx,
    transaction: db.transaction,
  };
};

describe('DrizzleTransactionRunner', () => {
  it('gives repositories the transaction inside run, and the db outside', async () => {
    const { db, tx } = fakeDb();
    const runner = new DrizzleTransactionRunner(db);

    const inside = await runner.run(() => Promise.resolve(currentDb(db)));

    expect(inside).toBe(tx);
    expect(currentDb(db)).toBe(db);
  });

  it('keeps the transaction across awaits', async () => {
    const { db, tx } = fakeDb();
    const runner = new DrizzleTransactionRunner(db);

    const inside = await runner.run(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      return currentDb(db);
    });

    expect(inside).toBe(tx);
  });

  it('joins an open transaction instead of opening a second one', async () => {
    const { db, tx, transaction } = fakeDb();
    const runner = new DrizzleTransactionRunner(db);

    const inner = await runner.run(() =>
      runner.run(() => Promise.resolve(currentDb(db))),
    );

    expect(inner).toBe(tx);
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('passes on the result and the error of the work', async () => {
    const { db } = fakeDb();
    const runner = new DrizzleTransactionRunner(db);

    await expect(runner.run(() => Promise.resolve(42))).resolves.toBe(42);
    await expect(
      runner.run(() => Promise.reject(new Error('boom'))),
    ).rejects.toThrow('boom');
  });

  it('keeps two concurrent flows apart', async () => {
    const first = fakeDb();
    const second = fakeDb();

    const [a, b] = await Promise.all([
      new DrizzleTransactionRunner(first.db).run(async () => {
        await new Promise((resolve) => setTimeout(resolve, 2));
        return currentDb(first.db);
      }),
      new DrizzleTransactionRunner(second.db).run(() =>
        Promise.resolve(currentDb(second.db)),
      ),
    ]);

    expect(a).toBe(first.tx);
    expect(b).toBe(second.tx);
  });
});
