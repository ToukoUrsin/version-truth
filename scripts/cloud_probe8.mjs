import { call } from '../lib/meko.mjs';
const D='db0206e2-2e7c-47b2-a580-3d0e367c10c6', MID='fae179a6-1724-4831-9d10-1774a09331ae';
const c = await call('conversation_create',{datapack_id:D, title:'remove probe memory', agent_id:'curator'});
try { console.log(JSON.stringify(await call('memory_delete_by_id',{datapack_id:D, conversation_id:c.id, memory_id:MID}))); } catch(e) { console.log('ERR', e.message); }
const r = await call('memory_get_all',{datapack_id:D, conversation_id:c.id, promoted:true});
console.log(r.promoted_memories.map(m=>m.id+' '+m.data.slice(0,50)).join('\n'));
