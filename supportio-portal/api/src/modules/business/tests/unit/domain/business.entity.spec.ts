import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import {
  InvalidBusinessNameError,
  InvalidEmailError,
} from '@modules/business/domain/errors/business.errors';

const NOW = new Date('2026-12-04T10:00:00Z');

describe('BusinessEntity', () => {
  it('is created without a name until onboarding', () => {
    const business = BusinessEntity.create('usr_1', 'owner@acme.com', NOW);

    expect(business.id).toBe('usr_1');
    expect(business.name).toBeNull();
    expect(business.isOnboarded).toBe(false);
    expect(business.createdAt).toBe(NOW);
  });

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
