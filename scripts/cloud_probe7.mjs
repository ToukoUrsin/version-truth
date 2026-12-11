import { call } from '../lib/meko.mjs';
const D='db0206e2-2e7c-47b2-a580-3d0e367c10c6', MID='fae179a6-1724-4831-9d10-1774a09331ae';
const out = {};
async function t(k,n,a){ try { out[k] = await call(n,a); } catch(e) { out[k] = 'ERR '+e.message; } return out[k]; }
const c = await call('conversation_create',{datapack_id:D, title:'probe: promote', agent_id:'curator'});
await t('promote','memory_promote',{datapack_id:D, conversation_id:c.id, memory_ids:[MID], agent_id:'prover'});
await new Promise(s=>setTimeout(s,4000));
await t('get','memory_get_by_id',{datapack_id:D, conversation_id:c.id, memory_id:MID});
await t('allp','memory_get_all',{datapack_id:D, conversation_id:c.id, promoted:true});
await t('all','memory_get_all',{datapack_id:D, conversation_id:c.id});
await t('search','memory_search',{datapack_id:D, conversation_id:c.id, query:'24819 fixed release', limit:3});
await t('art','artifact_put',{datapack_id:D, conversation_id:c.id, agent_id:'prover', filename:'probe-run.txt', content_type:'text/plain', content_base64: Buffer.from('probe run log').toString('base64')});
for (const k of Object.keys(out)) out[k] = String(JSON.stringify(out[k])).slice(0,1000);
console.log(JSON.stringify(out,null,1));
