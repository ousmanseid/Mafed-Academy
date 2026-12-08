import {
  type ArgumentsHost,
  type ExceptionFilter,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiErrorCode, createErrorEnvelope, SmisDomainError, type ApiErrorDetail } from '@mafed/shared';

/**
 * Global Exception Filter for MAFED Academy SMIS
 * Enforces:
 * - Uniform 404 (SC-08): identical message whether ID does not exist or caller is out-of-scope
 * - Zero SQL / stack trace leakage (SC-13): suppresses DB error details in response
 * - Standardized error envelope (ERR-01..ERR-15)
 */
@Catch()
export class SmisExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(SmisExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const requestId =
      (request.headers['x-request-id'] as string) ||
      `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = ApiErrorCode.ERR_15;
    let message = 'An unexpected internal error occurred. Please contact IT Support.';
    let subCode: string | undefined;
    let details: ApiErrorDetail[] | undefined;

    if (exception instanceof SmisDomainError) {
      status = exception.httpStatus;
      code = exception.code;
      message = exception.message;
      subCode = exception.subCode;
      details = exception.details.length > 0 ? exception.details : undefined;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();

      if (typeof res === 'object' && res !== null) {
        const resObj = res as Record<string, unknown>;
        message = (resObj.message as string) || exception.message;
        if (Array.isArray(resObj.message)) {
          details = (resObj.message as string[]).map((msg) => ({ message: msg }));
          message = 'Validation failed';
        }
      } else {
        message = exception.message;
      }

      code = this.mapHttpStatusToErrorCode(status);
    } else if (this.isPrismaError(exception)) {
      const prismaErr = exception as { code?: string; message?: string };
      // Handle known PostgreSQL / Prisma constraints
      if (prismaErr.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = ApiErrorCode.ERR_07;
        message = 'A conflicting record with these unique details already exists.';
        subCode = 'UNIQUE_CONSTRAINT_VIOLATION';
      } else if (prismaErr.code === 'P2023') {
        // Malformed identifier (e.g. a non-UUID id in a URL): indistinguishable from a missing record.
        status = HttpStatus.NOT_FOUND;
        code = ApiErrorCode.ERR_04;
        message = 'The requested resource was not found.'; // Uniform 404 (SC-08)
      } else if (prismaErr.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = ApiErrorCode.ERR_04;
        message = 'The requested resource was not found.'; // Uniform 404 (SC-08)
      } else if (prismaErr.code === 'P1001' || prismaErr.code === 'P1002' || prismaErr.code === 'P1017') {
        this.logger.warn(`Transient database connectivity failure [${requestId}]: ${prismaErr.message}`);
        status = HttpStatus.SERVICE_UNAVAILABLE;
        code = ApiErrorCode.ERR_15;
        subCode = 'DATABASE_UNAVAILABLE';
        message = 'Database service is temporarily waking up or unreachable. Please retry in a moment.';
      } else if (prismaErr.code === 'P2000') {
        // A value exceeded its column width. Name the column (not the value) so the cause is visible.
        const column =
          (exception as { meta?: { column_name?: string } }).meta?.column_name ||
          (prismaErr.message?.match(/column `?([\w.]+)`?/i)?.[1] ?? '');
        this.logger.warn(`Value too long for column ${column || '(unknown)'} [${requestId}]: ${prismaErr.message}`);
        status = HttpStatus.BAD_REQUEST;
        code = ApiErrorCode.ERR_01;
        subCode = 'VALUE_TOO_LONG';
        message = column
          ? `A value is too long for the field "${column}". Shorten it and retry.`
          : 'A value is too long for one of the fields. Shorten it and retry.';
      } else if (prismaErr.code === 'P2021' || prismaErr.code === 'P2022') {
        // The database is missing a table/column the application code uses: a migration was not
        // applied to this database. Say so plainly instead of a generic failure.
        this.logger.error(
          `Database schema is behind the application [${requestId}] (${prismaErr.code}): ${prismaErr.message}. ` +
            'Apply pending migrations with `prisma migrate deploy` against this DATABASE_URL.',
        );
        status = HttpStatus.SERVICE_UNAVAILABLE;
        code = ApiErrorCode.ERR_15;
        subCode = 'DATABASE_SCHEMA_OUTDATED';
        message =
          'The database schema is out of date for this feature (a migration has not been applied). ' +
          'Ask IT Support to run the pending database migrations, then retry.';
      } else if (typeof prismaErr.message === 'string' && prismaErr.message.includes('IC-')) {
        // Native trigger constraint violation (IC-01..IC-14)
        status = HttpStatus.UNPROCESSABLE_ENTITY;
        code = ApiErrorCode.ERR_09;
        const match = prismaErr.message.match(/IC-\d{2}: [^"\n\r]+/);
        message = match ? match[0] : 'Database integrity constraint violation.';
        subCode = 'INTEGRITY_CONSTRAINT_VIOLATION';
      } else if (
        prismaErr.code === 'P1001' ||
        prismaErr.code === 'P1002' ||
        prismaErr.code === 'P1008' ||
        prismaErr.code === 'P1017' ||
        prismaErr.code === 'P2024' ||
        (typeof (exception as { name?: string }).name === 'string' &&
          (exception as { name?: string }).name === 'PrismaClientInitializationError')
      ) {
        this.logger.warn(`Database connectivity/pool pressure [${requestId}]: ${prismaErr.message}`);
        status = HttpStatus.SERVICE_UNAVAILABLE;
        code = ApiErrorCode.ERR_15;
        subCode = 'DATABASE_UNAVAILABLE';
        message = 'Database connection temporarily unavailable or busy. Please check network connectivity and retry.';
      } else {
        // SC-13: Log raw database error on server, never return SQL to client
        this.logger.error(`Database error [${requestId}]: ${prismaErr.message}`);
        status = HttpStatus.INTERNAL_SERVER_ERROR;
        code = ApiErrorCode.ERR_15;
        message = 'A database operation error occurred. Contact IT Support.';
      }
    } else {
      // General unhandled exception (SC-13)
      const err = exception as Error;
      this.logger.error(`Unhandled exception [${requestId}]: ${err?.message}`, err?.stack);
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      code = ApiErrorCode.ERR_15;
      message = 'An unexpected internal error occurred. Please contact IT Support.';
    }

    // Special rule for uniform 404 (SC-08)
    if (status === HttpStatus.NOT_FOUND) {
      code = ApiErrorCode.ERR_04;
      message = 'The requested resource was not found.';
    }

    const envelope = createErrorEnvelope({
      code,
      message,
      subCode,
      details,
      requestId,
    });

    response.status(status).json(envelope);
  }

  private mapHttpStatusToErrorCode(status: number): ApiErrorCode {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return ApiErrorCode.ERR_01;
      case HttpStatus.UNAUTHORIZED:
        return ApiErrorCode.ERR_02;
      case HttpStatus.FORBIDDEN:
        return ApiErrorCode.ERR_03;
      case HttpStatus.NOT_FOUND:
        return ApiErrorCode.ERR_04;
      case HttpStatus.CONFLICT:
        return ApiErrorCode.ERR_05;
      case HttpStatus.UNPROCESSABLE_ENTITY:
        return ApiErrorCode.ERR_09;
      case HttpStatus.TOO_MANY_REQUESTS:
        return ApiErrorCode.ERR_14;
      default:
        return ApiErrorCode.ERR_15;
    }
  }

  private isPrismaError(err: unknown): boolean {
    if (typeof err !== 'object' || err === null) return false;
    const name = (err as { name?: string }).name;
    return typeof name === 'string' && name.includes('Prisma');
  }
}
