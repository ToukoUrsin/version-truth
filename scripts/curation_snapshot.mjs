// Snapshot of who decided what (AMP vt_learnings / vt_lessons) into eval/curation.json, for numbers.json.
import fs from 'node:fs';
import { q, pool } from '../lib/db.mjs';
import { notBug } from '../lib/scope.mjs';
import { get } from '../lib/proofs.mjs';
// Learnings of issues that are not bugs (lib/scope.mjs: feature requests, #29831) are left out, as on the curator page
const all = (await q("select issue, state, decided_by from vt_learnings where superseded_by is null")).rows;
const cur = all.filter(r => !notBug(r.issue, get(r.issue)?.labels));
const by = s => cur.filter(r => r.state === 'promoted' && s(String(r.decided_by || ''))).length;
const L = (await q("select state from vt_lessons")).rows;
const out = { at: new Date().toISOString(), current_learnings: cur.length, not_bug_learnings_left_out: all.length - cur.length,
  promoted: cur.filter(r => r.state === 'promoted').length, promoted_by_checker: by(d => d.startsWith('build agent')),
  promoted_on_curator_page: by(d => d.startsWith('curator')), private_waiting: cur.filter(r => r.state === 'private').length,
  rejected: cur.filter(r => r.state === 'rejected').length, lessons: L.length, lessons_promoted: L.filter(r => r.state === 'promoted').length };
fs.writeFileSync(new URL('../eval/curation.json', import.meta.url), JSON.stringify(out, null, 1)); console.log(out); await pool.end();
