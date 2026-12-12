// One pass over every proof: where two builds gave the same output (run-to-run noise removed, lib/outmatch.mjs) but carry
// different verdicts, a worker-loop run (judged by the small live model) takes the verdict of the identical runs the batch
// judge read. Writes the corrected proof to AMP and a new Learning that supersedes the old one; the checker re-decides.
import { migrate, q } from '../lib/store.mjs';
import { pool } from '../lib/db.mjs';
import { put, proofs, sync } from '../lib/proofs.mjs';
import { matchVerdict } from '../lib/outmatch.mjs';
import { writeLearning, decide } from '../lib/curator.mjs';
await migrate();
const fixed = [];
await sync(q);
const ps = Object.values(proofs);
for (const p0 of ps) {
  for (const [r, x] of Object.entries(p0.runs || {})) {
    if (!String(x.batch || '').startsWith('queue/') || !['BUG', 'OK'].includes(x.verdict)) continue;
    const m = matchVerdict(p0.runs, x.excerpt, r); if (!m || m.verdict === x.verdict) continue;
    const p = JSON.parse(JSON.stringify(p0));
    p.runs[r] = { ...x, verdict: m.verdict, judge: { model: 'output match (no model)', why: 'same output as on ' + m.same_as.join(', ') + '; first judged ' + x.verdict + ' by ' + (x.judge?.model || '?') + ': ' + (x.judge?.why || '') } };
    p.proven = Object.fromEntries(Object.entries(p.runs).filter(([, y]) => ['BUG', 'OK'].includes(y.verdict)).map(([k, y]) => [k, y.verdict]));
    await q('insert into vt_proofs (issue, proof) values ($1,$2) on conflict (issue) do update set proof=excluded.proof, updated_at=now()', [p.issue, p]);
    put(p);
    await q("insert into vt_events (agent, action, issue, detail) values ('checker','rejudged_run',$1,$2)", [p.issue, { release: r, from: x.verdict, to: m.verdict, same_as: m.same_as }]);
    const l = await writeLearning(p);
    fixed.push({ issue: p.issue, release: r, from: x.verdict, to: m.verdict, same_as: m.same_as, learning: l?.memory_id || null, supersedes: l?.supersedes || null });
  }
}
console.log(JSON.stringify(fixed));
await pool.end();
