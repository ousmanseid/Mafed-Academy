const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function run() {
  const users = await prisma.userAccount.findMany({
    include: {
      userRoles: {
        include: { role: true }
      }
    }
  });

  console.log('Total users:', users.length);
  for (const u of users) {
    console.log({
      id: u.id,
      username: u.username,
      email: u.email,
      status: u.status,
      failedLoginCount: u.failedLoginCount,
      lockedUntil: u.lockedUntil,
      roles: u.userRoles.map(ur => ur.role.code + ' (' + ur.role.name + ')')
    });
  }
}

run()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
