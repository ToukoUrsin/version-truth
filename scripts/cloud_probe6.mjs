import { call, DATAPACK } from '../lib/meko.mjs';
const out = {};
async function t(k,n,a){ try { out[k] = await call(n,a); } catch(e) { out[k] = 'ERR '+e.message; } return out[k]; }
const c0 = await call('conversation_create',{datapack_id:DATAPACK, title:'create release-proofs datapack', agent_id:'prover'});
const dp = await t('dp','datapack_create',{conversation_id:c0.id, name:'release-proofs', description:'Release-scoped verdicts for yugabyte-db issues: each one proven by running the reporter SQL on the real YugabyteDB release.'});
const D = dp.datapack_id || dp.id;
const c = await t('conv','conversation_create',{datapack_id:D, title:'probe: first verdict', agent_id:'prover'});
const cid = c.id;
await t('add','memory_add',{datapack_id:D, conversation_id:cid, agent_id:'prover', text:'Verdict for yugabyte-db #24819 (probe): BUG on 2024.1.5.0, OK on 2024.1.6.0 (proven by running the reporter SQL on each release).', metadata: JSON.stringify({issue:24819, kind:'probe'})});
await new Promise(s=>setTimeout(s,5000));
await t('search','memory_search',{datapack_id:D, conversation_id:cid, query:'is 24819 fixed in 2024.1.6', limit:3});
await t('ctx','context_search',{datapack_id:D, conversation_id:cid, query:'is 24819 fixed in 2024.1.6', limit:3});
await t('kb','knowledgebase_search',{datapack_id:D, conversation_id:cid, query:'is 24819 fixed', limit:3});
await t('qlog','selflearning_query_log',{datapack_id:D, conversation_id:cid, last:'1d', band:'all'});
for (const k of Object.keys(out)) out[k] = String(JSON.stringify(out[k])).slice(0,1200);
console.log(JSON.stringify(out,null,1));
