// Writing Learnings (prover agent) and deciding them (a human on the curator page).
import { call } from './meko.mjs';
import { q, migrate } from './store.mjs';
import { learningText, learningMeta } from './learning.mjs';
import { forget } from './collective.mjs';
import { get } from './proofs.mjs';
import { DP } from './vt.mjs';
import { notBug } from './scope.mjs';

// prover: one private memory per issue; run logs go to a Meko artifact; a changed proof supersedes, never edits
export async function writeLearning(p, { conv, agent = 'prover' } = {}) {
  await migrate();
  const cur = (await q('select * from vt_learnings where issue=$1 and superseded_by is null and state <> $2 order by written_at desc limit 1', [p.issue, 'rejected'])).rows[0];
  if (cur && JSON.stringify(sortObj(cur.proven)) === JSON.stringify(sortObj(p.proven))) return { skipped: true, memory_id: cur.memory_id };
  conv ||= (await call('conversation_create', { agent_id: agent, datapack_id: DP, title: 'prover: #' + p.issue })).id;
  const log = Object.entries(p.runs).map(([r, x]) => '=== release ' + r + ' -> ' + x.verdict + ' (' + (x.secs ?? '?') + ' s) ===\n' + x.excerpt).join('\n\n');
  const art = await call('artifact_put', { datapack_id: DP, conversation_id: conv, agent_id: agent, filename: 'runs-' + p.issue + '.txt', content_type: 'text/plain',
    content_base64: Buffer.from('yugabyte-db #' + p.issue + ' ' + p.title + '\n\n--- script ---\n' + p.script + '\n\n' + log).toString('base64') });
  const text = learningText(p);
  const meta = learningMeta(p, { artifact_id: art.artifact_id, supersedes: cur?.memory_id || null });
  const r = await call('memory_add', { text, datapack_id: DP, conversation_id: conv, agent_id: agent, metadata: JSON.stringify(meta) });
  const id = r.results?.[0]?.id;
  if (!id) throw new Error('memory_add returned no id: ' + JSON.stringify(r).slice(0, 300));
  await q('insert into vt_learnings (memory_id, issue, text, proven, runs_ref, supersedes) values ($1,$2,$3,$4,$5,$6)', [id, p.issue, text, p.proven, art.artifact_id, cur?.memory_id || null]);
  if (cur) await q('update vt_learnings set superseded_by=$1 where memory_id=$2', [id, cur.memory_id]);
  await q("insert into vt_events (agent, action, memory_id, issue, detail) values ($1,'memory_add',$2,$3,$4)", [agent, id, p.issue, { artifact_id: art.artifact_id, supersedes: cur?.memory_id || null, conversation: conv }]);
  return { memory_id: id, artifact_id: art.artifact_id, supersedes: cur?.memory_id || null };
}
const sortObj = o => Object.fromEntries(Object.entries(o || {}).sort());

export async function pending() {
  await migrate();
  const r = await q("select l.memory_id, l.issue, l.text, l.proven, l.written_at, l.state, l.decided_at, l.decided_by, l.note, l.supersedes, o.proven as prev_proven, o.written_at as prev_at from vt_learnings l left join vt_learnings o on o.memory_id = l.supersedes where l.superseded_by is null order by (l.state='private') desc, l.written_at desc limit 300");
  return r.rows.filter(x => !notBug(x.issue, get(x.issue)?.labels)).map(x => ({ ...x, title: get(x.issue)?.title || null }));
}

// a human decision: approve = memory_promote into Collective Memory (one-way in Meko); reject = stays private, never answered as proven
export async function decide(memory_id, action, note, by = 'curator') {
  await migrate();
  const l = (await q('select * from vt_learnings where memory_id=$1', [memory_id])).rows[0];
  if (!l) throw Object.assign(new Error('No such Learning.'), { user: true, code: 404 });
  if (l.state !== 'private') throw Object.assign(new Error('Already decided: ' + l.state + '.'), { user: true, code: 409 });
  const nb = action === 'approve' ? notBug(l.issue, get(l.issue)?.labels) : null;
  if (nb) throw Object.assign(new Error(nb.line + ', so its Learning cannot be promoted as a bug proof.'), { user: true, code: 409 });
  const conv = (await call('conversation_create', { agent_id: 'curator', datapack_id: DP, title: 'curator: ' + action + ' #' + l.issue })).id;
  if (action === 'approve') {
    const r = await call('memory_promote', { datapack_id: DP, conversation_id: conv, memory_ids: [memory_id], agent_id: 'prover' });
    if (!(r.inserted_ids || []).concat(r.updated_ids || []).includes(memory_id)) throw new Error('memory_promote did not promote it: ' + JSON.stringify(r).slice(0, 300));
    forget();
  }
  const state = action === 'approve' ? 'promoted' : 'rejected';
  await q('update vt_learnings set state=$1, decided_at=now(), decided_by=$2, note=$3 where memory_id=$4', [state, by, String(note || '').slice(0, 500) || null, memory_id]);
  await q("insert into vt_events (agent, action, memory_id, issue, detail) values ('curator',$1,$2,$3,$4)", [action === 'approve' ? 'memory_promote' : 'reject', memory_id, l.issue, { conversation: conv, note: note || null }]);
  return { memory_id, issue: l.issue, state, conversation: conv };
}
