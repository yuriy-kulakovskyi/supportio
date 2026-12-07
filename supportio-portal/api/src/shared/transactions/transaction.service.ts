import { Injectable } from '@nestjs/common';

import { TransactionRunner } from '@shared/transactions/transaction-runner';

@Injectable()
export class TransactionService {
  constructor(private readonly runner: TransactionRunner) {}

  // Every repository call inside `work` joins the same transaction: it
  // commits when `work` resolves and rolls back when it throws. Inside a
  // transaction that is already open, `work` simply joins it.
  run<T>(work: () => Promise<T>): Promise<T> {
    return this.runner.run(work);
  }
}
