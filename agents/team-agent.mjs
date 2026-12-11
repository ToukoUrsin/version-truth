#!/usr/bin/env node
// A second agent, outside the web app: a plain MCP client that knows nothing but the team's Collective Memory
// in the release-proofs datapack. It answers "is bug X in release Y?" only from promoted Learnings, and says so when there is none.
// usage: MEKO_API_KEY=... LLM_API_KEY=... node agents/team-agent.mjs "is #24819 in 2024.1.5.0?"
import { call } from '../lib/meko.mjs';
import { chat } from '../lib/llm.mjs';
import { collective, parseLearning } from '../lib/collective.mjs';
const DP = process.env.MEKO_DATAPACK || 'db0206e2-2e7c-47b2-a580-3d0e367c10c6';
const question = process.argv.slice(2).join(' ').trim();
if (!question) { console.error('usage: node agents/team-agent.mjs "is #24819 in 2024.1.5.0?"'); process.exit(2); }
const t0 = Date.now(), log = (...a) => console.log('  [' + String(Date.now() - t0).padStart(5) + ' ms]', ...a);
const conv = (await call('conversation_create', { agent_id: 'team-agent', datapack_id: DP, title: 'team-agent: ' + question.slice(0, 80) })).id;
log('meko conversation_create', conv.slice(0, 8));
const all = await collective(DP, conv, { fresh: true });
const mine = all.filter(m => /^yugabyte-db #/.test(m.text));
log('meko memory_get_all(promoted=true):', mine.length, 'Learnings in Collective Memory');
const n = +(question.match(/#?(\d{4,6})/) || [])[1] || null;
const rel = (question.match(/\d+\.\d+\.\d+\.\d+/) || [])[0] || null;
// newest first: a re-run writes a new Learning that supersedes the old one (promoted memories are never edited)
let hits = n ? mine.filter(m => parseLearning(m.text).issue === n).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))) : [];
if (!hits.length) {
  const r = await call('knowledgebase_search', { query: question, datapack_id: DP, conversation_id: conv, limit: 3 });
  hits = (r.results || []).map(k => ({ text: k.chunk_text || k.content || k.text || '' })).filter(k => /^yugabyte-db #/.test(k.text) && (!n || parseLearning(k.text).issue === n));
  log('meko knowledgebase_search:', hits.length, 'hits');
}
if (!hits.length) { console.log('\nNo team Learning covers ' + (n ? '#' + n : 'this') + '. Nothing in Collective Memory says, so I will not guess.'); process.exit(0); }
const L = hits[0].text, p = parseLearning(L);
if (rel && p.proven[rel]) {
  console.log('\nPROVEN (from team memory, no model call): #' + p.issue + ' on ' + rel + ' -> ' + (p.proven[rel] === 'BUG' ? 'the bug is present' : 'the bug is gone'));
  console.log('Learning:', L);
  process.exit(0);
}
const r = await chat([{ role: 'system', content: 'Answer only from the Learning given. If it does not cover the release asked about, say it is unproven for that release and name the releases it does cover.' }, { role: 'user', content: 'Learning:\n' + L + '\n\nQuestion: ' + question }], { max_tokens: 200 });
log('llm answered from the Learning,', (r.usage?.prompt_tokens || 0) + (r.usage?.completion_tokens || 0), 'tokens');
console.log('\n' + r.text.trim());
