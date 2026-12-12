#!/usr/bin/env node
// A second agent, outside the web app: a plain MCP client that knows nothing but the team's Collective Memory
// in the release-proofs datapack. It answers "is bug X in release Y?" only from promoted Learnings, and says so when there is none.
// usage: MEKO_API_KEY=... node agents/team-agent.mjs "is #24819 in 2024.1.5.0?"
import { teamAsk } from '../lib/team.mjs';
const question = process.argv.slice(2).join(' ').trim();
if (!question) { console.error('usage: node agents/team-agent.mjs "is #24819 in 2024.1.5.0?"'); process.exit(2); }
const r = await teamAsk(question, { fresh: true });
for (const t of r.trace) console.log('  [' + String(t.ms).padStart(5) + ' ms]', t.action, t.count != null ? t.count + ' Learnings' : '');
console.log('\n' + r.outcome + ' (' + r.tokens + ' model tokens): ' + r.answer);
for (const f of r.found || []) console.log('  #' + f.issue + (f.title ? ' ' + f.title : ''));
if (r.conditions?.length > 1) console.log('The run used these non-default settings: ' + r.conditions.join('; '));
if (r.learning) console.log('Learning ' + r.learning.memory_id + ':', r.learning.text);
