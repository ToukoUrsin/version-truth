// How often does the model-free matcher decide, and does it agree with the judge? Leave-one-out over every run on file.
import fs from 'node:fs';
import { matchVerdict } from '../lib/outmatch.mjs';
const P = JSON.parse(fs.readFileSync('data/proofs.json', 'utf8')).proofs;
const st = { batch: { n: 0, decided: 0, agree: 0 }, queue: { n: 0, decided: 0, agree: 0 } }; const dis = [];
for (const p of Object.values(P)) for (const [r, x] of Object.entries(p.runs || {})) {
  if (!['BUG', 'OK'].includes(x.verdict) || !x.excerpt) continue;
  const k = String(x.batch || '').startsWith('queue/') ? 'queue' : 'batch'; st[k].n++;
  const m = matchVerdict(p.runs, x.excerpt, r); if (!m) continue; st[k].decided++;
  if (m.verdict === x.verdict) st[k].agree++; else dis.push({ issue: p.issue, release: r, judged: x.verdict, by: x.judge?.model || x.batch, matcher: m.verdict, same_as: m.same_as });
}
const rejudged = []; for (const p of Object.values(P)) for (const [r, x] of Object.entries(p.runs || {})) if (/first judged/.test(x.judge?.why || '')) rejudged.push({ issue: p.issue, release: r, now: x.verdict, why: x.judge.why });
const res = { what: 'leave-one-out: a run gets the verdict of builds with the same output (lib/outmatch.mjs), compared with its judged verdict', batch_runs: st.batch.n, batch_decided: st.batch.decided, batch_agree: st.batch.agree, loop_runs: st.queue.n, loop_decided: st.queue.decided, loop_agree: st.queue.agree, disagreements_now: dis.length, rejudged };
fs.writeFileSync('eval/outmatch.json', JSON.stringify(res, null, 1));
console.log(JSON.stringify(st)); console.log(JSON.stringify(dis, null, 0));
