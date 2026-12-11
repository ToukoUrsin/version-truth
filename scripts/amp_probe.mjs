import { call, DATAPACK } from '../lib/meko.mjs';
const c = await call('conversation_create',{datapack_id:DATAPACK, title:'amp probe', agent_id:'probe'});
try { console.log(JSON.stringify(await call('amp_compute_list',{cluster_id:'13f7bc1b-bf5d-45de-9e1e-7c6f4cb14bd2', branch_id:'20417844-a70a-40aa-a6d2-e2051ab248de', datapack_id:DATAPACK, conversation_id:c.id})).slice(0,1500)); } catch(e) { console.log('ERR',e.message); }
