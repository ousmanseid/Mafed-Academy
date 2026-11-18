#!/usr/bin/env node
/**
 * MAFED Academy SMIS — Migration & Trigger Verification Script
 * Audits all Prisma migration files and native PostgreSQL trigger DDL.
 */

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsDir = resolve(__dirname, '..', 'migrations');

console.log('--- MAFED Academy SMIS Migration & Trigger Audit ---');

if (!existsSync(migrationsDir)) {
  console.error('❌ Migrations directory not found:', migrationsDir);
  process.exit(1);
}

const entries = readdirSync(migrationsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

console.log(`Found ${entries.length} migration(s):`);

const EXPECTED_CONSTRAINTS = [
  { id: 'IC-01', pattern: /trg_ic_01_student_protect/ },
  { id: 'IC-02..04', pattern: /trg_ic_04_link_check/ },
  { id: 'IC-05', pattern: /trg_ic_05_approval_check/ },
  { id: 'IC-06', pattern: /trg_ic_06_immutable_results/ },
  { id: 'IC-07..10', pattern: /trg_ic_10_seat_lock/ },
  { id: 'IC-08..09', pattern: /trg_ic_08_09_alloc_check/ },
  { id: 'IC-11..12', pattern: /chk_ic_11_appointment_dates/ },
  { id: 'IC-13', pattern: /trg_ic_13_receipt_check/ },
  { id: 'IC-14', pattern: /trg_ic_14_audit_immutable/ },
];

let allVerified = true;
let combinedSql = '';

for (const name of entries) {
  const sqlPath = resolve(migrationsDir, name, 'migration.sql');
  if (!existsSync(sqlPath)) {
    console.error(`❌ Missing migration.sql in ${name}`);
    allVerified = false;
    continue;
  }
  const content = readFileSync(sqlPath, 'utf8');
  combinedSql += '\n' + content;
  console.log(`  ✓ [Migration] ${name} (${content.length} bytes)`);
}

console.log('\nVerifying Native Integrity Constraints (IC-01 to IC-14):');
for (const check of EXPECTED_CONSTRAINTS) {
  if (check.pattern.test(combinedSql)) {
    console.log(`  ✅ [${check.id}] Verified in migration SQL`);
  } else {
    console.error(`  ❌ [${check.id}] Missing in migration SQL!`);
    allVerified = false;
  }
}

if (allVerified) {
  console.log('\nAll migration DDL and IC-01..14 integrity triggers verified! 🚀');
  process.exit(0);
} else {
  console.error('\nMigration verification failed.');
  process.exit(1);
}
