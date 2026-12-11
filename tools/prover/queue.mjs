// The prover queue in AMP Postgres.
// node queue.mjs pull DIR   -> DIR/jobs.json (queued jobs with an issue number), marks them running
// node queue.mjs done DIR   -> reads DIR/state.json, marks each job done with what the run showed on its release
import fs from 'node:fs';
import { q, pool } from '../../lib/db.mjs';
import { migrate } from '../../lib/store.mjs';
const [cmd, D] = process.argv.slice(2);
await migrate();
if (cmd === 'pull') {
  const r = await q("update vt_queue set state='running' where state='queued' and issue is not null returning id, issue, release");
  fs.mkdirSync(D, { recursive: true }); fs.writeFileSync(D + '/jobs.json', JSON.stringify(r.rows, null, 1));
  console.log(r.rows.length, 'jobs');
} else if (cmd === 'done') {
  const s = JSON.parse(fs.readFileSync(D + '/state.json', 'utf8')), jobs = JSON.parse(fs.readFileSync(D + '/jobs.json', 'utf8'));
  for (const j of jobs) {
    const f = s.final[String(j.issue)];
    const v = f?.verdicts?.[j.release] ?? null;
    await q("update vt_queue set state=$1, done_at=now(), result=$2 where id=$3", [f ? 'done' : 'failed', { verdict: v, ran_as_intended: f?.ran ?? null, why: f?.why ?? null, attempts: f?.attempts ?? null, batch: D.split('/').slice(-2).join('/') }, j.id]);
    console.log('#' + j.id, j.issue, j.release, f ? v : 'no final verdict');
  }
} else if (cmd === 'requeue') {
  const r = await q("update vt_queue set state='queued' where state='running' returning id"); console.log(r.rowCount, 'requeued');
}
await pool.end();
