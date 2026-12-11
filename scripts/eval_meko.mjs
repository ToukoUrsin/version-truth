// With/without Meko on the pre-registered test: the pairs the product answered PROVEN.
// With: the answer is read back from the issue's Meko Learning (memory_get_by_id / Collective Memory) and parsed from its text.
// Without: the same model reading the same issue thread, no Learning (the test's baseline column).
// usage: node scripts/eval_meko.mjs eval/hybrid/results.json > eval/meko-with-without.json
import fs from 'node:fs';
import { call } from '../lib/meko.mjs';
import { q, pool } from '../lib/db.mjs';
import { collective, parseLearning } from '../lib/collective.mjs';
const DP = process.env.MEKO_DATAPACK || 'db0206e2-2e7c-47b2-a580-3d0e367c10c6';
const R = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const rows = R.rows.filter(r => r.product_mark === 'PROVEN');
const conv = (await call('conversation_create', { datapack_id: DP, title: 'eval: with/without Meko Learnings', agent_id: 'eval' })).id;
const coll = await collective(DP, conv, { fresh: true });
const cache = {}; const reads = [];
async function learningFor(issue) {
  if (cache[issue]) return cache[issue];
  const { rows: L } = await q("select memory_id, state from vt_learnings where issue=$1 and state<>'rejected' and superseded_by is null order by written_at desc limit 1", [issue]);
  if (!L.length) return (cache[issue] = null);
  const t0 = Date.now(); let text = null, from = null;
  if (L[0].state === 'promoted') { text = coll.find(m => m.id === L[0].memory_id)?.text; from = 'collective'; }
  else { const m = await call('memory_get_by_id', { memory_id: L[0].memory_id, datapack_id: DP, conversation_id: conv }); text = m?.memory || m?.data || m?.text || null; from = 'private'; }
  reads.push(Date.now() - t0);
  return (cache[issue] = text ? { memory_id: L[0].memory_id, from, ...parseLearning(text) } : null);
}
const out = [];
for (const r of rows) {
  const l = await learningFor(r.issue);
  const v = l?.proven?.[r.release];
  const withAns = v === 'BUG' ? 'present' : v === 'OK' ? 'absent' : 'none';
  out.push({ issue: r.issue, release: r.release, label: r.label, with_meko: withAns, without_meko: r.baseline, memory_id: l?.memory_id || null, read_from: l?.from || null });
}
const acc = k => out.filter(o => o[k] === o.label).length;
const res = { what: 'Pairs the product answered PROVEN in the pre-registered test (eval/hybrid). with_meko = verdict parsed from the Meko Learning read back live; without_meko = same model, same thread, no Learning.',
  run_at: new Date().toISOString(), n_pairs: out.length, n_issues: new Set(out.map(o => o.issue)).size,
  with_meko: { correct: acc('with_meko'), accuracy: acc('with_meko') / out.length, model_tokens: 0, unanswered: out.filter(o => o.with_meko === 'none').length },
  without_meko: { correct: acc('without_meko'), accuracy: acc('without_meko') / out.length },
  meko_read_ms_median: reads.sort((a, b) => a - b)[Math.floor(reads.length / 2)] || null, meko_conversation: conv, rows: out };
console.log(JSON.stringify(res, null, 1));
await pool.end();
