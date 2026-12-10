import { DomainError, NotFoundError } from '@shared/errors/domain.error';

export class InvalidBusinessNameError extends DomainError {}

export class InvalidEmailError extends DomainError {}

export class InvalidCreditAmountError extends DomainError {
  constructor() {
    super('Credit amount must be a non-negative whole number.');
  }
}

export class InvalidBalanceWithdrawalError extends DomainError {
  constructor() {
    super(
      'Withdrawal must be a positive whole-credit amount within the balance.',
    );
  }
}

export class BusinessNotFoundError extends NotFoundError {
  constructor() {
    super('Business not found; sync it first.');
  }
}
