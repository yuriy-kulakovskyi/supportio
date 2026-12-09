// Limits bursts, not totals: a business may still rent any number of numbers.
// Counters live in Redis when REDIS_URL is set (several instances), in memory
// otherwise.
export const RATE_LIMIT_WINDOW_MS = 60_000;

// Throttler names: each guard counts only against its own.
export const IP_THROTTLER = 'ip';
export const BUSINESS_THROTTLER = 'business';

// Every request, before authentication: stops token guessing and Alt Auth spam.
export const IP_LIMIT = 300;

// Every authenticated request of one business.
export const BUSINESS_LIMIT = 120;

// Tighter limits for the routes that call Twilio or spend platform money.
export const SEARCH_NUMBERS_THROTTLE = {
  [BUSINESS_THROTTLER]: { limit: 30, ttl: RATE_LIMIT_WINDOW_MS },
};
export const RENT_NUMBER_THROTTLE = {
  [BUSINESS_THROTTLER]: { limit: 5, ttl: RATE_LIMIT_WINDOW_MS },
};
export const RELEASE_NUMBER_THROTTLE = {
  [BUSINESS_THROTTLER]: { limit: 10, ttl: RATE_LIMIT_WINDOW_MS },
};
