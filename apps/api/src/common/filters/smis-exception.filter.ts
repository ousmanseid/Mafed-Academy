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
    const failed = `This could not be completed. Please try again. If it happens again, report reference ${requestId}.`;
    let message = failed;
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
    } else if (this.isDriverUnavailable(exception)) {
      this.logger.warn(`Database connection lost or busy [${requestId}]: ${(exception as Error).message}`);
      status = HttpStatus.SERVICE_UNAVAILABLE;
      code = ApiErrorCode.ERR_15;
      subCode = 'DATABASE_UNAVAILABLE';
      message = 'Database connection temporarily unavailable or busy. Please check network connectivity and retry.';
    } else if (this.isPrismaError(exception)) {
      const prismaErr = exception as { code?: string; message?: string };
      const sqlState = this.sqlState(exception);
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
      } else if (prismaErr.code === 'P2021' || prismaErr.code === 'P2022' || sqlState === '42P01' || sqlState === '42703') {
        // The database is missing a table/column the application code uses: a migration was not
        // applied to this database. Say so plainly instead of a generic failure.
        this.logger.error(
          `Database schema is behind the application [${requestId}] (${prismaErr.code}): ${prismaErr.message}. ` +
            'Apply pending migrations with `prisma migrate deploy` against this DATABASE_URL.',
        );
        status = HttpStatus.SERVICE_UNAVAILABLE;
        code = ApiErrorCode.ERR_15;
        subCode = 'DATABASE_SCHEMA_OUTDATED';
        message = `This page needs a database update that is not installed yet. No information was changed. Reference ${requestId}.`;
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
      } else if (prismaErr.code === 'P2003' || prismaErr.code === 'P2014' || sqlState === '23503') {
        this.logger.warn(`Reference to a missing or used record [${requestId}]: ${prismaErr.message}`);
        status = HttpStatus.CONFLICT;
        code = ApiErrorCode.ERR_05;
        subCode = 'RELATED_RECORD_CONFLICT';
        message = 'This record is linked to another one that was removed or is still in use. Refresh the page and try again.';
      } else if (sqlState === '23505') {
        this.logger.warn(`Duplicate record [${requestId}]: ${prismaErr.message}`);
        status = HttpStatus.CONFLICT;
        code = ApiErrorCode.ERR_07;
        subCode = 'UNIQUE_CONSTRAINT_VIOLATION';
        message = 'A conflicting record with these unique details already exists.';
      } else if (sqlState === '23502' || sqlState === '23514') {
        this.logger.warn(`Value refused by the database [${requestId}]: ${prismaErr.message}`);
        status = HttpStatus.UNPROCESSABLE_ENTITY;
        code = ApiErrorCode.ERR_09;
        subCode = 'VALUE_NOT_ALLOWED';
        message = 'One of the values is missing or not allowed, so nothing was saved. Check the form and try again.';
      } else if (prismaErr.code === 'P2034' || prismaErr.code === 'P2028' || sqlState === '40001' || sqlState === '40P01') {
        this.logger.warn(`Transaction did not complete [${requestId}]: ${prismaErr.message}`);
        status = HttpStatus.CONFLICT;
        code = ApiErrorCode.ERR_05;
        subCode = 'TRANSACTION_NOT_COMPLETED';
        message = 'Someone else was changing the same records, so nothing was saved. Please try again.';
      } else {
        // SC-13: Log raw database error on server, never return SQL to client
        this.logger.error(`Database error [${requestId}]: ${prismaErr.message}`);
        status = HttpStatus.INTERNAL_SERVER_ERROR;
        code = ApiErrorCode.ERR_15;
        subCode = 'DATABASE_OPERATION_FAILED';
        message = `The database could not complete this. Please try again. If it happens again, report reference ${requestId}.`;
      }
    } else {
      // General unhandled exception (SC-13)
      const err = exception as Error;
      this.logger.error(`Unhandled exception [${requestId}]: ${err?.message}`, err?.stack);
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      code = ApiErrorCode.ERR_15;
      message = failed;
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

  /** PostgreSQL's own error code, for statements Prisma does not translate (raw SQL). */
  private sqlState(err: unknown): string | null {
    const e = err as { code?: string; meta?: { code?: string }; message?: string };
    if (e.code !== 'P2010') return null;
    return e.meta?.code ?? /Code: `(\w{5})`/.exec(e.message ?? '')?.[1] ?? null;
  }

  /** The PostgreSQL driver's own messages for a dropped connection or a pool with none free. */
  private isDriverUnavailable(err: unknown): boolean {
    return /^(Connection terminated|timeout exceeded when trying to connect|Client has encountered a connection error)/i.test(
      String((err as { message?: unknown } | null)?.message ?? ''),
    );
  }

  private isPrismaError(err: unknown): boolean {
    if (typeof err !== 'object' || err === null) return false;
    const name = (err as { name?: string }).name;
    return typeof name === 'string' && name.includes('Prisma');
  }
}
