// The answerer: "is this yugabyte-db bug in my release?"
// PROVEN = the reporter's SQL was run on that exact release and the run showed the bug (BUG) or showed it gone (OK).
// Anything else is answered by a plain model and flagged UNPROVEN, and a prover job is queued for that release.
import fs from 'node:fs';
import path from 'node:path';
import { call, callSafe, limitCheck } from './meko.mjs';
import { chat } from './llm.mjs';
import { notBug, notBugAnswer } from './scope.mjs';
import { writeTrace, readTrace } from './mekotrace.mjs';
// an ask never waits longer than this on the model (all its calls together), nor long on any one Meko or GitHub read
const MODEL_BUDGET = +(process.env.ASK_MODEL_BUDGET_MS || 25000), EXT_WAIT = +(process.env.ASK_EXT_WAIT_MS || 12000);
const within = (ms, p, what) => { let t; return Promise.race([p, new Promise((_, bad) => { t = setTimeout(() => bad(new Error(what + ' gave no answer within ' + Math.round(ms / 1000) + ' s')), ms); })]).finally(() => clearTimeout(t)); };
// what a user may see of an error: our own words for the model; never an upstream body, URL or key
const publicError = e => e?.llm ? e.message : String(e?.message || e).replace(/https?:\/\/\S+/g, '[link]').replace(/\b(?:sk|proj|key|token)[-_][A-Za-z0-9_-]{6,}/gi, '[hidden]').replace(/\{.*$/s, '').trim().slice(0, 160);
const NO_GUESS = 'No model guess right now.';
const SRC = { memory_search: 'Meko memory_search', knowledgebase_search: 'Meko knowledge base', 'keyword index': 'keyword index' };
import { q, migrate } from './store.mjs';
import { collective, parseLearning } from './collective.mjs';
import { get, verdictFor, normRelease, summary, cmpV, lineOf, RELSET, RELEASES, proofs, settingsOf, conditionsOf, switchedOf, switchedLine, selfcheckOf } from './proofs.mjs';
import { BM25 } from './bm25.mjs';
// local keyword index over the issues that have proofs: a second way to find the issue a pasted report is about
let idx = null, idxN = 0;
function localIndex() {
  const ps = Object.values(proofs).filter(p => Object.keys(p.proven).length);
  if (!idx || idxN !== ps.length) { idx = new BM25(ps.map(p => ({ n: p.issue, text: p.title + ' ' + p.title + ' ' + (p.signature || '') }))); idxN = ps.length; }
  return idx;
}
export const DP = process.env.MEKO_DATAPACK || 'db0206e2-2e7c-47b2-a580-3d0e367c10c6';
const THREADS = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'data', 'threads.json'), 'utf8'));
const err = (m, code = 400) => Object.assign(new Error(m), { user: true, code });

export async function fetchThread(n) {
  if (THREADS[n]) return { text: THREADS[n], source: 'snapshot' };
  const h = { 'user-agent': 'release-proofs', accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) h.authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  const r = await fetch('https://api.github.com/repos/yugabyte/yugabyte-db/issues/' + n, { headers: h });
  if (r.status === 404) throw err('#' + n + ' is not an issue in yugabyte/yugabyte-db.');
  if (!r.ok) throw err('GitHub did not answer (' + r.status + '). Paste the report text instead.', 502);
  const d = await r.json();
  if (d.pull_request) throw err('#' + n + ' is a pull request, not an issue.');
  let cm = [];
  if (d.comments) { const c = await fetch(d.comments_url + '?per_page=30', { headers: h }); if (c.ok) cm = await c.json(); }
  const text = 'GitHub issue yugabyte/yugabyte-db #' + n + ': ' + d.title + '\nState: ' + d.state.toUpperCase() + '. Opened ' + d.created_at + ', closed ' + d.closed_at + '. Labels: ' + d.labels.map(l => l.name).join(', ') +
    '\n--- body ---\n' + (d.body || '') + '\n--- comments (' + cm.length + ') ---\n' + (cm.map(c => '[comment by ' + c.user.login + ' at ' + c.created_at + ']\n' + c.body).join('\n\n') || '(no comments)') + '\n';
  return { text, source: 'github', title: d.title, url: d.html_url, labels: d.labels.map(l => l.name) };
}

