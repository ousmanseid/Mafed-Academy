const { PrismaClient } = require('@prisma/client');
const argon2 = require('argon2');
const prisma = new PrismaClient();

async function run() {
  const newPassword = process.env.NEW_ADMIN_PASSWORD || process.argv[2];

  const admin = await prisma.userAccount.findFirst({
    where: {
      username: 'superadmin',
    },
  });

  if (!admin) {
    console.error('Superadmin user not found in database!');
    process.exit(1);
  }

  const updateData = {
    failedLoginCount: 0,
    lockedUntil: null,
    status: 'Active',
    mustChangePassword: false,
  };

  if (newPassword) {
    if (newPassword.length < 12) {
      console.error('Error: Password must be at least 12 characters.');
      process.exit(1);
    }
    const hash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });
    updateData.passwordHash = hash;
    console.log('Setting new Argon2id password hash for superadmin.');
  }

  await prisma.userAccount.update({
    where: { id: admin.id },
    data: updateData,
  });

  // Revoke any stale sessions
  await prisma.session.deleteMany({
    where: { userId: admin.id },
  });

  console.log('SUCCESS: Superadmin account unlocked successfully!');
  console.log('Username:', admin.username);
  console.log('Email:', admin.email);
  console.log('Status: Active');
  console.log('Failed login count reset to: 0');
  console.log('Lockout cleared: null');
}

run()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
