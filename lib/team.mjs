// The team agent: a second agent that knows only the datapack's Collective Memory (Learnings a curator promoted).
// It answers "is bug X in release Y?" from a promoted Learning with no model call, and refuses to guess when none covers it.
// Used by agents/team-agent.mjs (CLI, another harness) and by the Team page (/api/team-ask).
import { call, limitCheck } from './meko.mjs';
import { collective, parseLearning } from './collective.mjs';
import { BM25 } from './bm25.mjs';
import { get, settingsOf, conditionsOf, switchedOf, switchedLine } from './proofs.mjs';
import { writeTrace } from './mekotrace.mjs';
import { NOT_BUGS, notBug, notBugAnswer } from './scope.mjs';
const DP = process.env.MEKO_DATAPACK || 'db0206e2-2e7c-47b2-a580-3d0e367c10c6';
// not a bug (lib/scope.mjs: a feature request by its GitHub labels, or #29831, promoted by mistake and impossible to delete
// in Meko because promotion is one-way): never used as an answer
export { NOT_BUGS };
export const skipIssue = i => !!notBug(i, get(i)?.labels);

// Collective Memory keeps every promoted Learning: a re-run writes a new one and Meko cannot delete or edit a promoted
// memory, so the older ones stay. The agent uses the newest per bug and skips the rest; these are the real counts.
export function currentOf(all) {
  const newest = new Map();
  for (const m of all) { const i = parseLearning(m.text).issue; if (!i) continue; const o = newest.get(i); if (!o || String(m.created_at) > String(o.created_at)) newest.set(i, m); }
  const cur = [...newest.values()].filter(m => !skipIssue(parseLearning(m.text).issue));
  return { promoted: all.length, current: cur.length, superseded: all.length - newest.size, not_bugs: newest.size - cur.length, learnings: cur };
}
export const countsNote = c => c.promoted + ' promoted Learnings in Collective Memory, of which ' + c.current + ' are current (the newest per bug). ' +
  (c.superseded ? c.superseded + ' older ' + (c.superseded === 1 ? 'one was' : 'ones were') + ' superseded by a newer run; Meko cannot delete a promoted memory, so the agent skips ' + (c.superseded === 1 ? 'it' : 'them') + '. ' : '') +
  (c.not_bugs ? c.not_bugs + ' ' + (c.not_bugs === 1 ? 'is' : 'are') + ' not a bug (a feature request) and ' + (c.not_bugs === 1 ? 'is' : 'are') + ' skipped too.' : '');

