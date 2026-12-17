// Questions asked more than once on the live site: what the first answer was, and what a later one was.
import { q } from '../lib/db.mjs';
import { notBug } from '../lib/scope.mjs';
import { get } from '../lib/proofs.mjs';
// feature requests (lib/scope.mjs) are left out: a PROVEN answer for one was never a proof of a bug
const r0 = await q("select issue, release, outcome, at, agent from vt_asks where issue is not null and release is not null order by at");
const r = { rows: r0.rows.filter(x => !notBug(x.issue, get(x.issue)?.labels)) };
const g = {}; for (const x of r.rows) (g[x.issue + '@' + x.release] ||= []).push(x);
const multi = Object.entries(g).filter(([, v]) => v.length > 1);
const flips = multi.filter(([, v]) => v[0].outcome === 'UNPROVEN' && v.slice(1).some(y => y.outcome === 'PROVEN'));
const fs = await import('node:fs');
fs.writeFileSync('eval/asked-again.json', JSON.stringify({ what: 'live asks (vt_asks in AMP) for the same issue and release more than once, feature requests left out; askers are mostly our own testers and reviewers', feature_request_asks_left_out: r0.rows.length - r.rows.length, at: new Date().toISOString(), asks: r.rows.length, pairs: Object.keys(g).length, asked_again: multi.length, first_unproven: multi.filter(([, v]) => v[0].outcome === 'UNPROVEN').length, unproven_then_proven: flips.length, rows: multi.map(([k, v]) => ({ q: k, answers: v.map(y => [y.outcome, new Date(y.at).toISOString()]) })) }, null, 1));
console.log(JSON.stringify({ asks: r.rows.length, pairs: Object.keys(g).length, asked_again: multi.length, unproven_then_proven: flips.length, first_unproven: multi.filter(([, v]) => v[0].outcome === 'UNPROVEN').length, outcomes: [...new Set(r.rows.map(x => x.outcome))], sample: flips.slice(0, 5).map(([k, v]) => k + ' ' + v.map(y => y.outcome + ' ' + new Date(y.at).toISOString().slice(5, 16)).join(' -> ')) }));
process.exit(0);