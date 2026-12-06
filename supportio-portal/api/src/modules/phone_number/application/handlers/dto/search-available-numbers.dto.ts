import { z } from 'zod';

// Query strings arrive as text; only `limit` is coerced. Country, area code,
// pattern and limit rules live in NumberSearchCriteria.
export const searchAvailableNumbersSchema = z.strictObject({
  country: z.string(),
  areaCode: z.string().optional(),
  contains: z.string().optional(),
  limit: z.coerce.number().optional(),
});

export type SearchAvailableNumbersDto = z.infer<
  typeof searchAvailableNumbersSchema
>;
