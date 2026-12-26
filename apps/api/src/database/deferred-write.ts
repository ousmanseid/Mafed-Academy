import { Prisma } from '@prisma/client';

/** Marks a statement whose result the transaction does not need before it continues (see UtcPipelineClient). */
export const DEFERRED_MARK = '/* deferred */';

/**
 * A write inside a transaction whose row count nobody looks at. It travels with the next statement instead of costing a
 * round trip of its own. The transaction stays all-or-nothing: if the write fails, the next statement or the commit
 * fails with that same error and nothing is saved.
 */
export async function deferredWrite(tx: Prisma.TransactionClient, statement: Prisma.Sql): Promise<void> {
  await tx.$executeRaw(Prisma.sql`${Prisma.raw(DEFERRED_MARK)} ${statement}`);
}
