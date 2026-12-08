import { describe, expect, it, vi } from 'vitest';
import { ArgumentsHost, HttpStatus, NotFoundException } from '@nestjs/common';
import { ApiErrorCode, Errors } from '@mafed/shared';
import { SmisExceptionFilter } from '../../src/common/filters/smis-exception.filter.js';

describe('SmisExceptionFilter (SC-08, SC-13, ERR-01..15)', () => {
  const createMockHost = () => {
    const statusMock = vi.fn().mockReturnThis();
    const jsonMock = vi.fn();
    const response = { status: statusMock, json: jsonMock };
    const request = { headers: { 'x-request-id': 'req_test_123' }, url: '/api/v1/students' };

    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    } as unknown as ArgumentsHost;

    return { host, statusMock, jsonMock };
  };

  it('formats SmisDomainError accurately with envelope and status code', () => {
    const filter = new SmisExceptionFilter();
    const { host, statusMock, jsonMock } = createMockHost();

    const domainError = Errors.separationOfDuties('Self-approval of mark submissions is prohibited.');
    filter.catch(domainError, host);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.FORBIDDEN);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          code: ApiErrorCode.ERR_06,
          message: 'Self-approval of mark submissions is prohibited.',
          subCode: 'SEPARATION_OF_DUTIES_VIOLATION',
          requestId: 'req_test_123',
        }),
      }),
    );
  });

  it('enforces Uniform 404 (SC-08) across any not found scenario', () => {
    const filter = new SmisExceptionFilter();
    const { host, statusMock, jsonMock } = createMockHost();

    filter.catch(new NotFoundException('Specific internal details about missing record'), host);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          code: ApiErrorCode.ERR_04,
          message: 'The requested resource was not found.', // Identical message
        }),
      }),
    );
  });

  it('maps a missing column/table (unapplied migration) to an actionable 503 without leaking SQL', () => {
    const filter = new SmisExceptionFilter();
    for (const code of ['P2021', 'P2022']) {
      const { host, statusMock, jsonMock } = createMockHost();
      const err = Object.assign(new Error('The column `recruitment_application.offer_token_hash` does not exist'), {
        name: 'PrismaClientKnownRequestError',
        code,
      });
      filter.catch(err, host);
      expect(statusMock).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
      const body = jsonMock.mock.calls[0]![0];
      expect(body.error.subCode).toBe('DATABASE_SCHEMA_OUTDATED');
      expect(body.error.message).toMatch(/migration/i);
      expect(JSON.stringify(body)).not.toContain('offer_token_hash');
    }
  });

  it('maps a value-too-long error (P2000) to a 400 naming the column, not a generic 500', () => {
    const filter = new SmisExceptionFilter();
    const { host, statusMock, jsonMock } = createMockHost();
    const err = Object.assign(new Error("The provided value for the column is too long for the column's type. Column: job_title"), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2000',
      meta: { column_name: 'job_title' },
    });
    filter.catch(err, host);
    expect(statusMock).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    const body = jsonMock.mock.calls[0]![0];
    expect(body.error.subCode).toBe('VALUE_TOO_LONG');
    expect(body.error.message).toContain('job_title');
  });

  it('sanitizes unknown system errors to prevent SQL or stack trace leakage (SC-13)', () => {
    const filter = new SmisExceptionFilter();
    const { host, statusMock, jsonMock } = createMockHost();

    const sensitiveError = new Error('SELECT * FROM user_account WHERE password_hash = "secret" FAILED');
    filter.catch(sensitiveError, host);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          code: ApiErrorCode.ERR_15,
          message: 'An unexpected internal error occurred. Please contact IT Support.',
        }),
      }),
    );
    // Ensure no raw SQL in output
    const sentResponse = jsonMock.mock.calls[0][0];
    expect(JSON.stringify(sentResponse)).not.toContain('SELECT * FROM');
  });

  it('sanitizes Prisma P2002 unique constraint errors to clean 409 response', () => {
    const filter = new SmisExceptionFilter();
    const { host, statusMock, jsonMock } = createMockHost();

    const prismaError = {
      name: 'PrismaClientKnownRequestError',
      code: 'P2002',
      message: 'Unique constraint failed on the fields: (`student_code`)',
    };
    filter.catch(prismaError, host);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          code: ApiErrorCode.ERR_07,
          message: 'A conflicting record with these unique details already exists.',
        }),
      }),
    );
  });

  it('captures database trigger constraint violation message (IC-05)', () => {
    const filter = new SmisExceptionFilter();
    const { host, statusMock, jsonMock } = createMockHost();

    const triggerError = {
      name: 'PrismaClientKnownRequestError',
      message: 'Raw query failed: IC-05: Separation of duties violation: approver cannot match submitter',
    };
    filter.catch(triggerError, host);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          code: ApiErrorCode.ERR_09,
          message: 'IC-05: Separation of duties violation: approver cannot match submitter',
        }),
      }),
    );
  });

  it('maps transient Prisma connectivity and pool timeouts (P1001, P2024) cleanly to 503 without host leakage', () => {
    const filter = new SmisExceptionFilter();
    const { host, statusMock, jsonMock } = createMockHost();

    filter.catch(
      {
        name: 'PrismaClientKnownRequestError',
        code: 'P2024',
        message: 'Timed out fetching a new connection from the connection pool (connection limit: 15)',
      },
      host,
    );

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    const sent = jsonMock.mock.calls[0][0];
    expect(sent.error.subCode).toBe('DATABASE_UNAVAILABLE');
    expect(JSON.stringify(sent)).not.toContain('connection_limit');
  });
});
