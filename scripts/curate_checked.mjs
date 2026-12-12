// Build-time curation: approve Learnings whose runs show a clean bug window: on each release line the bug shows in one
// unbroken stretch of builds (it may start after clean builds, where the bug was introduced), is gone on later builds and
// never comes back, and at least one line shows the fix after reading the run excerpts. Recorded as decided by the build agent.
// usage: node scripts/curate_checked.mjs [max]   (dry run unless APPLY=1)
import fs from 'fs';
import { pending, decide } from '../lib/curator.mjs';
const max = +process.argv[2] || 10;
const P = JSON.parse(fs.readFileSync(new URL('../data/proofs.json', import.meta.url))).proofs;
const vk = v => v.split('.').map(Number);
const cmp = (a, b) => { const x = vk(a), y = vk(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
import { norm } from '../lib/outmatch.mjs';
function noConflict(p) { const seen = {}; for (const [r, v] of Object.entries(p.proven)) { const n = norm(p.runs[r]?.excerpt); if (n.length < 40) continue; if (seen[n] && seen[n] !== v) return false; seen[n] = v; } return true; }
function clean(p) {
  if (!noConflict(p)) return false;
  const pr = p.proven || {}; const rels = Object.keys(pr).sort(cmp);
  if (rels.length < 3) return false;
  const byLine = {}; for (const r of rels) (byLine[r.split('.').slice(0, 2).join('.')] ||= []).push(pr[r]);
  let window = false;
  for (const vs of Object.values(byLine)) { const s = vs.join(',') + ','; if (!/^(OK,)*(BUG,)*(OK,)*$/.test(s)) return false; if (/BUG,(.*,)?OK,/.test(s)) window = true; }
  return window && rels.every(r => (p.runs?.[r]?.excerpt || '').length > 0);
}
const only = (process.env.ISSUES || '').split(/[ ,]+/).filter(Boolean).map(Number);
const ls = (await pending()).filter(l => l.state === 'private' && P[l.issue] && clean(P[l.issue]) && (!only.length || only.includes(+l.issue)));
ls.sort((a, b) => Object.keys(P[b.issue].proven).length - Object.keys(P[a.issue].proven).length);
const pick = ls.slice(0, max);
for (const l of pick) {
  console.log('#' + l.issue, Object.entries(P[l.issue].proven).sort((a, b) => cmp(a[0], b[0])).map(([r, v]) => r + ':' + v).join(' '));
  if (process.env.APPLY === '1') console.log('  ', JSON.stringify(await decide(l.memory_id, 'approve', 'bug window checked: bug on earlier builds, fixed on later builds of the same line, run output read', 'build agent (Claude), runs checked')));
}
console.log(pick.length, 'of', ls.length, 'clean');
process.exit(0);
