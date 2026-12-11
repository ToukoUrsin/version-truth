import { call } from '../lib/meko.mjs';
const DP='db0206e2-2e7c-47b2-a580-3d0e367c10c6';
const c = await call('conversation_create',{datapack_id:DP,title:'coll probe',agent_id:'probe'});
for (const conv of ['', c.id]) { const r = await call('memory_get_all',{datapack_id:DP,conversation_id:conv,promoted:true,page:1,page_size:100}); console.log(conv||'(empty)', JSON.stringify(r).slice(0,600)); }