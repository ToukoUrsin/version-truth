// The prover loop's record, for numbers.json: pulls proofs that grew from queued runs back into data/proofs.json and
// writes eval/loop.json (what the worker ran, what the judge said, which Learnings it wrote and the checker promoted).
import fs from 'node:fs';
import { q, pool } from '../lib/db.mjs';
const PF = new URL('../data/proofs.json', import.meta.url);
const D = JSON.parse(fs.readFileSync(PF, 'utf8'));
let pulled = 0;
for (const { issue, proof } of (await q('select issue, proof from vt_proofs')).rows)
  if (Object.values(proof.runs || {}).some(r => String(r.batch || '').startsWith('queue/job-'))) { D.proofs[issue] = proof; pulled++; }
fs.writeFileSync(PF, JSON.stringify(D, null, 1));
const jobs = (await q("select id, at, issue, release, state, done_at, result from vt_queue where state <> 'dropped' order by id")).rows;
const filled = jobs.filter(j => j.state === 'done' && j.result?.judged_by);
const starts = (await q("select at, action, detail from vt_events where agent='prover' and action like 'worker_start%' order by at")).rows;
const mins = filled.filter(j => j.result.claimed_at).map(j => (new Date(j.done_at) - new Date(j.result.claimed_at)) / 60e3).sort((a, b) => a - b);
const cnt = (a, f) => a.reduce((o, x) => (o[f(x)] = (o[f(x)] || 0) + 1, o), {});
const ids = filled.map(j => j.result.learning).filter(Boolean);
const lstate = Object.fromEntries((await q('select memory_id::text id, state, superseded_by from vt_learnings where memory_id::text = any($1)', [ids])).rows.map(r => [r.id, r]));
const settled = filled.filter(j => ['BUG', 'OK'].includes(j.result.verdict));
const now = new Date();
const out = { at: now.toISOString(), at_text: now.toISOString().slice(0, 16).replace('T', ' ') + ' UTC', worker: 'tools/worker/run.sh in a Kaggle CPU notebook started by lib/worker.mjs',
  worker_starts: starts.filter(s => s.action === 'worker_start').length, worker_start_failures: starts.filter(s => s.action !== 'worker_start').length,
  first_worker_start: starts[0]?.at || null,
  jobs_run_by_worker: filled.length, verdicts: cnt(filled, j => j.result.verdict),
  settled: settled.length, learnings_written: filled.filter(j => j.result.learning).length,
  promoted_by_checker: filled.filter(j => j.result.approved).length,
  learnings_promoted_now: ids.filter(id => lstate[id]?.state === 'promoted').length,
  could_not_run: cnt(jobs.filter(j => ['failed', 'cannot'].includes(j.state)), j => j.state + ': ' + String(j.result?.why || '').replace(/^HARNESS: release \S+ /, 'release ').trim()),
  still_queued: jobs.filter(j => j.state === 'queued').length, running: jobs.filter(j => j.state === 'running').length,
  claim_to_result_minutes_median: mins.length ? Math.round(mins[Math.floor(mins.length / 2)] * 10) / 10 : null,
  proofs_pulled_back: pulled,
  runs: filled.map(j => ({ job: +j.id, issue: j.issue, release: j.release, verdict: j.result.verdict, secs: j.result.secs, learning: j.result.learning, approved: j.result.approved })) };
fs.writeFileSync(new URL('../eval/loop.json', import.meta.url), JSON.stringify(out, null, 1)); console.log(JSON.stringify(out).slice(0, 1500)); await pool.end();
