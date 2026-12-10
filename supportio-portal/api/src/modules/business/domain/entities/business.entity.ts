import { InvalidBalanceWithdrawalError } from '@modules/business/domain/errors/business.errors';
import { CreditAmount } from '@modules/business/domain/value_objects/credit-amount';
import { BusinessName } from '@modules/business/domain/value_objects/business-name';
import { Email } from '@modules/business/domain/value_objects/email';

// A local snapshot of the Alt Auth user taken at first login, so the portal
// never has to ask Alt Auth for it again. Edits here stay local by design.
export class BusinessEntity {
  constructor(
    // The Alt Auth user_id; it is also the business_id the call engine sees.
    public readonly id: string,
    // Null until the owner completes onboarding: Alt Auth has no business name.
    private businessName: BusinessName | null,
    private readonly businessEmail: Email,
    public readonly createdAt: Date,
    private currentBalance: CreditAmount,
    private suspended = false,
  ) {}

  public static create(id: string, email: string, now: Date): BusinessEntity {
    return new BusinessEntity(
      id,
      null,
      new Email(email),
      now,
      new CreditAmount(0),
    );
  }

  public get name(): string | null {
    return this.businessName?.value ?? null;
  }

  public get email(): string {
    return this.businessEmail.value;
  }

  public get balance(): CreditAmount {
    return this.currentBalance;
  }

  public get isSuspended(): boolean {
    return this.suspended;
  }

  public get isOnboarded(): boolean {
    return this.businessName !== null;
  }

  public withdrawBalance(amount: CreditAmount): void {
    if (amount.value <= 0 || amount.value > this.currentBalance.value) {
      throw new InvalidBalanceWithdrawalError();
    }

    this.currentBalance = new CreditAmount(
      this.currentBalance.value - amount.value,
    );
  }

  public suspend(): void {
    this.suspended = true;
  }

  public restore(): void {
    this.suspended = false;
  }

  public rename(newName: string): void {
    this.businessName = new BusinessName(newName);
  }
}
