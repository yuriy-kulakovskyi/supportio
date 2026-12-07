// Runs work in one database transaction. Abstract so the application never
// depends on Drizzle; the implementation lives in `src/drizzle/`.
export abstract class TransactionRunner {
  abstract run<T>(work: () => Promise<T>): Promise<T>;
}
