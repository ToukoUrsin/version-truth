// one-off (round 6): drop #29831 from the live proof overlay; relabel unsigned curator decisions honestly
import { migrate, q } from '../lib/store.mjs';
import { pool } from '../lib/db.mjs';
await migrate();
console.log('vt_proofs 29831 deleted:', (await q('delete from vt_proofs where issue = 29831')).rowCount);
console.log('relabelled:', (await q("update vt_learnings set decided_by = 'curator page (unsigned, before names were required)' where decided_by = 'curator page (human)'")).rowCount);
console.log((await q("select decided_by, count(*) from vt_learnings where decided_by is not null group by 1")).rows);
await pool.end();
