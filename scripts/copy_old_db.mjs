import pg from 'pg';
import { migrate } from '../lib/store.mjs';
import { pool as NEWP } from '../lib/db.mjs';
const OLD = new pg.Pool({host:'ep-ba4111d5.db.mekodata.ai',port:20016,user:'admin',password:process.env.AMP_PG_PASSWORD,database:'postgres',ssl:{rejectUnauthorized:false},max:2});
await migrate();
for (const t of ['vt_learnings','vt_asks','vt_queue','vt_proofs','vt_events']) {
  const { rows } = await OLD.query('select * from '+t);
  let n=0;
  for (const r of rows) {
    const cols = Object.keys(r);
    const vals = cols.map(c => (r[c] && typeof r[c]==='object' && !(r[c] instanceof Date)) ? JSON.stringify(r[c]) : r[c]);
    await NEWP.query('insert into '+t+' ('+cols.join(',')+') values ('+cols.map((_,i)=>'$'+(i+1)).join(',')+') on conflict do nothing', vals); n++;
  }
  // keep serial sequences ahead
  const seq = await NEWP.query("select pg_get_serial_sequence($1,'id') s", [t]).catch(()=>({rows:[{}]}));
  if (seq.rows[0]?.s) await NEWP.query("select setval($1, coalesce((select max(id) from "+t+"),0)+1, false)", [seq.rows[0].s]);
  console.log(t, rows.length, 'copied', n);
}
process.exit(0);