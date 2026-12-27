import { normalizeEthiopianPhone } from '@mafed/shared';
import type { PrismaService } from '../database/prisma.service.js';
import { readSmsStatus } from './sms-state.js';

/** Tells the owner of a new account that the account waits for them. Holds no code and no link; at most one a day. */
export async function queueAccountReadySms(prisma: PrismaService, username: string): Promise<boolean> {
  if ((await readSmsStatus(prisma)).state !== 'ON') return false;
  const user = await prisma.userAccount.findUnique({
    where: { username },
    select: {
      id: true,
      status: true,
      person: { select: { primaryPhone: true } },
    },
  });
  const phone = normalizeEthiopianPhone(user?.person?.primaryPhone);
  if (!user || !phone || !['PendingActivation', 'Invited'].includes(user.status)) return false;
  const { count } = await prisma.smsMessage.createMany({
    data: [
      {
        dedupeKey: `account-ready:${user.id}:${new Date().toISOString().slice(0, 10)}`,
        category: 'Account',
        template: 'ACCOUNT_READY',
        recipientUserId: user.id,
        phone,
        body: `Mafed Academy: Your account is ready. Username: ${username}. On the school website, open Login and choose "Activate with an SMS code".`,
        expiresAt: new Date(Date.now() + 24 * 3_600_000),
      },
    ],
    skipDuplicates: true,
  });
  return count > 0;
}
