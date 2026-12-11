// Prover lessons: what repro agents learned from their failed first attempts, kept in Meko so every prover reads them.
// node scripts/lessons.mjs write FILE   -> each lesson becomes a memory (agent prover-lead), promoted to Collective Memory; logged in AMP
// node scripts/lessons.mjs get OUT      -> reads the promoted lessons back out of Collective Memory into OUT (what a prover puts in its prompt)
import fs from 'node:fs';
import { call } from '../lib/meko.mjs';
import { q, migrate } from '../lib/store.mjs';
import { pool } from '../lib/db.mjs';
import { DP } from '../lib/vt.mjs';
const [cmd, F] = process.argv.slice(2);
await migrate();
await q(`create table if not exists vt_lessons (memory_id uuid primary key, text text not null, from_n int, written_at timestamptz default now(),
  state text not null default 'private', decided_at timestamptz, decided_by text, conversation text)`);
const PREFIX = 'Prover lesson: ';
if (cmd === 'write') {
  const L = JSON.parse(fs.readFileSync(F, 'utf8'));
  const have = new Set((await q('select text from vt_lessons')).rows.map(r => r.text));
  const conv = (await call('conversation_create', { agent_id: 'prover-lead', datapack_id: DP, title: 'prover-lead: lessons from ' + L.n_failures + ' failed first attempts' })).id;
  const ids = [];
  for (const x of L.lessons) {
    const text = PREFIX + x.text;
    if (have.has(text)) continue;
    const r = await call('memory_add', { text, datapack_id: DP, conversation_id: conv, agent_id: 'prover-lead', metadata: JSON.stringify({ kind: 'prover_lesson', from_failures: x.from, source: L.made_from }) });
    const id = r.results?.[0]?.id; if (!id) throw new Error('memory_add: ' + JSON.stringify(r).slice(0, 300));
    await q('insert into vt_lessons (memory_id, text, from_n, conversation) values ($1,$2,$3,$4)', [id, text, x.from, conv]); ids.push(id);
    await q("insert into vt_events (agent, action, memory_id, detail) values ('prover-lead','memory_add',$1,$2)", [id, { kind: 'prover_lesson', conversation: conv }]);
  }
  if (ids.length) {
    const cc = (await call('conversation_create', { agent_id: 'curator', datapack_id: DP, title: 'curator: approve ' + ids.length + ' prover lessons' })).id;
    const r = await call('memory_promote', { datapack_id: DP, conversation_id: cc, memory_ids: ids, agent_id: 'prover-lead' });
    const ok = new Set((r.inserted_ids || []).concat(r.updated_ids || []));
    for (const id of ids) if (ok.has(id)) {
      await q("update vt_lessons set state='promoted', decided_at=now(), decided_by=$2 where memory_id=$1", [id, 'build agent (Claude), read against the failures it came from']);
      await q("insert into vt_events (agent, action, memory_id, detail) values ('curator','memory_promote',$1,$2)", [id, { kind: 'prover_lesson', conversation: cc }]);
    }
    console.log(ids.length, 'lessons written,', ok.size, 'promoted');
  } else console.log('no new lessons');
} else if (cmd === 'get') {
  const conv = (await call('conversation_create', { agent_id: 'prover', datapack_id: DP, title: 'prover: read lessons from Collective Memory' })).id;
  const all = []; let page = 1, pages = 1;
  do { const r = await call('memory_get_all', { datapack_id: DP, conversation_id: conv, promoted: true, page, page_size: 100 }); all.push(...(r.promoted_memories || [])); pages = r.total_pages || 1; page++; } while (page <= pages && page < 20);
  const lessons = all.filter(m => String(m.data).startsWith(PREFIX)).map(m => ({ memory_id: m.id, text: String(m.data).slice(PREFIX.length) }));
  fs.writeFileSync(F, JSON.stringify({ read_from: 'Meko Collective Memory (memory_get_all promoted=true)', datapack: DP, conversation: conv, at: new Date().toISOString(), lessons }, null, 1));
  console.log(lessons.length, 'lessons read from Collective Memory');
}
await pool.end();
