// The team agent: a second agent that knows only the datapack's Collective Memory (Learnings a curator promoted).
// It answers "is bug X in release Y?" from a promoted Learning with no model call, and refuses to guess when none covers it.
// Used by agents/team-agent.mjs (CLI, another harness) and by the Team page (/api/team-ask).
import { call } from './meko.mjs';
import { collective, parseLearning } from './collective.mjs';
const DP = process.env.MEKO_DATAPACK || 'db0206e2-2e7c-47b2-a580-3d0e367c10c6';
// promoted by mistake and impossible to delete in Meko (promotion is one-way): never used as an answer
export const NOT_BUGS = new Set([29831]);

export async function teamAsk(question, { fresh = false } = {}) {
  const t0 = Date.now(), trace = [];
  const log = (action, detail) => trace.push({ agent: 'team-agent', action, ms: Date.now() - t0, ...detail });
  question = String(question || '').trim().slice(0, 500);
  const n = +(question.match(/#?(\d{4,6})/) || [])[1] || null;
  const rel = (question.match(/\d+\.\d+\.\d+\.\d+/) || [])[0] || null;
  const conv = (await call('conversation_create', { agent_id: 'team-agent', datapack_id: DP, title: 'team-agent: ' + question.slice(0, 80) })).id;
  log('conversation_create', { tool: 'meko', conversation: conv });
  const all = (await collective(DP, conv, { fresh })).filter(m => /^yugabyte-db #/.test(m.text));
  log('memory_get_all(promoted)', { tool: 'meko', count: all.length });
  // newest first: a re-run writes a new Learning that supersedes the old one (promoted memories are never edited)
  let hits = n && !NOT_BUGS.has(n) ? all.filter(m => parseLearning(m.text).issue === n).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))) : [];
  const base = { question, issue: n, release: rel, conversation: conv, tokens: 0, learnings_read: all.length };
  if (!n) {
    // no issue number: search Collective Memory (Meko's knowledge base holds the promoted Learnings); point to matches, never answer from them
    const r = await call('knowledgebase_search', { query: question, datapack_id: DP, conversation_id: conv, limit: 5 });
    const found = []; const seen = new Set();
    for (const k of r.results || []) { const t = k.chunk_text || k.content || k.text || ''; const i = parseLearning(t).issue; if (!i || seen.has(i) || NOT_BUGS.has(i)) continue; seen.add(i); found.push({ issue: i, score: k.score ?? null, text: t.slice(0, 220) }); }
    log('knowledgebase_search', { tool: 'meko', hits: found.length, best: found[0]?.score ?? null });
    return { ...base, outcome: found.length ? 'SEARCHED' : 'REFUSED', found, answer: found.length ? 'No issue number, so no verdict. Closest team Learnings: ' + found.slice(0, 3).map(f => '#' + f.issue).join(', ') + '. Ask again with the number and a release.' : 'Nothing in Collective Memory matches. Name a yugabyte-db issue number and a release; I will not guess.', trace, ms: Date.now() - t0 };
  }
  if (!hits.length) return { ...base, outcome: 'NOT_IN_MEMORY', answer: 'No approved Learning covers #' + n + '. Nothing in Collective Memory says, so I will not guess.', trace, ms: Date.now() - t0 };
  const L = hits[0], p = parseLearning(L.text);
  const learning = { memory_id: L.id, text: L.text, promoted_at: L.promoted_at || null, created_at: L.created_at || null };
  if (rel && p.proven[rel]) return { ...base, outcome: 'PROVEN', verdict: p.proven[rel], learning, answer: '#' + n + ' on ' + rel + ': ' + (p.proven[rel] === 'BUG' ? 'the bug is present (a run on that build showed it).' : 'the bug is gone (a run on that build showed it fixed).'), trace, ms: Date.now() - t0 };
  const covered = Object.keys(p.proven);
  return { ...base, outcome: 'NOT_COVERED', learning, covered, answer: (rel ? 'The team Learning for #' + n + ' has no run on ' + rel + '. ' : 'Name a release. ') + 'It covers ' + covered.length + ' releases: ' + covered.join(', ') + '. I will not guess the rest.', trace, ms: Date.now() - t0 };
}
