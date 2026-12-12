// Report-matching test, pre-registered in eval/prereg-match.md. Meko memory_search vs BM25 over the same Learning texts.
import fs from 'node:fs';
import { call, DATAPACK } from '../lib/meko.mjs';
import { q } from '../lib/db.mjs';
import { BM25 } from '../lib/bm25.mjs';
import { learningText } from '../lib/learning.mjs';
import { NOT_BUGS } from '../lib/team.mjs';
const DP = process.env.MEKO_DATAPACK || DATAPACK;
const COMMIT = '0762b425de56083ece083c724431195187059169';
const OUT = 'eval/match'; fs.mkdirSync(OUT + '/notes', { recursive: true });
const proofs = JSON.parse(fs.readFileSync('data/proofs.json', 'utf8')).proofs;
const cur = (await q("select distinct issue from vt_learnings where superseded_by is null and state <> 'rejected'")).rows.map(r => +r.issue);
const learned = new Set(cur.filter(n => proofs[n] && Object.keys(proofs[n].proven).length && !NOT_BUGS.has(n)));
const cases = fs.readFileSync('eval/cases.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
const notes = {};
async function noteLines(f) {
  if (notes[f]) return notes[f];
  const p = OUT + '/notes/' + f.replace(/\//g, '__');
  if (!fs.existsSync(p)) { const r = await fetch('https://raw.githubusercontent.com/yugabyte/yugabyte-db/' + COMMIT + '/' + f); if (!r.ok) throw new Error('notes ' + r.status + ' ' + f); fs.writeFileSync(p, await r.text()); }
  return (notes[f] = fs.readFileSync(p, 'utf8').split('\n'));
}
const queries = [], dropped = [];
for (const n of [...learned].sort((a, b) => a - b)) {
  const c = cases.find(x => x.issue === n); if (!c) { dropped.push({ n, why: 'no release-note case' }); continue; }
  const m = c.source.match(/^(\S+):(\d+)/); const line = (await noteLines(m[1]))[+m[2] - 1] || '';
  const tags = line.match(/\{\{<\s*issue\s+\d+\s*>\}\}/g) || [];
  if (tags.length > 1) { dropped.push({ n, why: 'line lists ' + tags.length + ' issues' }); continue; }
  const text = line.replace(/\{\{[<%][^}]*[>%]\}\}/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' ').replace(/#?\b\d{4,}\b/g, ' ').replace(/^[\s*-]+/, '').replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim();
  if (text.length < 25) { dropped.push({ n, why: 'under 25 chars' }); continue; }
  queries.push({ n, text, source: m[1] + ':' + m[2] });
}
const bm = new BM25([...learned].map(n => ({ n, text: learningText(proofs[n]) })));
const issueOf = m => { const b = String(m.memory || m.chunk_text || m.content || m.text || ''); let md = m.metadata; if (typeof md === 'string') { try { md = JSON.parse(md); } catch { md = {}; } } return +(md?.issue || (b.match(/yugabyte-db #(\d+)/) || [])[1]) || null; };
const distinct = (arr, k) => { const o = []; for (const x of arr) if (x && !o.includes(x)) { o.push(x); if (o.length === k) break; } return o; };
const conv = (await call('conversation_create', { agent_id: 'match-test', datapack_id: DP, title: 'report-matching test (eval/prereg-match.md)' })).id;
const rows = [];
for (const Q of queries) {
  let A = [], KB = [], err = null; const t0 = Date.now();
  try { const r = await call('memory_search', { query: Q.text.slice(0, 900), datapack_id: DP, conversation_id: conv, limit: 10 }); A = distinct((r.results || []).map(issueOf), 5); } catch (e) { err = String(e.message).slice(0, 300); }
  const ms = Date.now() - t0;
  try { const r = await call('knowledgebase_search', { query: Q.text.slice(0, 900), datapack_id: DP, conversation_id: conv, limit: 5 }); KB = distinct((r.results || []).map(issueOf), 5); } catch (e) { err = (err ? err + ' | ' : '') + String(e.message).slice(0, 300); }
  const B = distinct(bm.search(Q.text, { k: 20 }).map(h => h.n), 5);
  const C = distinct([...A, ...KB, ...B], 10);
  const row = { issue: Q.n, query: Q.text, source: Q.source, meko: A, kb: KB, keyword: B, product: C, meko_ms: ms, error: err,
    hit5_meko: A.includes(Q.n), hit5_keyword: B.includes(Q.n), hit1_meko: A[0] === Q.n, hit1_keyword: B[0] === Q.n, hit10_product: C.includes(Q.n) };
  rows.push(row); fs.appendFileSync(OUT + '/rows.jsonl', JSON.stringify(row) + '\n');
}
// paired bootstrap on hit@5 difference
let s = 7; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
const d = rows.map(r => (+r.hit5_meko) - (+r.hit5_keyword)); const diffs = [];
for (let i = 0; i < 10000; i++) { let t = 0; for (let j = 0; j < d.length; j++) t += d[Math.floor(rnd() * d.length)]; diffs.push(t / d.length * 100); }
diffs.sort((a, b) => a - b);
const cnt = k => rows.filter(r => r[k]).length, N = rows.length;
const res = { what: 'eval/prereg-match.md', run_at: new Date().toISOString(), conversation: conv, n: N, learned_issues: learned.size, dropped: dropped.length, dropped_why: dropped,
  hit5_meko: cnt('hit5_meko'), hit5_keyword: cnt('hit5_keyword'), hit1_meko: cnt('hit1_meko'), hit1_keyword: cnt('hit1_keyword'), hit10_product: cnt('hit10_product'),
  diff_pts: +((cnt('hit5_meko') - cnt('hit5_keyword')) / N * 100).toFixed(1), ci: [+diffs[249].toFixed(1), +diffs[9749].toFixed(1)],
  meko_errors: rows.filter(r => r.error).length, meko_ms_median: rows.map(r => r.meko_ms).sort((a, b) => a - b)[Math.floor(N / 2)] };
fs.writeFileSync(OUT + '/result.json', JSON.stringify(res, null, 1));
console.log(JSON.stringify({ ...res, dropped_why: undefined }));
process.exit(0);
