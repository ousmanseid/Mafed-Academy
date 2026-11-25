import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { ActorCode, BootstrapAdminSchema } from '@mafed/shared';

function loadEnvFileIfPresent(filePath: string) {
  if (!existsSync(filePath)) return;
  for (const rawLine of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const eqIdx = line.indexOf('=');
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFileIfPresent(resolve(process.cwd(), '.env'));
loadEnvFileIfPresent(resolve(process.cwd(), '../../.env'));

async function main() {
  const databaseUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('Missing DATABASE_URL or DIRECT_URL in environment.');
    process.exit(1);
  }

  const username = process.env.BOOTSTRAP_ADMIN_USERNAME?.trim();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
  const fullName =
    process.env.BOOTSTRAP_ADMIN_FULL_NAME?.trim() ||
    `${process.env.BOOTSTRAP_ADMIN_FIRST_NAME?.trim() || 'Super'} ${
      process.env.BOOTSTRAP_ADMIN_LAST_NAME?.trim() || 'Administrator'
    }`.trim();
  const phone = process.env.BOOTSTRAP_ADMIN_PHONE?.trim() || undefined;
  const setupToken =
    process.env.BOOTSTRAP_ADMIN_TOKEN?.trim() || 'cli_local_bootstrap_authorization_token';

  if (!username || !password || !email) {
    console.error(
      'Required environment variables: BOOTSTRAP_ADMIN_USERNAME, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD.',
    );
    process.exit(1);
  }

  const parsed = BootstrapAdminSchema.safeParse({
    fullName,
    username,
    email,
    phone,
    password,
    confirmPassword: password,
    bootstrapToken: setupToken,
  });

  if (!parsed.success) {
    console.error('Bootstrap validation failed:', parsed.error.issues[0]?.message);
    process.exit(1);
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: databaseUrl } },
  });

  try {
    const flag = await prisma.systemConfig.findUnique({
      where: { key: 'iam.bootstrap_completed' },
    });
    const superAdminCount = await prisma.userRole.count({
      where: {
        revokedAt: null,
        role: { code: ActorCode.ACT_01 },
        user: { status: { not: 'Archived' } },
      },
    });

    if (flag?.valueJson === true || superAdminCount > 0) {
      console.error(
        'Initial Super Administrator is already provisioned. Bootstrap CLI is permanently locked.',
      );
      process.exit(1);
    }

    const role = await prisma.role.findUnique({ where: { code: ActorCode.ACT_01 } });
    if (!role) {
      console.error('Role ACT-01 missing. Run `pnpm db:seed` first.');
      process.exit(1);
    }

    const passwordHash = await argon2.hash(parsed.data.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    const parts = parsed.data.fullName.split(/\s+/);
    const firstName = parts[0] || 'Super';
    const lastName = parts.slice(1).join(' ') || 'Administrator';
    const cleanEmail = parsed.data.email.toLowerCase();
    const cleanUsername = parsed.data.username.toLowerCase();

    await prisma.$transaction(async (tx) => {
      const person = await tx.person.create({
        data: {
          firstName,
          middleName: '',
          lastName,
          gender: 'UNSPECIFIED',
          primaryPhone: parsed.data.phone || '',
          primaryEmail: cleanEmail,
        },
      });

      const user = await tx.userAccount.create({
        data: {
          personId: person.id,
          username: cleanUsername,
          email: cleanEmail,
          phone: parsed.data.phone ?? null,
          passwordHash,
          status: 'Active',
          mustChangePassword: process.env.BOOTSTRAP_FORCE_ROTATION === 'true',
          activatedAt: new Date(),
          isProtected: true,
          department: 'Executive Governance',
        },
      });

      await tx.userRole.create({
        data: { userId: user.id, roleId: role.id, assignedByUserId: user.id },
      });

      await tx.systemConfig.upsert({
        where: { key: 'iam.bootstrap_completed' },
        update: { valueJson: true, updatedByUserId: user.id },
        create: {
          key: 'iam.bootstrap_completed',
          valueJson: true,
          category: 'Security',
          updatedByUserId: user.id,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          actorRole: ActorCode.ACT_01,
          eventCategory: 'Auth',
          action: 'SUPER_ADMIN_CLI_BOOTSTRAPPED',
          targetEntity: 'UserAccount',
          targetId: user.id,
          afterRedacted: { username: cleanUsername, email: cleanEmail, role: ActorCode.ACT_01 },
        },
      });
    });

    console.log(
      `Primary Super Administrator '${cleanUsername}' provisioned securely in PostgreSQL. Bootstrap locked.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Bootstrap failed:', err);
  process.exit(1);
});
