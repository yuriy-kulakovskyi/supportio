// The message the call engine sends once a call is over and every field is
// final.
export const CALL_RECORDED = 'call.recorded';

// Calls per page of the business's history.
export const PAGE_SIZE_DEFAULT = 25;
export const PAGE_SIZE_MAX = 100;

// Call ids are UUIDs; anything else can't name one.
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
