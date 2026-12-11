import { call, DATAPACK } from '../lib/meko.mjs';
const KEY = process.env.MEKO_API_KEY;
// list tools
let sid=null;
async function rpc(method, params, id=true){ const h={'content-type':'application/json',accept:'application/json, text/event-stream',authorization:'Bearer '+KEY}; if(sid) h['mcp-session-id']=sid; const b={jsonrpc:'2.0',method,params}; if(id) b.id=1; const r=await fetch('https://mcp.mekodata.ai/mcp',{method:'POST',headers:h,body:JSON.stringify(b)}); const s=r.headers.get('mcp-session-id'); if(s) sid=s; const t=await r.text(); if(!id) return; const line=t.trim().startsWith('{')?t:t.split('\n').filter(l=>l.startsWith('data:')).pop().slice(5); return JSON.parse(line); }
await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'p',version:'0'}}); await rpc('notifications/initialized',{},false);
const tl = await rpc('tools/list',{});
const tools = tl.result.tools;
console.log(tools.map(t=>t.name).join(' '));
for (const t of tools.filter(t=>/usage|quota|budget|account|limit|datapack_list|whoami/i.test(t.name+t.description))) console.log('\n##', t.name, t.description.slice(0,300), JSON.stringify(t.inputSchema.properties).slice(0,300));
