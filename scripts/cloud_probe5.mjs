import { call, DATAPACK } from '../lib/meko.mjs';
const out = {};
async function t(k,n,a){ try { out[k] = await call(n,a); } catch(e) { out[k] = 'ERR '+e.message; } }
const c = await call('conversation_create', {datapack_id: DATAPACK, title: 'quota probe 5', agent_id: 'probe'});
const cid = c.id || c.conversation_id;
await t('qlog','selflearning_query_log',{datapack_id:DATAPACK, conversation_id:cid, last:'30d'});
const st = await call('selflearning_status',{datapack_id:DATAPACK, conversation_id:cid});
out.status = JSON.stringify(st).slice(0,800);
const todo = st.todos?.[0]?.id;
await t('short','selflearning_shortfalls',{datapack_id:DATAPACK, conversation_id:cid, todo_id: 'add_context'});
const row = (out.qlog.rows||[])[0] || (out.short.rows||out.short.searches||[])[0];
out.row = row;
const lid = row?.log_id || row?.id;
if (lid) await t('verify','selflearning_verify',{datapack_id:DATAPACK, conversation_id:cid, log_id: lid});
for (const k of Object.keys(out)) if (typeof out[k] !== 'string') out[k] = String(JSON.stringify(out[k])).slice(0,1500);
console.log(JSON.stringify(out,null,1));
