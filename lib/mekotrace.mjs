// Each ask's decision trace, written into that ask's own Meko conversation and read back from there.
// One conversation_add_message per trace step, then one for the answer, then track_token_usage under the same
// conversation trace (0 tokens when no model was called). Meko queues these writes: they show in conversation_get a
// few seconds later (measured 4-8 s), so the writes run after the answer is sent and the card polls for them.
// The same trace is also kept in AMP Postgres (vt_asks.trace), which the card shows until Meko has every step.
import { call, callSafe } from './meko.mjs';
const writing = new Map();
const stepText = t => [t.note, t.error && 'error: ' + t.error, t.skipped && 'skipped: ' + t.skipped, t.memory_id && 'memory ' + t.memory_id, t.ms != null && t.ms + ' ms'].filter(Boolean).join('; ') || 'done';
export function answerLine(res) {
  const L = res.learning;
  if (res.outcome === 'PROVEN') return 'PROVEN: ' + (res.verdict === 'BUG' ? 'bug present' : 'bug gone') + ' on ' + res.release + ', from a real run on that build' + (L ? '; read from Meko Learning ' + L.memory_id + ' (' + (L.state === 'promoted' ? 'Collective Memory' : L.state === 'private' ? 'private, not yet approved for the team' : L.state) + ', via ' + L.from + ')' : '') + '.';
  if (res.outcome === 'UNPROVEN') return 'UNPROVEN on ' + res.release + ': ' + (res.verdict || 'unknown') + '. ' + String(res.why || '').slice(0, 400) + (res.job ? ' Prover job #' + res.job + ' queued.' : '');
  if (res.outcome === 'NOT_A_BUG') return 'NOT A BUG: ' + res.why;
  if (res.outcome === 'NO_MATCH') return 'NO MATCH: ' + res.message + (res.matched?.meko_best ? ' Meko best match: #' + res.matched.meko_best.n + '.' : '');
  return String(res.outcome) + ': ' + String(res.answer || res.why || '').slice(0, 400);
}
export function writeTrace(DP, conv, agent, question, res) {
  if (!conv || !res?.trace) return null;
  const n = res.trace.length + 1, md = x => JSON.stringify({ kind: 'vt_trace', ask_id: res.ask_id ?? null, of: n, ...x });
  const p = (async () => {
    const ids = await Promise.all(res.trace.map((t, i) => call('conversation_add_message', { conversation_id: conv, agent_id: agent, datapack_id: DP,
      input: 'step ' + (i + 1) + ' of ' + n + ': ' + t.action, output: stepText(t),
      metadata: md({ step: i + 1, agent: t.agent, action: t.action, ms: t.ms ?? null, note: t.note || null, error: t.error || null, skipped: t.skipped || null, tool: t.tool || null, memory_id: t.memory_id || null }) })
      .then(r => r?.message_id || null).catch(e => { console.error('trace step', String(e.message).slice(0, 200)); return null; })));
    const last = await callSafe('conversation_add_message', { conversation_id: conv, agent_id: agent, datapack_id: DP, input: String(question).slice(0, 1500), output: answerLine(res),
      metadata: md({ step: n, action: 'answer', outcome: res.outcome, verdict: res.verdict ?? null, ms: res.ms ?? null, tokens: res.tokens || 0 }) }, 'input')
      .then(r => r?.message_id || null).catch(e => { console.error('trace answer', String(e.message).slice(0, 200)); return null; });
    let tracked = false;
    try { await call('track_token_usage', { conversation_id: conv, datapack_id: DP, name: res.tokens ? 'LLM Response' : 'LLM Response (no model call)', model: res.model || null, input_tokens: res.tokens || 0, output_tokens: 0, message_id: last }); tracked = true; } catch (e) { console.error('trace tokens', String(e.message).slice(0, 200)); }
    return { written: ids.filter(Boolean).length + (last ? 1 : 0), of: n, tracked };
  })();
  writing.set(conv, p); setTimeout(() => writing.delete(conv), 180e3).unref?.();
  return p;
}
// read the trace back from Meko; null steps when Meko has none yet (the caller shows the AMP copy)
export async function readTrace(DP, conv, agent, expected) {
  const w = writing.get(conv); let wrote = null;
  if (w) wrote = await Promise.race([w, new Promise(ok => setTimeout(() => ok(null), 15000))]);
  const g = await call('conversation_get', { conversation_id: conv, agent_id: agent, datapack_id: DP, include_messages: true, limit: 100 });
  if (g?.error) throw new Error('Meko conversation_get: ' + g.error);
  const md = m => { let x = m.metadata; if (typeof x === 'string') { try { x = JSON.parse(x); } catch { x = null; } } return x || {}; };
  const msgs = (g.messages || []).map(m => ({ m, d: md(m) })).filter(x => x.d.kind === 'vt_trace').sort((a, b) => a.d.step - b.d.step);
  const ans = msgs.find(x => x.d.action === 'answer');
  return { conversation: conv, message_count: g.message_count ?? msgs.length, expected, got: msgs.length, writing: !!w && !wrote, wrote,
    steps: msgs.filter(x => x.d.action !== 'answer').map(x => ({ agent: x.d.agent, action: x.d.action, ms: x.d.ms, note: x.d.note, error: x.d.error, skipped: x.d.skipped, message_id: x.m.message_id })),
    answer: ans ? { input: ans.m.input, output: ans.m.output, message_id: ans.m.message_id } : null };
}