// the measured fallback: one plain model call, same question as the pre-registered baseline
// the model's guess, kept per (issue or pasted text, release, runs it was told) for this process's lifetime: asking again costs no new call
const guesses = new Map();
async function modelAnswer(thread, rel, runs, deadline) {
  const r = await chat([{ role: 'user', content: thread.slice(0, 60000) + (runs ? '\nReal runs of the reporter\'s SQL on other builds (BUG = the bug showed, OK = it did not): ' + runs + '. Your reason must not contradict them.' : '') + '\nRelease lines (the first two numbers, e.g. 2025.1 and 2025.2) are separate branches: a fix on one line says nothing about another line, and versions on different lines are not older or newer than each other.\nOnly cite what the thread above actually says; never attribute a statement to the reporter or a maintainer unless it is written there.\nIs this bug present on YugabyteDB ' + rel + '? Answer present or absent, then one line why.' }], { max_tokens: 300, deadline });
  // the answer is the word the reply leads with; "cannot tell whether it is present or absent" is no answer
  const t = r.text.trim(); const lead = t.match(/^\W*(present|absent)\b/i);
  let answer = lead ? lead[1].toLowerCase() : null;
  if (!answer) { const said = [...new Set([...t.toLowerCase().matchAll(/\b(present|absent)\b/g)].map(x => x[1]))]; answer = said.length === 1 ? said[0] : 'unknown'; }
  if (/\b(cannot|can't|can not|unable to|not possible to) (be )?(determine|tell|say|know)|\bnot enough (information|evidence)|\binsufficient (information|evidence)/i.test(t)) answer = 'unknown';
  return { answer, why: t.replace(/^\W*(present|absent)\W*/i, '').split('\n').filter(Boolean)[0] || t, model: r.model, tokens: (r.usage?.prompt_tokens || 0) + (r.usage?.completion_tokens || 0) };
}

async function learningFor(n) {
  const r = await q('select * from vt_learnings where issue = $1 and superseded_by is null order by written_at desc limit 1', [n]);
  return r.rows[0] || null;
}
export async function recentAsks(limit = 12) {
  await migrate();
  return (await q("select id, at, agent, issue, release, outcome, verdict, ms, tokens from vt_asks order by id desc limit $1", [limit])).rows;
}

export async function ask(input, { agent = 'answerer' } = {}) {
  await migrate();
  const t0 = Date.now(), trace = []; let tokens = 0;
  const step = (who, what, detail, ms) => trace.push({ agent: who, action: what, ms: ms ?? null, ...detail });
  const timed = async (who, what, f, detail = {}) => { const s = Date.now(); try { const v = await f(); step(who, what, detail, Date.now() - s); return v; } catch (e) { if (!e.llm) console.error('ask ' + what + ':', String(e.message).slice(0, 400)); step(who, what, { ...detail, error: publicError(e) }, Date.now() - s); throw e; } };
  // the model part of this ask shares one budget, counted from its first model call
  let modelBy = null; const deadline = () => (modelBy ||= Date.now() + MODEL_BUDGET);
  const rel = normRelease(input.release);
  if (!rel) {
    const v = String(input.release || '').trim().match(/^(\d{1,4})\.(\d{1,2})\.(\d{1,2})\.(\d{1,2})$/);
    const same = v ? RELEASES.filter(r => lineOf(r.v) === v[1] + '.' + v[2]) : [];
    if (same.length) {
      const below = same.filter(r => cmpV(r.v, v[0]) < 0).pop(), above = same.find(r => cmpV(r.v, v[0]) > 0);
      throw err(v[0] + ' has no public release build we can run. Nearest on the ' + v[1] + '.' + v[2] + ' line: ' + [below?.v, above?.v].filter(Boolean).join(' and ') + '.');
    }
    throw err('Pick a YugabyteDB release from the list (for example 2024.2.3.0).');
  }
  const ref = String(input.ref || '').trim();
  const num = ref.match(/^(?:issue\s*)?#?\s*(\d{3,6})$/i) || ref.match(/github\.com\/yugabyte\/yugabyte-db\/issues\/(\d+)/) || ref.match(/^(?:yugabyte\/)?yugabyte-db\s*#\s*(\d{3,6})$/i);
  if (ref && !num && /^#?\d+$/.test(ref)) throw err('There is no yugabyte-db issue ' + ref.replace(/^#?/, '#') + '.');
  if (ref && !num) throw err('That is not a yugabyte-db issue number or link. Paste the report text instead.');
  const text = String(input.text || '').trim();
  if (!num && text.length < 30) throw err('Give an issue number, or paste at least a few lines of the report.');
  let conv = null, modelWhy = null;
  // after the answer is built: its decision trace goes into this ask's Meko conversation (lib/mekotrace.mjs), not awaited;
  // whether Meko took it is kept in vt_asks.meko_write, so the card can say why when the trace is not in Meko
  const toMeko = res => { if (conv) { res.trace_meko = { conversation: conv, steps: trace.length + 1 }; writeTrace(DP, conv, agent, (num ? '#' + num[1] : 'Pasted report: ' + text.slice(0, 1200)) + ' on ' + rel, res, w => res.ask_id && q('update vt_asks set meko_write = $1 where id = $2', [JSON.stringify(w), res.ask_id])); } return res; };
  // Meko down or slow: the ask goes on without a conversation (the trace says so)
  try { conv = (await timed(agent, 'conversation_create', () => within(EXT_WAIT, call('conversation_create', { agent_id: agent, datapack_id: DP, title: (num ? '#' + num[1] : 'pasted report') + ' on ' + rel }).then(r => limitCheck('conversation_create', r)), 'Meko'), { tool: 'meko' })).id; }
  catch {}
  let n = num ? +num[1] : null, matched = null;
  if (!n) {
    // a pasted report: find the proven issue it is the same bug as, if any
    let cands = [];
    // private Learnings are found by memory_search; promoted ones live in the knowledge base (Collective Memory)
    const [ms, kb] = await Promise.all([
      timed(agent, 'memory_search', () => within(EXT_WAIT, callSafe('memory_search', { query: text.slice(0, 900), datapack_id: DP, conversation_id: conv || '', limit: 5 }, 'query').then(r => limitCheck('memory_search', r)), 'Meko'), { tool: 'meko' }).catch(e => ({ error: e })),
      timed(agent, 'knowledgebase_search', () => within(EXT_WAIT, callSafe('knowledgebase_search', { query: text.slice(0, 900), datapack_id: DP, conversation_id: conv || '', limit: 5 }, 'query').then(r => limitCheck('knowledgebase_search', r)), 'Meko'), { tool: 'meko' }).catch(e => ({ error: e })),
    ]);
    // three ranked lists (Meko memory_search, Meko knowledgebase_search, the keyword index), fused by reciprocal rank:
    // score = sum over the lists that found an issue of 1/(60 + its rank there), so an issue several sources found rises
    const byN = new Map();
    const hit = (n0, src, rank, c) => { let x = byN.get(n0); if (!x) byN.set(n0, x = { n: n0, memory_id: null, text: '', zone: src === 'keyword index' ? 'keyword index' : null, sources: [], rrf: 0, first: byN.size }); if (x.sources.some(s => s.src === src)) return; x.sources.push({ src, rank }); x.rrf += 1 / (60 + rank); if (c.memory_id && !x.memory_id) x.memory_id = c.memory_id; if (c.text && (!x.text || x.zone === 'keyword index')) { x.text = c.text; x.zone = c.zone; } };
    for (const [res0, src] of [[ms, 'memory_search'], [kb, 'knowledgebase_search']]) { let rank = 0; const inList = new Set();
      for (const m of res0.results || []) {
        const body = String(m.memory || m.chunk_text || m.content || m.text || '');
        const n0 = m.metadata?.issue || +(body.match(/yugabyte-db #(\d+)/) || [])[1];
        if (!n0 || inList.has(n0)) continue; inList.add(n0);
        hit(+n0, src, ++rank, { memory_id: m.id, text: body, zone: m.chunk_text || m.content ? 'collective' : 'private' });
      } }
    localIndex().search(text.slice(0, 4000), { k: 5 }).forEach((h, i) => { const p0 = get(h.n); hit(h.n, 'keyword index', i + 1, { text: 'yugabyte-db #' + h.n + ' "' + p0.title + '": ' + (p0.signature || ''), zone: 'keyword index' }); });
    // feature requests are out of scope (lib/scope.mjs): never offered as the bug a report is about
    cands = [...byN.values()].filter(c => !notBug(c.n, get(c.n)?.labels)).sort((a, b) => b.rrf - a.rrf || b.sources.length - a.sources.length || a.first - b.first);
    // Meko's own pick, no model: Meko memory_search and Meko knowledgebase_search both rank the same proven issue first
    const first = src => cands.find(c => c.sources.some(s => s.src === src && s.rank === 1));
    const mA = first('memory_search'), mB = first('knowledgebase_search');
    const mekoBest = mA && mA === mB && Object.keys(get(mA.n)?.proven || {}).length ? { n: mA.n, title: get(mA.n)?.title || null, why: 'Meko memory_search and Meko knowledgebase_search both ranked it first; no model checked it' } : null;
    if (mekoBest) step(agent, 'meko_best_match', { note: '#' + mekoBest.n + ': first in both Meko searches' }, 0);
    step(agent, 'keyword_search', { hits: cands.length });
    if (cands.length) step(agent, 'rank_fusion', { note: 'reciprocal rank fusion over the three searches: ' + cands.slice(0, 3).map(c => '#' + c.n + ' (' + c.sources.length + ' source' + (c.sources.length > 1 ? 's' : '') + ')').join(', ') + (cands.length > 3 ? ', ...' : '') }, 0);
    // a failed Meko search leaves the keyword index to find candidates; the firewall's message (our own words) only when nothing was found
    if (!cands.length && ms.error?.user && kb.error?.user) throw ms.error;
    if (cands.length) {
      const list = cands.map((c, i) => (i + 1) + '. #' + c.n + ': ' + c.text.slice(0, 400)).join('\n');
      const listed = cands.map(c => ({ n: c.n, score: +c.rrf.toFixed(4), from: c.sources.map(s => SRC[s.src] || s.src).join(', '), sources: c.sources.map(s => ({ from: SRC[s.src] || s.src, rank: s.rank })), title: get(c.n)?.title || (c.text.match(/^yugabyte-db #\d+:? "?([^"\n]{0,120})/) || [])[1] || null }));
      let r = null;
      try { r = await timed(agent, 'match', () => chat([{ role: 'user', content: 'A user pasted this yugabyte-db bug report:\n"""' + text.slice(0, 4000) + '"""\n\nKnown issues with proven verdicts:\n' + list + '\n\nIs the pasted report the same bug as one of them (same failing behaviour, not just the same area)? Reply JSON only: {"issue": <number or null>, "why": "one line"}' }], { max_tokens: 200, json: true, deadline: deadline() }), { tool: 'llm' }); }
      catch (e) { if (!e.llm) console.error('ask match:', e); else modelWhy = e.message; }
      if (!r) matched = { issue: null, no_model: true, why: 'No automatic match was made: ' + (modelWhy || 'the model that decides which issue is the same bug is not available right now') + '.', candidates: listed, meko_best: mekoBest, ranking: 'reciprocal rank fusion of Meko memory_search, Meko knowledge base search and the keyword index' };
      else {
        tokens += (r.usage?.prompt_tokens || 0) + (r.usage?.completion_tokens || 0);
        let j = {}; try { j = JSON.parse(r.text); } catch {}
        if (j.issue && cands.some(c => c.n === +j.issue)) { n = +j.issue; matched = { issue: n, why: j.why, found_by: cands.find(c => c.n === n).sources.map(s => SRC[s.src] || s.src).join(' + '), candidates: listed }; }
        else matched = { issue: null, why: j.why || 'no candidate is the same bug', candidates: listed };
      }
    }
  }
  if (!n) {
    const res = { outcome: 'NO_MATCH', release: rel, matched, issue: null, trace, ms: Date.now() - t0, tokens, conversation: conv, no_model: !!matched?.no_model,
      message: matched?.no_model ? 'No automatic match: ' + (modelWhy || 'the model that picks the same bug is not available right now') + '. Search found the issues below; pick one to ask about it on ' + rel + '.'
        : 'No yugabyte-db issue we have run matches this report, so there is nothing to prove or flag. If it has an issue number, give that instead.' };
    try { res.ask_id = (await q('insert into vt_asks (agent, input, issue, release, outcome, verdict, memory_id, conversation, trace, ms, tokens) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id', [agent, { ref, text: text.slice(0, 2000) }, null, rel, 'NO_MATCH', null, null, conv, JSON.stringify(trace), res.ms, tokens])).rows[0].id; } catch {}
    return toMeko(res);
  }
  const p = n ? get(n) : null;
  // scope: a feature request has no bug to prove, so the answer says so (no model call, no prover job)
  const scopedOut = async (nb, iss) => {
    step('answerer', 'scope_check', { note: nb.line + ': nothing to prove; no model call, no prover job' }, 0);
    const res = { outcome: 'NOT_A_BUG', verdict: 'not_a_bug', release: rel, why: notBugAnswer(nb, rel), not_bug: nb, matched, issue: iss, strip: p ? strip(p) : null, learning: null, rejected: null, conversation: conv, trace, ms: Date.now() - t0, tokens };
    try { res.ask_id = (await q('insert into vt_asks (agent, input, issue, release, outcome, verdict, memory_id, conversation, trace, ms, tokens) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id', [agent, { ref, text: text.slice(0, 2000) }, n, rel, res.outcome, res.verdict, null, conv, JSON.stringify(trace), res.ms, tokens])).rows[0].id; } catch {}
    return toMeko(res);
  };
  if (p?.not_bug) return scopedOut(p.not_bug, summary(p));
  let learning = n ? await learningFor(n) : null, mem = null;
  const rejected = learning?.state === 'rejected' ? learning : null;
  if (rejected) learning = null;
  if (learning) {
    try {
      if (learning.state === 'promoted') {
        const d = { tool: 'meko', memory_id: learning.memory_id };
        const all = await timed(agent, 'memory_get_all(promoted)', async () => { const a = await within(EXT_WAIT, collective(DP, conv || ''), 'Meko'); d.note = a.cached ? 'list read from Meko ' + a.age_s + ' s ago; this process re-reads it every 60 s' : 'read from Meko just now'; return a; }, d);
        const m = all.find(x => x.id === learning.memory_id); if (m) mem = { memory: m.text, zone: 'collective' };
      } else {
        const m = await timed(agent, 'memory_get_by_id', () => within(EXT_WAIT, call('memory_get_by_id', { memory_id: learning.memory_id, datapack_id: DP, conversation_id: conv || '' }), 'Meko'), { tool: 'meko', memory_id: learning.memory_id });
        if (m?.memory) mem = { memory: m.memory, zone: 'private' };
      }
    } catch (e) { step(agent, 'read_learning', { note: 'Meko read failed; used the AMP copy: ' + publicError(e) }); }
  }
  // the verdicts come from the Learning's own text as Meko returned it
  const proven = mem ? parseLearning(mem.memory).proven : (learning?.proven || null);
  let out, ghTitle = null;
  if (p && !p.untelling && proven && (proven[rel] === 'BUG' || proven[rel] === 'OK')) {
    const v = verdictFor(p, rel);
    const newer = v.run.script_sha && p.script_sha && v.run.script_sha !== p.script_sha;
    // the script's own self-check, when it has one: the lines it printed, whether they say the opposite of the verdict,
    // and any self-check statement that failed with an error (then the card says the verdict is the judge's reading)
    const selfcheck = selfcheckOf(newer ? '' : p.script, v.run.excerpt, proven[rel]);
    const sw = newer ? [] : switchedOf(settingsOf(p.script));
    out = { outcome: 'PROVEN', verdict: proven[rel], release: rel, selfcheck, switched: sw, switched_line: switchedLine(sw) || null, run: { secs: v.run.secs, excerpt: v.run.excerpt, script_sha: v.run.script_sha || null }, script: newer ? null : p.script, settings: newer ? null : settingsOf(p.script), conditions: newer ? null : conditionsOf(settingsOf(p.script)), signature: newer ? null : p.signature, judge_read: newer ? null : (p.why || null),
      script_note: newer ? 'This build ran a later version of the repro script (' + v.run.script_sha + '), written after the first runs. The judge read this run on its own; the issue-wide summary describes the earlier script, so it is not shown here.' : null };
  } else {
    let thread = null;
    // GitHub slow or down: no thread, so no guess, but the runs and the prover job still answer
    if (n) { try { const th = await timed(agent, 'read_thread', () => within(EXT_WAIT, fetchThread(n), 'GitHub'), { tool: THREADS[n] ? 'snapshot' : 'github' }); thread = th.text; ghTitle = th.title || (th.text.match(/^GitHub issue yugabyte\/yugabyte-db #\d+: (.*)$/m) || [])[1] || null;
      const labs = th.labels || ((th.text.match(/^State: .*Labels: (.*)$/m) || [])[1] || '').split(', ').filter(Boolean); const nb = !p && notBug(n, labs);
      if (nb) return scopedOut(nb, { issue: n, title: ghTitle, url: 'https://github.com/yugabyte/yugabyte-db/issues/' + n }); } catch (e) { if (e.user && e.code !== 502) throw e; } }
    else thread = 'Bug report pasted by a user (not on GitHub):\n' + text.slice(0, 20000) + '\n';
    const runSrc = p ? (Object.keys(p.proven).length ? p.proven : p.untold || {}) : {};
    const runs = Object.keys(runSrc).length ? Object.entries(runSrc).sort((a, b) => cmpV(a[0], b[0])).map(([r, v]) => r + ' ' + v).join(', ') + (p.untelling ? ' (the script gave this same result on every build, so these runs may not test the bug at all)' : '') : null;
    const gkey = JSON.stringify([n || text.slice(0, 20000), rel, runs]);
    let m = guesses.get(gkey), cached = null;
    if (m) { cached = { at: m.at, tokens: m.tokens }; step(agent, 'model_answer', { tool: 'llm', note: 'cached guess from ' + m.at + ', no new model call' }, 0); }
    else if (thread) {
      try { m = await timed(agent, 'model_answer', () => modelAnswer(thread, rel, runs, deadline()), { tool: 'llm' }); m.at = new Date().toISOString(); guesses.set(gkey, m); tokens += m.tokens; }
      catch (e) { if (!e.llm) console.error('ask model_answer:', e); else modelWhy = e.message; }
    } else step(agent, 'model_answer', { tool: 'llm', note: 'skipped: the issue thread could not be read' }, 0);
    // no model (spend cap, outage, timeout): no guess; the runs on this line and the prover job still answer
    const noModel = !m;
    if (noModel) m = { answer: 'unknown', why: modelWhy ? 'No model guess: ' + modelWhy + '.' : NO_GUESS, model: null, tokens: 0 };
    const ctx = p ? verdictFor(p, rel) : null;
    let job = null, norun = null;
    if (!p || !p.script) { norun = (n ? 'No repro script for #' + n + ' yet' : 'A pasted report has no repro script yet') + ', so a run cannot settle it and nothing was queued. It stays a guess.'; step('answerer', 'queue_prover_job', { skipped: norun }); }
    else if (ctx && ctx.ran) step('answerer', 'queue_prover_job', { skipped: 'the script already ran on ' + rel + ' and the run did not tell (' + ctx.ran + '); the same script would repeat it' });
    else try {
      const r = await q("insert into vt_queue (issue, release, text) values ($1,$2,$3) on conflict do nothing returning id", [n, rel, n ? null : text.slice(0, 20000)]);
      job = r.rows[0]?.id || (n ? (await q("select id from vt_queue where issue=$1 and release=$2 and state='queued'", [n, rel])).rows[0]?.id : null);
      step('answerer', 'queue_prover_job', { job, issue: n, release: rel });
    } catch (e) { step('answerer', 'queue_prover_job', { error: String(e.message).slice(0, 120) }); }
    // bugs stay fixed on a release line: a guess that says present after a proven fix, or absent before a proven bug, loses to the runs
    let verdict = m.answer, why = m.why, model_guess = null;
    // a lean needs runs that box the release in: bug on builds both before and after it (still there), or a proven fix
    // before it (bug, then gone, on this line). One later build with the bug says nothing about earlier ones: bugs get introduced.
    const lb = ctx && !ctx.proven ? ctx.below : null, la = ctx && !ctx.proven ? ctx.above : null;
    const sameLine = p ? Object.entries(p.proven).filter(([r]) => lineOf(r) === lineOf(rel)).sort((a, b) => cmpV(a[0], b[0])) : [];
    const fixBelow = lb && lb[1] === 'OK' ? sameLine.find(([r, v]) => v === 'BUG' && cmpV(r, lb[0]) < 0) : null;
    const leanOK = !!fixBelow && !(la && la[1] === 'BUG'), leanBUG = !!(lb && la && lb[1] === 'BUG' && la[1] === 'BUG');
    const split = !!(lb && la && lb[1] === 'OK' && la[1] === 'BUG');
    if (leanOK || leanBUG || split) {
      if (!noModel && ((leanOK && verdict === 'present') || (leanBUG && verdict === 'absent') || split)) model_guess = { answer: m.answer, why: m.why };
      verdict = split ? 'unknown' : leanOK ? 'absent' : 'present';
      why = split ? 'The runs around it disagree (clean on ' + lb[0] + ', bug on ' + la[0] + '), so no lean until ' + rel + ' itself is run.'
        : leanOK ? 'On this line the bug showed on ' + fixBelow[0] + ' and was gone by ' + lb[0] + '; fixes stay on a release line, so it is probably gone here too.' + (model_guess ? ' The model guessed the opposite; the runs win.' : '')
        : 'Builds on both sides of it on this line, ' + lb[0] + ' and ' + la[0] + ', showed the bug, so it is probably present here too.' + (model_guess ? ' The model guessed the opposite; the runs win.' : '');
      step('answerer', 'check_guess_against_runs', { model: m.answer, lean: verdict });
    }
    let nocontrol = false;
    if (p?.untelling && ctx?.ran && !(leanOK || leanBUG)) {
      const sameV = Object.values(p.untold || {})[0];
      model_guess = noModel ? null : { answer: m.answer, why: m.why }; verdict = 'unknown';
      why = 'The reporter\'s script ran on ' + rel + ' and ' + (sameV === 'BUG' ? 'the bug showed' : 'the bug did not show') + ', but it gave that same result on every build it ran, so this run cannot tell. No answer until a script shows the bug on one build and not on another.';
      step('answerer', 'check_guess_against_runs', { model: m.answer, lean: 'none: no control' }); nocontrol = true;
    }
    out = { outcome: 'UNPROVEN', verdict, why, model_guess, nocontrol, no_model: noModel, no_model_why: noModel ? modelWhy : null, lean: leanOK || leanBUG || split, model: m.model, cached_guess: cached, release: rel, job, norun,
      nearest: ctx && !ctx.proven ? { below: ctx.below, above: ctx.above, ran: ctx.ran } : null, script: p?.script || null, settings: p?.script && Object.keys(p.runs || {}).length ? settingsOf(p.script) : null };
  }
  const ms = Date.now() - t0;
  const res = { ...out, rejected: rejected ? { memory_id: rejected.memory_id, note: rejected.note, decided_at: rejected.decided_at } : null, issue: p ? summary(p) : (n ? { issue: n, ...(ghTitle ? { title: ghTitle, url: 'https://github.com/yugabyte/yugabyte-db/issues/' + n } : {}) } : null), matched, strip: p ? strip(p) : null,
    learning: learning ? { memory_id: learning.memory_id, state: learning.state, written_at: learning.written_at, decided_at: learning.decided_at, decided_by: learning.decided_by, text: mem?.memory || learning.text, from: mem ? 'meko:' + mem.zone : 'amp copy' } : null,
    conversation: conv, trace, ms, tokens };
  try {
    const r = await q('insert into vt_asks (agent, input, issue, release, outcome, verdict, memory_id, conversation, trace, ms, tokens) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id',
      [agent, { ref, text: text.slice(0, 2000) }, n, rel, res.outcome, String(res.verdict), learning?.memory_id || null, conv, JSON.stringify(trace), ms, tokens]);
    res.ask_id = r.rows[0].id;
    if (res.job) await q('update vt_queue set ask_id = coalesce(ask_id, $1) where id = $2', [res.ask_id, res.job]);
  } catch {}
  return toMeko(res);
}

// the card's decision trace, read back from the ask's Meko conversation; the AMP copy (vt_asks.trace) when Meko has
// not got every step yet or cannot be read
export async function askTrace(conv) {
  await migrate();
  const row = (await q('select id, agent, trace, at, meko_write from vt_asks where conversation = $1 order by id desc limit 1', [conv])).rows[0];
  if (!row) throw err('No ask used that Meko conversation.', 404);
  const amp = row.trace || [], expected = amp.length + 1;
  try {
    const m = await within(EXT_WAIT + 15000, readTrace(DP, conv, row.agent || 'answerer', expected), 'Meko');
    // what happened to the write: this process's own result if it is still in flight or recent, else the one kept in AMP.
    // Traces were written to Meko until its free-tier message quota ran out on 2026-12-17; since then the AMP copy is shown with the reason
    const w = m.wrote || row.meko_write || null, age = Date.now() - new Date(row.at);
    return { ask_id: row.id, at: row.at, amp, ...m, write: w, from: m.got >= expected ? 'meko' : 'amp',
      why: m.got >= expected ? null : w?.via === 'conversation_update' ? 'this ask\'s trace went into the Meko conversation\'s metadata (conversation_update), a way around Meko\'s used-up message quota that we removed; the trace is not read from there' : w?.error ? w.error + '; the trace is not in Meko' : m.got ? 'Meko has ' + m.got + ' of ' + expected + ' trace entries' : m.writing ? 'the trace is still being written to Meko' : w?.written ? 'Meko accepted the write but conversation_get returns no trace' : age > 120e3 ? 'no trace in this Meko conversation (the write did not land, or the ask is older than trace writing)' : 'no trace in this Meko conversation yet' };
  } catch (e) { return { ask_id: row.id, at: row.at, amp, conversation: conv, from: 'amp', expected, got: 0, steps: [], why: 'Meko read failed: ' + publicError(e) }; }
}

// the release strip: every release this issue's script ran on, in order, with what the run showed
export function strip(p) {
  return Object.entries(p.runs).sort((a, b) => cmpV(a[0], b[0])).map(([r, x]) => ({ release: r, line: lineOf(r), verdict: x.verdict, secs: x.secs }));
}
export { RELSET };
