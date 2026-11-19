import { type ArgumentMetadata, Injectable, Optional, type PipeTransform } from '@nestjs/common';
import type { ZodSchema } from 'zod';
import { Errors } from '@mafed/shared';

/**
 * Global Zod Validation Pipe
 * Enforces:
 * - Fail-fast strict request payload validation (SC-20)
 * - Structured ApiErrorEnvelope with ERR-01 and field-level details
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(@Optional() private readonly schema?: ZodSchema) { }

  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    const targetSchema = this.schema || (metadata.metatype as unknown as { schema?: ZodSchema })?.schema;

    // If no schema provided on instance or metadata, pass value as-is
    if (!targetSchema || typeof targetSchema.safeParse !== 'function') {
      return value;
    }

    const parseResult = targetSchema.safeParse(value);

    if (!parseResult.success) {
      const details = parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
        code: issue.code,
      }));

      throw Errors.validation('Validation failed. Please verify submitted form fields.', details);
    }

    return parseResult.data;
  }
}
