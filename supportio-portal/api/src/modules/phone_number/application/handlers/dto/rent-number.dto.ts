import { z } from "zod";

export const rentNumberSchema = z.strictObject({
  number: z.string(),
});

export type RentNumberDto = z.infer<
  typeof rentNumberSchema
>;