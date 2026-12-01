#!/usr/bin/env node
/**
 * Re-issue a StackLab Pro activation key from a Paddle transaction id.
 *
 * Support flow (docs/zh/ROADMAP.md §5): a buyer who lost the key — or who closed
 * the checkout before `checkout.completed` fired — forwards the Paddle receipt.
 * Check the transaction id in the Paddle dashboard, then run:
 *
 *   node scripts/make-key.mjs txn_01ABC... ctm_9 buyer@example.com
 *   node scripts/make-key.mjs txn_01ABC...            # customer id / email optional
 *   node scripts/make-key.mjs - --at 2026-11-30       # read tx from stdin (no shell history)
 *
 * The key is the licence: STACKLAB-PRO-1-<base64url(JSON {tx, customerId, email, at})>.
 * src/lib/pro.ts parses exactly this shape, so a key made here restores Pro in
 * the browser. Nothing is signed — the Pro check is an honour system (no server).
 */
import { readFileSync } from 'node:fs';

const PREFIX = 'STACKLAB-PRO-1-';

const args = process.argv.slice(2);
let at = new Date().toISOString().slice(0, 10);
const atIdx = args.indexOf('--at');
if (atIdx !== -1) {
  const v = args.splice(atIdx, 2)[1];
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    console.error('--at must be YYYY-MM-DD');
    process.exit(2);
  }
  at = v;
}

let [tx, customerId = '', email = ''] = args.map((a) => a.trim());
if (tx === '-') tx = readFileSync(0, 'utf8').trim();
if (!tx) {
  console.error('Usage: node scripts/make-key.mjs <txn_id> [customer_id] [email] [--at YYYY-MM-DD]');
  process.exit(2);
}
if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error(`"${email}" does not look like an email address`);
  process.exit(2);
}

const licence = { tx, customerId, email, at };
const key = PREFIX + Buffer.from(JSON.stringify(licence), 'utf8').toString('base64url');

console.log('Activation key:');
console.log(key);
console.log('\nLicence record:');
console.log(JSON.stringify(licence, null, 2));