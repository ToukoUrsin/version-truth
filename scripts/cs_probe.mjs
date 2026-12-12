import { call } from '../lib/meko.mjs';
const D = process.env.MEKO_DATAPACK; const c = await call('conversation_create', { datapack_id: D, agent_id: 'probe', title: 'quota probe' });
try { const r = await call('context_search', { datapack_id: D, conversation_id: c.id, query: 'relcache reference leak expression index', limit: 2, agent_id: 'probe' }); console.log('OK', JSON.stringify(r).slice(0, 300)); } catch (e) { console.log('ERR', e.message.slice(0, 400)); }
try { console.log('status', JSON.stringify(await call('selflearning_status', { datapack_id: D, conversation_id: c.id })).slice(0, 400)); } catch (e) { console.log('ERR2', e.message.slice(0, 300)); }
process.exit(0);