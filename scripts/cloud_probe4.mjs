import { call, DATAPACK } from '../lib/meko.mjs';
const out = {};
async function t(k,n,a){ try { out[k] = JSON.stringify(await call(n,a)).slice(0,1500); } catch(e) { out[k] = 'ERR '+e.message; } }
const c = await call('conversation_create', {datapack_id: DATAPACK, title: 'quota probe 4', agent_id: 'probe'});
const cid = c.id || c.conversation_id;
await t('project_list','project_list',{conversation_id:cid});
await t('datapack_list','datapack_list',{conversation_id:cid});
await t('qlog','selflearning_query_log',{datapack_id:DATAPACK, conversation_id:cid});
await t('short','selflearning_shortfalls',{datapack_id:DATAPACK, conversation_id:cid, todo_id: (await call('selflearning_status',{datapack_id:DATAPACK, conversation_id:cid})).todos?.[0]?.id});
console.log(JSON.stringify(out,null,1));
