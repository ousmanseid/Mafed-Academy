import type { Prisma } from '@prisma/client';
import { ActorCode } from '@mafed/shared';
import type { PrismaService } from '../database/prisma.service.js';

/**
 * The Director's own standing permission: transcripts and certificates that the Registrar issues carry the Director's
 * signature at once. Only the Director gives it, for their own signature, and can take it back at any time.
 */
export const AUTO_SIGN_KEY = 'signatures.director_auto_sign';

/** The Director whose signature goes on now, or null. Setting it for someone else, by any route, has no effect. */
export async function autoSigningDirector(db: PrismaService | Prisma.TransactionClient): Promise<string | null> {
  const row = await db.systemConfig.findUnique({ where: { key: AUTO_SIGN_KEY }, select: { valueJson: true, updatedByUserId: true } });
  const userId = (row?.valueJson as { userId?: string } | null)?.userId;
  if (!userId || userId !== row!.updatedByUserId) return null;
  const director = await db.userAccount.findFirst({
    where: {
      id: userId,
      status: 'Active',
      userRoles: { some: { revokedAt: null, role: { code: ActorCode.ACT_03 } } },
      signatures: { some: { replacedAt: null, removedAt: null } },
    },
    select: { id: true },
  });
  return director?.id ?? null;
}
