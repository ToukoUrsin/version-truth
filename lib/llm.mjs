// LLM calls go through the hackathon relay (OpenAI-compatible, model forced to the cheapest tier, hard $ cap).
// When the relay cannot answer (spend cap, 5xx, timeout, network) chat() throws a ModelUnavailable error whose message is
// safe to show users; the upstream text stays in the server log only.
const BASE = process.env.LLM_BASE_URL || 'https://hk-llm-relay.fly.dev/v1';
const KEY = process.env.LLM_API_KEY || process.env.HK_RELAY_TOKEN_HACKEREARTH_CONTEXTCON_REMEMBER_EVERYTHING;
export const usage = { calls: 0, input: 0, output: 0 };
const MIN_GAP = +(process.env.LLM_MIN_GAP_MS || 0); let last = 0;
// a spend cap does not lift by retrying: after one, calls fail at once for a while instead of waiting on the relay
const CAP_COOLDOWN = +(process.env.LLM_CAP_COOLDOWN_MS || 30 * 60e3); let capUntil = 0;
const PER_CALL = +(process.env.LLM_TIMEOUT_MS || 120e3);
const WHY = { cap: 'live model checks are paused (budget used up)', timeout: 'no model right now (timed out)', upstream: 'no model right now (model service error)', network: 'no model right now (could not reach the model service)', rejected: 'no model right now (request rejected)' };
export class ModelUnavailable extends Error {
  constructor(reason, detail) { super(WHY[reason] || WHY.upstream); this.llm = true; this.reason = reason; this.detail = detail; }
}
// LLM_PAUSED (fly.toml): this demo's model budget is used up and will not be raised, so no call is made at all
export const modelDown = () => /^(1|true|yes|budget)$/i.test(process.env.LLM_PAUSED || '') || Date.now() < capUntil;
const fail = (reason, detail) => { console.error('llm ' + reason + ':', String(detail || '').slice(0, 400)); return new ModelUnavailable(reason, detail); };

// deadline (ms epoch): the whole call, retries included, gives up by then
export async function chat(messages, { max_tokens = 400, json = false, temperature, deadline } = {}) {
  if (modelDown()) throw new ModelUnavailable('cap', 'cap cooldown');
  const body = { model: 'gpt-6-luna', messages, max_tokens };
  if (json) body.response_format = { type: 'json_object' };
  if (temperature !== undefined) body.temperature = temperature;
  if (process.env.LLM_REASONING) body.reasoning_effort = process.env.LLM_REASONING;
  const left = () => (deadline ? deadline - Date.now() : Infinity);
  let lastErr = null;
  // interactive callers (a deadline) get few, short retries; batch scripts keep the patient ones
  const tries = deadline ? 3 : 8, step = deadline ? 1500 : 4000;
  for (let attempt = 0; attempt < tries; attempt++) {
    const wait = Math.max(0, last + MIN_GAP - Date.now()); last = Date.now() + wait;
    if (wait >= left()) break;
    if (wait) await new Promise(s => setTimeout(s, wait));
    let r, t;
    try {
      r = await fetch(BASE + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY }, body: JSON.stringify(body), signal: AbortSignal.timeout(Math.max(1, Math.min(PER_CALL, left()))) });
      t = await r.text();
    } catch (e) {
      const to = e.name === 'TimeoutError' || e.name === 'AbortError';
      lastErr = [to ? 'timeout' : 'network', to ? 'no answer in time' : String(e.cause?.code || e.message)];
      if (left() <= 0) break;
    }
    if (r && t !== undefined) {
      if (r.status === 402 || (r.status === 429 && /insufficient_quota|spend_limit|spend limit|billing|quota|budget/i.test(t))) { capUntil = Date.now() + CAP_COOLDOWN; throw fail('cap', r.status + ' ' + t); }
      if (r.status === 429 || r.status >= 500) lastErr = ['upstream', r.status + ' ' + t.slice(0, 300)];
      else {
        let d; try { d = JSON.parse(t); } catch { throw fail('upstream', r.status + ' not JSON: ' + t.slice(0, 300)); }
        if (!r.ok) throw fail('rejected', r.status + ' ' + t.slice(0, 300));
        usage.calls++; usage.input += d.usage?.prompt_tokens || 0; usage.output += d.usage?.completion_tokens || 0;
        const text = d.choices?.[0]?.message?.content || '';
        return { text, usage: d.usage, model: d.model };
      }
    }
    if (attempt === tries - 1) break;
    const back = step * (attempt + 1);
    if (back >= left()) break;
    await new Promise(s => setTimeout(s, back));
  }
  throw fail(lastErr ? lastErr[0] : 'timeout', lastErr ? lastErr[1] : 'deadline');
}
