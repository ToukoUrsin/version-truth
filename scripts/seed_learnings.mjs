// Prover agent: write one release-scoped verdict memory per proven issue (skips unchanged ones, supersedes changed ones).
// usage: node scripts/seed_learnings.mjs [issue ...]   (no args = all proofs)
import { proofs } from '../lib/proofs.mjs';
import { writeLearning } from '../lib/curator.mjs';
import { pool } from '../lib/db.mjs';
const only = process.argv.slice(2).map(Number);
const list = Object.values(proofs).filter(p => Object.keys(p.proven).length && (!only.length || only.includes(p.issue)));
let added = 0, skipped = 0, failed = 0;
for (const p of list) {
  try { const r = await writeLearning(p); if (r.skipped) skipped++; else { added++; console.log('#' + p.issue, r.memory_id, r.supersedes ? 'supersedes ' + r.supersedes : ''); } }
  catch (e) { failed++; console.log('#' + p.issue, 'FAILED', e.message); if (/free_tier|FREE_TIER/.test(e.message)) break; }
}
console.log({ added, skipped, failed, total: list.length });
await pool.end();
