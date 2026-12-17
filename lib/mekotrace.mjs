// Each ask's decision trace, written into that ask's own Meko conversation and read back from there.
// One conversation_update per ask puts the whole trace (each step's agent, action, time and note, then the question and
// the answer) into the conversation's metadata; conversation_get reads it back, and it is there at once. Then
// track_token_usage under the same conversation trace (0 tokens when no model was called).
// The first version (2026-12-17) wrote one conversation_add_message per step. Meko's free tier allows 1,000
// conversation_add_message calls per account, ever; they ran out the same day, and Meko then answered every write with
// free_tier_limit_reached as a normal result, which that version did not check, so no trace landed. Now every write's
// outcome is checked and kept in AMP (vt_asks.meko_write), and the card says why when Meko has no trace.
// The trace is also kept in AMP Postgres (vt_asks.trace), which the card shows when Meko has none.
import { call, limitCheck } from './meko.mjs';
const writing = new Map();
const stepText = t => [t.note, t.error && 'error: ' + t.error, t.skipped && 'skipped: ' + t.skipped, t.memory_id && 'memory ' + t.memory_id, t.ms != null && t.ms + ' ms'].filter(Boolean).join('; ') || 'done';
export function answerLine(res) {
  const L = res.learning;
  if (res.outcome === 'PROVEN') return 'PROVEN: ' + (res.verdict === 'BUG' ? 'bug present' : 'bug gone') + ' on ' + res.release + ', from a real run on that build' + (L ? '; read from Meko Learning ' + L.memory_id + ' (' + (L.state === 'private' ? 'private, not yet approved for the team' : L.state && L.state !== 'promoted' ? L.state : 'Collective Memory') + (L.from ? ', via ' + L.from : '') + ')' : '') + '.';
  if (res.outcome === 'UNPROVEN') return 'UNPROVEN on ' + res.release + ': ' + (res.verdict || 'unknown') + '. ' + String(res.why || '').slice(0, 400) + (res.job ? ' Prover job #' + res.job + ' queued.' : '');
  if (res.outcome === 'NOT_A_BUG') return 'NOT A BUG: ' + res.why;
  if (res.outcome === 'NO_MATCH') return 'NO MATCH: ' + res.message + (res.matched?.meko_best ? ' Meko best match: #' + res.matched.meko_best.n + '.' : '');
  return String(res.outcome) + ': ' + String(res.answer || res.why || '').slice(0, 400);
}
const QUESTION_LEFT_OUT = '(question left out here: Meko\'s edge firewall rejected its SQL text; the question is kept in AMP vt_asks)';
// onDone(w) gets the write's outcome ({written, of, error?, tracked, ms, at}); the answerer stores it in vt_asks.meko_write
export function writeTrace(DP, conv, agent, question, res, onDone) {
  if (!conv || !res?.trace) return null;
  const t0 = Date.now();
  const vt = { kind: 'vt_trace', v: 2, ask_id: res.ask_id ?? null, of: res.trace.length + 1,
    steps: res.trace.map((t, i) => ({ step: i + 1, agent: t.agent, action: t.action, ms: t.ms ?? null, note: t.note || null, error: t.error || null, skipped: t.skipped || null, tool: t.tool || null, memory_id: t.memory_id || null, text: stepText(t) })),
    answer: { step: res.trace.length + 1, input: String(question).slice(0, 1500), output: answerLine(res), outcome: res.outcome, verdict: res.verdict ?? null, ms: res.ms ?? null, tokens: res.tokens || 0 } };
  const put = x => call('conversation_update', { conversation_id: conv, agent_id: agent, datapack_id: DP, metadata: JSON.stringify({ vt_trace: x }) }).then(r => limitCheck('conversation_update', r));
  const p = (async () => {
    let w = null, err = null;
    try { await put(vt); w = { written: vt.of, of: vt.of }; } catch (e) { err = e; }
    // a pasted report full of SQL can trip Meko's edge firewall: write the trace without the question (kept in AMP)
    if (!w && err?.waf) { try { await put({ ...vt, answer: { ...vt.answer, input: QUESTION_LEFT_OUT } }); w = { written: vt.of, of: vt.of, question_left_out: true }; err = null; } catch (e) { err = e; } }
    if (!w) { console.error('trace write', String(err?.message).slice(0, 300)); w = { written: 0, of: vt.of, error: err?.limit ? String(err.message).replace(/^Meko free tier: /, 'Meko refused the write (free tier: ') + ')' : 'Meko write failed: ' + String(err?.message || err).replace(/\{.*$/s, '').slice(0, 200) }; }
    w.via = 'conversation_update'; w.ms = Date.now() - t0;
    try { limitCheck('track_token_usage', await call('track_token_usage', { conversation_id: conv, datapack_id: DP, name: res.tokens ? 'LLM Response' : 'LLM Response (no model call)', model: res.model || null, input_tokens: res.tokens || 0, output_tokens: 0 })); w.tracked = true; }
    catch (e) { w.tracked = false; w.tracked_error = String(e.message).slice(0, 200); console.error('trace tokens', w.tracked_error); }
    w.at = new Date().toISOString();
    if (onDone) { try { await onDone(w); } catch (e) { console.error('trace record', String(e.message).slice(0, 200)); } }
    return w;
  })();
  writing.set(conv, p); setTimeout(() => writing.delete(conv), 180e3).unref?.();
  return p;
}
// Meko's conversation_get returns metadata as Python's repr of the dict (single quotes, True/None), so it is parsed as
// a Python literal when it is not JSON
export function pyLiteral(s) {
  let i = 0;
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const bad = () => { throw new Error('not a Python literal at ' + i); };
  const seq = (close, add) => { i++; ws(); if (s[i] === close) { i++; return; } for (;;) { add(); ws(); if (s[i] === ',') { i++; ws(); if (s[i] === close) { i++; return; } continue; } if (s[i] === close) { i++; return; } bad(); } };
  const val = () => {
    ws(); const c = s[i];
    if (c === '{') { const o = {}; seq('}', () => { const k = val(); ws(); if (s[i++] !== ':') bad(); o[k] = val(); }); return o; }
    if (c === '[' || c === '(') { const a = []; seq(c === '[' ? ']' : ')', () => a.push(val())); return a; }
    if (c === "'" || c === '"') {
      i++; let out = '';
      while (i < s.length && s[i] !== c) {
        if (s[i] !== '\\') { out += s[i++]; continue; }
        const n = s[i + 1]; i += 2;
        if (n === 'n') out += '\n'; else if (n === 't') out += '\t'; else if (n === 'r') out += '\r';
        else if (n === 'x') { out += String.fromCharCode(parseInt(s.substr(i, 2), 16)); i += 2; }
        else if (n === 'u') { out += String.fromCharCode(parseInt(s.substr(i, 4), 16)); i += 4; }
        else if (n === 'U') { out += String.fromCodePoint(parseInt(s.substr(i, 8), 16)); i += 8; }
        else out += n;
      }
      if (s[i] !== c) bad(); i++; return out;
    }
    for (const [w, v] of [['True', true], ['False', false], ['None', null]]) if (s.startsWith(w, i)) { i += w.length; return v; }
    const m = /^-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/.exec(s.slice(i, i + 40)); if (!m) bad(); i += m[0].length; return +m[0];
  };
  const v = val(); ws(); if (i !== s.length) bad(); return v;
}
export function parseMeta(x) {
  if (!x) return {}; if (typeof x === 'object') return x;
  try { return JSON.parse(x); } catch {}
  try { return pyLiteral(String(x)); } catch { return {}; }
}
// read the trace back from Meko (conversation_get); got 0 when Meko has none (the caller shows the AMP copy and why)
export async function readTrace(DP, conv, agent, expected) {
  const w = writing.get(conv); let wrote = null;
  if (w) wrote = await Promise.race([w, new Promise(ok => setTimeout(() => ok(null), 15000))]);
  const g = await call('conversation_get', { conversation_id: conv, agent_id: agent, datapack_id: DP, include_messages: true, limit: 100 });
  if (g?.error) throw new Error('Meko conversation_get: ' + g.error + (g.detail ? ' (' + String(g.detail).slice(0, 160) + ')' : ''));
  const vt = parseMeta(g.metadata)?.vt_trace;
  if (vt?.steps) return { conversation: conv, via: 'conversation_update', message_count: g.message_count ?? 0, expected, got: vt.steps.length + (vt.answer ? 1 : 0), writing: !!w && !wrote, wrote,
    steps: vt.steps.map(x => ({ agent: x.agent, action: x.action, ms: x.ms, note: x.note, error: x.error, skipped: x.skipped })), answer: vt.answer ? { input: vt.answer.input, output: vt.answer.output } : null };
  // asks from the first version (one conversation_add_message per step) keep their trace in messages
  const msgs = (g.messages || []).map(m => ({ m, d: parseMeta(m.metadata) })).filter(x => x.d.kind === 'vt_trace').sort((a, b) => a.d.step - b.d.step);
  const ans = msgs.find(x => x.d.action === 'answer');
  return { conversation: conv, via: msgs.length ? 'conversation_add_message' : null, message_count: g.message_count ?? msgs.length, expected, got: msgs.length, writing: !!w && !wrote, wrote,
    steps: msgs.filter(x => x.d.action !== 'answer').map(x => ({ agent: x.d.agent, action: x.d.action, ms: x.d.ms, note: x.d.note, error: x.d.error, skipped: x.d.skipped, message_id: x.m.message_id })),
    answer: ans ? { input: ans.m.input, output: ans.m.output, message_id: ans.m.message_id } : null };
}
