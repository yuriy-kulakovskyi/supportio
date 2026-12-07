import { Global, Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { DrizzleTransactionRunner } from '@drizzle/transaction';
import { TransactionRunner } from '@shared/transactions/transaction-runner';
import { TransactionService } from '@shared/transactions/transaction.service';

// Global: every module's use cases may need a transaction, and there is only
// one database to open it on.
@Global()
@Module({
  providers: [
    {
      provide: TransactionRunner,
      useFactory: () => new DrizzleTransactionRunner(db),
    },
    TransactionService,
  ],
  exports: [TransactionService],
})
export class TransactionsModule {}
