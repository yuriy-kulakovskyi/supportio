import { InvalidCreditAmountError } from '@modules/business/domain/errors/business.errors';

export class CreditAmount {
  constructor(private readonly credits: number) {
    if (!Number.isSafeInteger(credits) || credits < 0) {
      throw new InvalidCreditAmountError();
    }
  }

  public get value(): number {
    return this.credits;
  }
}
