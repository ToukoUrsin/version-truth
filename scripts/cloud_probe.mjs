import { call } from '../lib/meko.mjs';
const URL_ = process.env.MEKO_MCP_URL || 'https://mcp.mekodata.ai/mcp';
// list tools
const r = await fetch(URL_, {method:'POST', headers:{'content-type':'application/json',accept:'application/json, text/event-stream',authorization:'Bearer '+process.env.MEKO_API_KEY}, body: JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'probe',version:'0'}}})});
const sid = r.headers.get('mcp-session-id'); await r.text();
await fetch(URL_, {method:'POST', headers:{'content-type':'application/json',accept:'application/json, text/event-stream',authorization:'Bearer '+process.env.MEKO_API_KEY,'mcp-session-id':sid}, body: JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized',params:{}})});
const t = await (await fetch(URL_, {method:'POST', headers:{'content-type':'application/json',accept:'application/json, text/event-stream',authorization:'Bearer '+process.env.MEKO_API_KEY,'mcp-session-id':sid}, body: JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/list',params:{}})})).text();
const line = t.trim().startsWith('{') ? t : t.split('\n').filter(l => l.startsWith('data:')).pop().slice(5);
console.log(JSON.parse(line).result.tools.map(x=>x.name).join(' '));
for (const [n,a] of [['datapack_describe',{datapack_id:'5cc94443-ecfc-46fb-b2af-877299dac617'}],['datapack_metrics',{datapack_id:'5cc94443-ecfc-46fb-b2af-877299dac617'}]]) {
  try { console.log(n, JSON.stringify(await call(n,a)).slice(0,1500)); } catch(e) { console.log(n,'ERR',e.message); }
}
