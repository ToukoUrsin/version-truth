import { call, DATAPACK } from '../lib/meko.mjs';
const out = {};
async function t(n,a){ try { out[n] = JSON.stringify(await call(n,a)).slice(0,1200); } catch(e) { out[n] = 'ERR '+e.message; } }
const c = await call('conversation_create', {datapack_id: DATAPACK, session_id: 'probe-'+Date.now(), title: 'quota probe', agent_id: 'probe'}).catch(e=>({err:e.message}));
out.conv = JSON.stringify(c).slice(0,300);
const cid = c.id || c.conversation_id;
await t('datapack_describe', {datapack_id: DATAPACK, conversation_id: cid});
await t('selflearning_status', {datapack_id: DATAPACK, conversation_id: cid});
await t('selflearning_shortfalls', {datapack_id: DATAPACK, conversation_id: cid});
await t('selflearning_query_log', {datapack_id: DATAPACK, conversation_id: cid, limit: 3});
await t('memory_search', {datapack_id: DATAPACK, conversation_id: cid, query: 'DISTINCT duplicate rows batched nested loop', limit: 2});
await t('context_search', {datapack_id: DATAPACK, conversation_id: cid, query: 'DISTINCT duplicate rows', limit: 1});
await t('amp_core_budget', {conversation_id: cid});
console.log(JSON.stringify(out, null, 1));
