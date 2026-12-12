import { q } from '../lib/db.mjs';
console.log(JSON.stringify((await q("select id, issue, release, state, at, done_at, result->>'why' why, result->>'claimed_at' claimed from vt_queue order by id desc limit 14")).rows));
console.log(JSON.stringify((await q("select agent, action, at, detail from vt_events where action ilike '%kick%' or agent='worker' order by at desc limit 8")).rows).slice(0,2500));
process.exit(0);