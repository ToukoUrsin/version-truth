// Upsert proofs from data/proofs.json into AMP (vt_proofs) so the live app sees new runs without a redeploy.
// usage: node scripts/push_proofs.mjs [issue ...]
import { proofs } from '../lib/proofs.mjs';
import { migrate, q } from '../lib/store.mjs';
import { pool } from '../lib/db.mjs';
await migrate();
const only = process.argv.slice(2).map(Number);
let k = 0;
for (const p of Object.values(proofs)) { if (only.length && !only.includes(p.issue)) continue; await q('insert into vt_proofs (issue, proof) values ($1,$2) on conflict (issue) do update set proof=excluded.proof, updated_at=now()', [p.issue, p]); k++; }
console.log(k, 'proofs pushed'); await pool.end();
