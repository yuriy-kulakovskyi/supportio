import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import {
  InvalidBalanceWithdrawalError,
  InvalidCreditAmountError,
  InvalidBusinessNameError,
  InvalidEmailError,
} from '@modules/business/domain/errors/business.errors';
import { CreditAmount } from '@modules/business/domain/value_objects/credit-amount';
import { Email } from '@modules/business/domain/value_objects/email';

const NOW = new Date('2026-12-04T10:00:00Z');

describe('BusinessEntity', () => {
  it('is created without a name until onboarding', () => {
    const business = BusinessEntity.create('usr_1', 'owner@acme.com', NOW);

    expect(business.id).toBe('usr_1');
    expect(business.name).toBeNull();
    expect(business.isOnboarded).toBe(false);
    expect(business.balance.value).toBe(0);
    expect(business.isSuspended).toBe(false);
    expect(business.createdAt).toBe(NOW);
  });

  it('can be suspended and restored', () => {
    const business = BusinessEntity.create('usr_1', 'owner@acme.com', NOW);

    business.suspend();
    expect(business.isSuspended).toBe(true);

    business.restore();
    expect(business.isSuspended).toBe(false);
  });

  it('withdraws whole credits from the balance', () => {
    const business = new BusinessEntity(
      'usr_1',
      null,
      new Email('owner@acme.com'),
      NOW,
      new CreditAmount(10),
    );

    business.withdrawBalance(new CreditAmount(4));

    expect(business.balance.value).toBe(6);
  });

  it('rejects a zero withdrawal without changing the balance', () => {
    const business = new BusinessEntity(
      'usr_1',
      null,
      new Email('owner@acme.com'),
      NOW,
      new CreditAmount(10),
    );

    expect(() => business.withdrawBalance(new CreditAmount(0))).toThrow(
      InvalidBalanceWithdrawalError,
    );
    expect(business.balance.value).toBe(10);
  });

  it('rejects an overdraw without changing the balance', () => {
    const business = new BusinessEntity(
      'usr_1',
      null,
      new Email('owner@acme.com'),
      NOW,
      new CreditAmount(10),
    );

    expect(() => business.withdrawBalance(new CreditAmount(11))).toThrow(
      InvalidBalanceWithdrawalError,
    );
    expect(business.balance.value).toBe(10);
  });

  it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid credit amount %p',
    (amount) => {
      expect(() => new CreditAmount(amount)).toThrow(InvalidCreditAmountError);
    },
  );

  it('normalizes the email so case variants are one account', () => {
    const business = BusinessEntity.create('usr_1', '  Owner@Acme.COM ', NOW);

    expect(business.email).toBe('owner@acme.com');
  });

  it('rejects an invalid or over-long email', () => {
    expect(() => BusinessEntity.create('usr_1', 'not-an-email', NOW)).toThrow(
      InvalidEmailError,
    );
    const tooLong = `${'a'.repeat(250)}@acme.com`;
    expect(() => BusinessEntity.create('usr_1', tooLong, NOW)).toThrow(
      InvalidEmailError,
    );
  });

  it('becomes onboarded once renamed, with the name trimmed', () => {
    const business = BusinessEntity.create('usr_1', 'owner@acme.com', NOW);

    business.rename('  Acme Support ');

    expect(business.name).toBe('Acme Support');
    expect(business.isOnboarded).toBe(true);
  });

  it.each(['a', ' b ', 'x'.repeat(101)])('rejects the name %p', (name) => {
    const business = BusinessEntity.create('usr_1', 'owner@acme.com', NOW);

    expect(() => business.rename(name)).toThrow(InvalidBusinessNameError);
    expect(business.name).toBeNull();
  });
});
