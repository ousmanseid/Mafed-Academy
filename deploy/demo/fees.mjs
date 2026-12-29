// School fees and bills for the demo's made-up students. Runs inside the demo's API (deploy/demo/demo.sh). Only once.
import { seedFees } from './seed.mjs';
import { billEnrollmentFeesTx } from '/app/apps/api/dist/finance/enrollment-billing.js';

const url = process.env.DATABASE_URL ?? '';
if (!url.includes('@demo-db:5432/')) throw new Error('This is not the demo database. Nothing was changed.');
const bills = await seedFees(url, billEnrollmentFeesTx);
console.log(bills ? `Made school fees and ${bills} bills` : 'School fees exist already');
process.exit(0);