export async function teamAsk(question, { fresh = false } = {}) {
  const t0 = Date.now(), trace = [];
  const log = (action, detail) => trace.push({ agent: 'team-agent', action, ms: Date.now() - t0, ...detail });
  question = String(question || '').trim().slice(0, 500);
  const rel = (question.match(/\d+\.\d+\.\d+\.\d+/) || [])[0] || null;
  // the issue number: "#35565" first, else a bare 4-6 digit number that is not part of a release (2025.2.7.0 is not issue #2025)
  const qx = question.replace(/\d+(?:\.\d+){1,3}/g, ' ');
  const n = +((qx.match(/#(\d{4,6})\b/) || qx.match(/\b(\d{4,6})\b/) || [])[1]) || null;
  // Meko refusing a conversation (its free tier) does not stop the answer; the trace says so and nothing is written to Meko
  let conv = null;
  try { conv = limitCheck('conversation_create', await call('conversation_create', { agent_id: 'team-agent', datapack_id: DP, title: 'team-agent: ' + question.slice(0, 80) })).id || null; log('conversation_create', { tool: 'meko', conversation: conv }); }
  catch (e) { log('conversation_create', { tool: 'meko', error: String(e.message).replace(/^meko \w+: /, '').slice(0, 200) }); }
  // every answer's trace also goes into this conversation (lib/mekotrace.mjs), after the answer, not awaited
  const done = res => { if (conv) { res.trace_meko = { conversation: conv, steps: res.trace.length + 1 }; writeTrace(DP, conv, 'team-agent', question, res); } return res; };
  const raw = await collective(DP, conv, { fresh });
  const all = raw.filter(m => /^yugabyte-db #/.test(m.text)); all.cached = raw.cached; all.age_s = raw.age_s;
  const counts = currentOf(all), bugs = counts.current;
  log('memory_get_all(promoted)', { tool: 'meko', count: all.length, bugs, current: counts.current, superseded: counts.superseded, not_bugs: counts.not_bugs, note: (all.cached ? 'list read from Meko ' + all.age_s + ' s ago (re-read every 60 s). ' : 'read from Meko just now. ') + countsNote(counts) });
  // newest first: a re-run writes a new Learning that supersedes the old one (promoted memories are never edited)
  let hits;
  const base = { question, issue: n, release: rel, conversation: conv, tokens: 0, learnings_read: all.length, bugs_read: bugs };
  if (!n) {
    // no issue number: search Collective Memory (Meko's knowledge base holds the promoted Learnings); point to matches, never answer from them
    // Meko's free tier has used up its knowledgebase_search allowance (2026-12-17): then only the keyword index searches, and the trace says so
    let r = { results: [] }, kbError = null;
    try { r = limitCheck('knowledgebase_search', await call('knowledgebase_search', { query: question, datapack_id: DP, conversation_id: conv || '', limit: 5 })); } catch (e) { kbError = String(e.message).replace(/^meko \w+: /, '').slice(0, 200); }
    const found = []; const seen = new Set();
    // a Learning counts as related only if it shares a real word with the question (Meko gives no scores, so nonsense would otherwise "match")
    const STOP = new Set('what which when where does with this that have from your there their about into than then them they been were will would could should bug bugs issue release releases yugabyte yugabytedb version build team memory know tell please fixed fix present'.split(' '));
    // words match on their stem (comparing ~ comparison), and a crash matches the signal names a crash is reported as
    const stem = w => w.replace(/(isons?|ations?|ings?|ions?|ed|es|s)$/, '').slice(0, 6);
    const SYN = { crash: ['sigsegv', 'segfault', 'segmentation', 'crash', 'core dump', 'sigabrt'], crashes: ['sigsegv', 'segfault', 'crash'], wrong: ['wrong', 'incorrect', 'duplicate'], slow: ['slow', 'latency', 'performance'], leak: ['leak', 'memory'] };
    const words = [...new Set((question.toLowerCase().match(/[a-z_][a-z0-9_]{3,}/g) || []).filter(w => !STOP.has(w)))];
    const has = (lt, w) => lt.includes(stem(w)) || (SYN[w] || []).some(s => lt.includes(s));
    const pool = [...(r.results || []).map(k => ({ t: k.chunk_text || k.content || k.text || '', score: k.score ?? null, src: 'Meko knowledgebase_search' })),
      ...new BM25(all.map(m => ({ n: m.id, text: m.text }))).search(question, { k: 5 }).map(h => ({ t: h.text, score: null, src: 'a keyword index over the promoted Learnings' }))];
    for (const k of pool) { const t = k.t; const i = parseLearning(t).issue; if (!i || seen.has(i) || skipIssue(i)) continue; const lt = t.toLowerCase(); const shared = words.filter(w => has(lt, w)); if (!(shared.length >= 2 || shared.some(w => w.length >= 7))) continue; seen.add(i); found.push({ issue: i, title: get(i)?.title || (t.match(/^yugabyte-db #\d+ "([^"]*)"/) || [])[1] || null, score: k.score, src: k.src, shared: shared.slice(0, 5), text: t.slice(0, 220) }); }
    found.sort((a, b) => b.shared.length - a.shared.length);
    log('knowledgebase_search', { tool: 'meko', hits: found.length, best: found[0] ? '#' + found[0].issue + ' (' + found[0].shared.join(', ') + ')' : null, ...(kbError ? { error: kbError + '; searched with the keyword index only' } : {}) });
    // shared words never pick the bug: two Learnings can fit the same words equally well, so without a number there is no verdict, only the closest Learnings to ask about
    return done({ ...base, outcome: found.length ? 'SEARCHED' : 'REFUSED', found: found.slice(0, 3), answer: found.length ? 'No issue number, so no verdict: shared words cannot tell which bug you mean. Closest approved Learnings: ' + found.slice(0, 3).map(f => '#' + f.issue).join(', ') + '. Ask again with the number' + (rel ? '' : ' and a release') + '.' : 'I have no team memory about that: no approved Learning shares a word with your question. Name a yugabyte-db issue number and a release; I will not guess.', trace, ms: Date.now() - t0 });
  }
  const nb = n ? notBug(n, get(n)?.labels) : null;
  if (nb) { log('scope_check', { note: nb.line }); return done({ ...base, outcome: 'NOT_A_BUG', answer: notBugAnswer(nb, rel), trace, ms: Date.now() - t0 }); }
  hits = n ? all.filter(m => parseLearning(m.text).issue === n).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))) : [];
  if (!hits.length) return done({ ...base, outcome: 'NOT_IN_MEMORY', answer: 'No approved Learning covers #' + n + '. Nothing in Collective Memory says, so I will not guess.', trace, ms: Date.now() - t0 });
  const L = hits[0], p = parseLearning(L.text);
  const learning = { memory_id: L.id, text: L.text, promoted_at: L.promoted_at || null, created_at: L.created_at || null };
  // a proof needs a control: the Learning must show the bug on one build and clean on another
  const pv = new Set(Object.values(p.proven));
  if (!(pv.has('BUG') && pv.has('OK'))) return done({ ...base, outcome: 'NO_CONTROL', learning, answer: 'The team Learning for #' + n + ' never shows both a build with the bug and a clean one, so it has no control and is not a proof. I will not guess.', trace, ms: Date.now() - t0 });
  // the settings the run used (from its script): the verdict holds with them, so the answer names them
  // a setting the script switches between values (a control run, or setting it back) is part of the test, not a condition
  const pf = get(n), conditions = rel && pf?.runs?.[rel] ? conditionsOf(settingsOf(pf.script)) : [], switched = rel && pf?.runs?.[rel] ? switchedOf(settingsOf(pf.script)) : [];
  const withC = conditions.length === 1 ? ' with ' + conditions[0] : conditions.length > 1 ? ' with ' + conditions.length + ' non-default settings' : '';
  if (rel && p.proven[rel]) return done({ ...base, outcome: 'PROVEN', verdict: p.proven[rel], conditions, switched, learning, answer: '#' + n + ' on ' + rel + withC + ': ' + (p.proven[rel] === 'BUG' ? 'the bug is present (a run on that build showed it).' : 'the bug is gone (a run on that build showed it fixed).') + (switched.length ? ' ' + switchedLine(switched) : ''), trace, ms: Date.now() - t0 });
  const covered = Object.keys(p.proven);
  return done({ ...base, outcome: 'NOT_COVERED', learning, covered, answer: (rel ? 'The team Learning for #' + n + ' has no run on ' + rel + '. ' : 'Name a release. ') + 'It covers ' + covered.length + ' releases: ' + covered.join(', ') + '. I will not guess the rest.', trace, ms: Date.now() - t0 });
}
