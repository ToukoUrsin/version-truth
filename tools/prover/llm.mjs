// usage: node llm.mjs in.jsonl out.jsonl  (in lines: {id, system, prompt}); one process, a few requests in flight
// Any Anthropic-compatible Messages endpoint: ANTHROPIC_BASE_URL (default a local proxy) and LLM_KEY.
// With LLM_BASE_URL set (the app's OpenAI-compatible relay, used by the GitHub Actions prover) it calls /chat/completions instead.
import fs from 'node:fs';
const [inp, outp] = process.argv.slice(2);
const items = fs.readFileSync(inp, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
const KEY = process.env.LLM_KEY || process.env.CLIPROXY_API_KEY; const BASE = process.env.ANTHROPIC_BASE_URL || 'http://127.0.0.1:8317'; const MODEL = process.env.MODEL || 'claude-sonnet-4-6';
async function one(it) {
  for (let a = 0; a < 3; a++) {
    try {
      const t0 = Date.now();
      if (process.env.LLM_BASE_URL) {
        const msgs = [...(it.system ? [{ role: 'system', content: it.system }] : []), { role: 'user', content: it.prompt }];
        const r = await fetch(process.env.LLM_BASE_URL + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + process.env.LLM_API_KEY },
          body: JSON.stringify({ model: process.env.LLM_MODEL || 'gpt-6-luna', max_tokens: 4000, messages: msgs }), signal: AbortSignal.timeout(240000) });
        const j = await r.json();
        if (!r.ok) throw new Error(r.status + ' ' + JSON.stringify(j).slice(0, 300));
        return { id: it.id, text: j.choices?.[0]?.message?.content || '', model: j.model, usage: j.usage, ms: Date.now() - t0, http_attempts: a + 1 };
      }
      const r = await fetch(BASE + '/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': KEY, authorization: 'Bearer ' + KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: MODEL, max_tokens: 4000, temperature: 0, ...(it.system ? { system: it.system } : {}), messages: [{ role: 'user', content: it.prompt }] }), signal: AbortSignal.timeout(240000) });
      const j = await r.json();
      if (!r.ok) throw new Error(r.status + ' ' + JSON.stringify(j).slice(0, 300));
      const text = (j.content || []).map(c => c.text || '').join('');
      return { id: it.id, text, model: j.model, usage: j.usage, ms: Date.now() - t0, http_attempts: a + 1 };
    } catch (e) { if (a === 2) return { id: it.id, error: String(e.message || e) }; await new Promise(s => setTimeout(s, 5000 * (a + 1))); }
  }
}
let i = 0; const out = [];
await Promise.all(Array.from({ length: +(process.env.LLM_PARALLEL || 3) }, async () => { while (i < items.length) { const k = i++; const r = await one(items[k]); out.push(r); fs.appendFileSync(outp, JSON.stringify(r) + '\n'); } }));
console.log('done', out.length, 'errors', out.filter(r => r.error).length);
