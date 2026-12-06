import {
  InvalidNumberSearchError,
  UnsupportedCountryError,
} from '@modules/phone_number/domain/errors/phone-number.errors';
import { NumberSearchCriteria } from '@modules/phone_number/domain/value_objects/number-search-criteria';

describe('NumberSearchCriteria', () => {
  it('normalizes the country and applies the default limit', () => {
    const criteria = new NumberSearchCriteria({ country: ' us ' });

    expect(criteria.country).toBe('US');
    expect(criteria.areaCode).toBeNull();
    expect(criteria.contains).toBeNull();
    expect(criteria.limit).toBe(20);
  });

  it('keeps valid optional filters', () => {
    const criteria = new NumberSearchCriteria({
      country: 'CA',
      areaCode: '416',
      contains: '55*1',
      limit: 50,
    });

    expect(criteria.areaCode).toBe('416');
    expect(criteria.contains).toBe('55*1');
    expect(criteria.limit).toBe(50);
  });

  it('treats blank filters as absent', () => {
    const criteria = new NumberSearchCriteria({
      country: 'US',
      areaCode: ' ',
      contains: '',
    });

    expect(criteria.areaCode).toBeNull();
    expect(criteria.contains).toBeNull();
  });

  it('accepts Ukraine with a search pattern', () => {
    const criteria = new NumberSearchCriteria({
      country: 'ua',
      contains: '044',
    });

    expect(criteria.country).toBe('UA');
    expect(criteria.contains).toBe('044');
  });

  it('rejects an area code outside the US and Canada', () => {
    expect(
      () => new NumberSearchCriteria({ country: 'UA', areaCode: '044' }),
    ).toThrow(InvalidNumberSearchError);
  });

  it.each(['GB', 'PL', 'USA', ''])('rejects the country %p', (country) => {
    expect(() => new NumberSearchCriteria({ country })).toThrow(
      UnsupportedCountryError,
    );
  });

  it.each([
    { areaCode: '41' },
    { areaCode: '4155' },
    { areaCode: 'abc' },
    { contains: '5' },
    { contains: '5'.repeat(17) },
    { contains: '55-12' },
    { limit: 0 },
    { limit: 51 },
    { limit: 2.5 },
  ])('rejects the filter %p', (filter) => {
    expect(
      () => new NumberSearchCriteria({ country: 'US', ...filter }),
    ).toThrow(InvalidNumberSearchError);
  });
});
