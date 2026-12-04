import { BadRequestException, PipeTransform } from '@nestjs/common';
import { z } from 'zod';

// Checks the shape of client input at the edge; business rules stay in the
// domain value objects so they live in one place.
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const detail = result.error.issues
        .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
        .join('; ');
      throw new BadRequestException(detail);
    }
    return result.data;
  }
}
