// Countries businesses can rent numbers in. Some (UA) need a Twilio regulatory
// bundle before a number can be bought.
export const SUPPORTED_COUNTRIES = ['US', 'CA', 'UA'] as const;
export type SupportedCountry = (typeof SUPPORTED_COUNTRIES)[number];

// Twilio applies the AreaCode filter only within the North American plan.
export const AREA_CODE_COUNTRIES: readonly SupportedCountry[] = ['US', 'CA'];

export const DEFAULT_SEARCH_LIMIT = 20;
export const MAX_SEARCH_LIMIT = 50;
