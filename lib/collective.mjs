// Reading Learnings back out of Meko. A private memory is read by id; once a curator promotes it,
// Meko moves it to Collective Memory (memory_get_all promoted=true), so it is read from there.
import { call } from './meko.mjs';
import { RELSET } from './proofs.mjs';
let cache = null, readerConv = null;
// Meko wants a conversation on every read; the page reads share one per process.
async function reader(DP) {
  if (!readerConv) readerConv = call('conversation_create', { datapack_id: DP, title: 'Collective Memory reader', agent_id: 'web' }).then(c => { if (!c?.id) { readerConv = null; throw new Error('Meko conversation_create: ' + JSON.stringify(c)); } return c.id; });
  return readerConv;
}
export async function collective(DP, conv, { fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < 60e3) { const r = cache.v.slice(); r.cached = true; r.age_s = Math.round((Date.now() - cache.at) / 1000); return r; }
  if (!conv) conv = await reader(DP);
  const all = []; let page = 1, pages = 1;
  do {
    const r = await call('memory_get_all', { datapack_id: DP, conversation_id: conv, promoted: true, page, page_size: 100 });
    if (r?.error) throw new Error('Meko memory_get_all: ' + r.error + (r.detail ? ' (' + r.detail + ')' : ''));
    all.push(...(r.promoted_memories || []).map(m => ({ id: m.id, text: m.data, agent: m.agent_id, created_at: m.created_at, promoted_at: m.promoted_to_kb_at })));
    pages = r.total_pages || 1; page++;
  } while (page <= pages && page < 20);
  cache = { at: Date.now(), v: all };
  const r = all.slice(); r.cached = false; r.age_s = 0; return r;
}
export const forget = () => { cache = null; };
// The verdicts a Learning states, parsed from its own text (Meko keeps the text of a promoted memory, not its metadata).
export function parseLearning(text) {
  const t = String(text || ''), out = {};
  const grab = re => { const m = t.match(re); return m ? (m[1].match(/\d+\.\d+\.\d+\.\d+/g) || []).filter(v => RELSET.has(v)) : []; };
  for (const v of grab(/Bug reproduces on ((?:\d+\.\d+\.\d+\.\d+(?:, )?)+)/)) out[v] = 'BUG';
  for (const v of grab(/Does not reproduce on ((?:\d+\.\d+\.\d+\.\d+(?:, )?)+)/)) out[v] = 'OK';
  const n = t.match(/#(\d+)/);
  return { issue: n ? +n[1] : null, proven: out };
}
