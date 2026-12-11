import { ask } from '../lib/vt.mjs';
import { pool } from '../lib/db.mjs';
for (const i of [{ref:'22075',release:'2.20.3.0'},{ref:'99999999',release:'2024.2.2.5'},{ref:'',text:'asdkjh qwe zxc lorem ipsum dolor sit amet blah blah nothing here at all',release:'2024.2.2.5'},{ref:'24819',release:'2024.1.5.0'}]) {
  try { const r = await ask(i, {agent:'answerer'}); console.log(JSON.stringify({o:r.outcome, v:r.verdict, msg:r.message, jr:(r.judge_read||'').slice(0,80), job:r.job})); }
  catch (e) { console.log('ERR', e.message, e.code); }
}
await pool.end(); process.exit(0);