const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const K = v => v.split('.').map(Number);
const cmpV = (a, b) => { const x = K(a), y = K(b); for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
const lineOf = v => v.split('.').slice(0, 2).join('.');
const api = async (u, o, signal) => { const r = await fetch(u, { ...(o && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) }), signal }); const d = await r.json().catch(() => ({ error: 'The server answered with something that is not JSON (' + r.status + ').' })); if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status)); return d; };
const fmtMs = ms => ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s';
const ago = t => { const s = (Date.now() - new Date(t)) / 1000; return s < 90 ? 'just now' : s < 5400 ? Math.round(s / 60) + ' min ago' : s < 129600 ? Math.round(s / 3600) + ' h ago' : new Date(t).toISOString().slice(0, 10); };
const VWORD = { BUG: 'bug shows', OK: 'bug absent', NA: "can't test", UNCLEAR: "run didn't tell", MISSING: 'no run' };
let N = null;

// ---------- routing ----------
const views = ['ask', 'proofs', 'issue', 'curator', 'team'];
function route() {
  const p = location.pathname; let v = 'ask';
  if (p === '/numbers' || (p === '/' && location.hash === '#numbers')) v = 'numbers'; else if (p === '/proofs') v = 'proofs'; else if (p === '/curator') v = 'curator'; else if (p === '/team') v = 'team'; else if (/^\/issue\/\d+$/.test(p)) v = 'issue';
  for (const x of views) $('#v-' + x).hidden = x !== v;
  $('#numbers').hidden = v !== 'numbers';
  document.querySelectorAll('nav.tabs a').forEach(a => { if (a.dataset.tab === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (v === 'proofs') loadProofs();
  if (v === 'issue') loadIssue(+p.split('/')[2]);
  if (v === 'curator') loadCurator();
  if (v === 'team') loadTeam();
  if (v === 'ask') { const q = new URLSearchParams(location.search); if (q.get('issue') && q.get('release')) { $('#ref').value = q.get('issue'); $('#release').value = q.get('release'); run(); } else if (!$('#answer').innerHTML) showDefault(); }
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-nav]'); if (!a || e.metaKey || e.ctrlKey) return;
  e.preventDefault(); history.pushState(null, '', a.getAttribute('href')); route(); scrollTo(0, 0);
});
addEventListener('popstate', route);

// ---------- ask ----------
const EXAMPLES = [
  { ref: '24819', release: '2024.1.5.0', note: 'proven: bug shows' },
  { ref: '24819', release: '2024.1.6.0', note: 'proven: fixed' },
];
function renderExamples() { $('#examples').innerHTML = '<span class="hint try">Try:</span>' + EXAMPLES.map((x, i) => '<button type="button" data-i="' + i + '">' + (x.ref ? '<b>#' + x.ref + '</b> on ' : 'pasted report on ') + '<b>' + x.release + '</b> <span class="hint">' + x.note + '</span></button>').join(''); }
renderExamples();
fetch('/api/status').then(r => r.ok ? r.json() : null).then(s => { if (s?.model === 'paused' && $('#paused')) { $('#paused').textContent = s.line; $('#paused').hidden = false; } }).catch(() => {});
$('#answer').addEventListener('click', e => { const b = e.target.closest('button[data-ask]'); if (!b) return; $('#ref').value = b.dataset.ask; $('#pasteBox').open = false; run(); });
$('#examples').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const x = EXAMPLES[+b.dataset.i]; $('#ref').value = x.ref || ''; $('#release').value = x.release; $('#text').value = x.text || ''; $('#pasteBox').open = !!x.text; run(); });
$('#askForm').addEventListener('submit', e => { e.preventDefault(); run(); });
// first screen: a real answer recorded from this app, so the result is visible before anyone types
async function showDefault() {
  try { const r = await (await fetch('/default.json')).json(); if ($('#answer').innerHTML) return; shownExample = true; $('#answer').innerHTML = shown = '<div class="example"><p class="recorded"><b>Example:</b> a real answer recorded ' + esc(String(r.recorded_at).slice(0, 10)) + ', not your question.' + (r.learning_recorded ? ' A newer run has since replaced its Learning (' + esc(r.learning_recorded.slice(0, 8)) + '), so the current one is shown.' : '') + ' <a href="/?issue=' + r.issue.issue + '&release=' + esc(r.release) + '" data-nav>Run it live</a> or ask your own.</p>' + card(r) + '</div>'; scrollLogs($('#answer')); loadTraces($('#answer')); } catch {}
}
// a new ask supersedes the one still waiting: its request is aborted and its answer never lands
let pending = null, shown = '', shownExample = false;
async function run() {
  $('#err').textContent = '';
  const ref = $('#ref').value.trim(), text = $('#pasteBox').open ? $('#text').value.trim() : '', release = $('#release').value.trim();
  // a bad or empty question never wipes the answer on screen: say what is wrong next to the field, in view
  const keep = shown && !shownExample ? ' Your last answer stays above.' : '';
  const fail = (msg, field) => { $('#err').textContent = msg + keep; field.focus({ preventScroll: true }); $('#err').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  if (!ref && !text && !release) return fail('Type a yugabyte-db issue number or link (or paste the bug report below) and your release, for example 24819 and 2024.1.5.0.', $('#ref'));
  if (!release) return fail('Name your release, for example 2024.2.2.5.', $('#release'));
  if (!ref && !text) return fail('Give an issue number, or open "paste the bug report" and paste it.', $('#ref'));
  pending?.abort();
  const ctl = pending = new AbortController(), slow = setTimeout(() => ctl.abort(), 60e3);
  $('#answer').innerHTML = '<div class="card"><div class="spinner"><i></i>Reading Meko memory for ' + (ref ? '#' + esc(ref.replace(/^#/, '')) : 'your report') + ' on ' + esc(release) + '...</div></div>';
  try { const r = await api('/api/ask', { ref: text ? '' : ref, text, release }, ctl.signal); if (pending !== ctl) return; shownExample = false; $('#answer').innerHTML = shown = card(r);
    if (!text && r.issue?.issue) { const u = '/?issue=' + r.issue.issue + '&release=' + encodeURIComponent(r.release); if (location.pathname + location.search !== u) history.pushState(null, '', u); } scrollLogs($('#answer')); loadTraces($('#answer')); $('#answer').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  catch (e) { if (pending !== ctl) return; const msg = ctl.signal.aborted ? 'No answer within a minute. Try again shortly.' : e.message; $('#answer').innerHTML = shown; scrollLogs($('#answer')); loadTraces($('#answer')); fail(msg, /release/i.test(msg) ? $('#release') : $('#ref')); }
  finally { clearTimeout(slow); if (pending === ctl) pending = null; }
}

function stripHtml(strip, ask, small, big) {
  const byLine = new Map();
  for (const s of strip) { if (!byLine.has(s.line)) byLine.set(s.line, []); byLine.get(s.line).push(s); }
  if (ask && !strip.some(s => s.release === ask)) { const l = lineOf(ask); if (!byLine.has(l)) byLine.set(l, []); byLine.get(l).push({ release: ask, line: l, verdict: 'GAP' }); byLine.get(l).sort((a, b) => cmpV(a.release, b.release)); }
  const lines = [...byLine.entries()].sort((a, b) => cmpV(a[0] + '.0.0', b[0] + '.0.0'));
  let k = 0;
  return '<div class="strip' + (big ? ' big' : '') + '">' + lines.map(([l, a]) => '<div class="line">' + '<span class="lname">' + esc(l) + '</span>' + '<div class="cells">' + a.map(s =>
    '<span class="cell ' + (s.verdict === 'GAP' ? 'gap' : s.verdict) + (s.release === ask ? ' ask' : '') + '" style="--i:' + (k++) + '" title="' + esc(s.release + ': ' + (s.verdict === 'GAP' ? 'never run, your release' : VWORD[s.verdict] || s.verdict) + (s.secs != null ? ' (' + s.secs + ' s run)' : '')) + '">' + (small ? '' : esc(s.release.slice(s.line.length + 1))) + '</span>').join('') + '</div></div>').join('') + '</div>';
}
const isBug = labels => !Array.isArray(labels) || labels.includes('kind/bug');
function fixChips(w, labels) { const bug = isBug(labels); return w && w.length ? '<div class="fixes"><span class="fl">' + (bug ? 'Bug gone in' : 'Changed in') + '</span>' + w.map(x => '<span class="fix" title="first ' + (bug ? 'fixed' : 'changed') + ' release on the ' + esc(x.line) + ' line"><b>' + esc(x.first_ok) + '</b></span>').join('') + '</div>' : ''; }
function windowsHtml(w) { return (w || []).map(x => '<div class="window">Fixed on the <b>' + esc(x.line) + '</b> line between <b>' + esc(x.last_bug) + '</b> (bug shows) and <b>' + esc(x.first_ok) + '</b> (bug gone).</div>').join(''); }

function card(r) {
  // no model to pick the match: list what search found, each a one-click ask on the same release; nothing is matched for the user
  const C = r.outcome === 'NO_MATCH' && r.no_model ? r.matched?.candidates || [] : null;
  const MB = C && r.matched?.meko_best;
  if (r.outcome === 'NO_MATCH') return '<article class="card"><div class="card-head"><div class="stamp UNPROVEN">NO MATCH</div><div><div class="verdict unknown">' + (C ? 'No automatic match' : 'Not a bug we have run') + '</div><div class="sub">' + esc(r.message) +
    (MB ? '<p class="mekobest"><b>Meko\'s best match: #' + MB.n + '</b> (no model check)' + (MB.title ? ' <span class="hint">' + esc(MB.title) + '</span>' : '') + '<br><span class="hint">' + esc(MB.why) + '.</span> <button type="button" class="linkbtn" data-ask="' + MB.n + '">Ask about #' + MB.n + ' on ' + esc(r.release) + '</button></p>' : '') +
    (C ? (C.length ? '<ol class="cands">' + C.map((c, i) => '<li>' + (i === 0 ? '<span class="bestsearch">best match by search, not a verdict</span>' : '') + '<button type="button" class="linkbtn" data-ask="' + c.n + '">#' + c.n + (c.title ? ' ' + esc(c.title) : '') + '</button> <span class="hint">found by ' + (c.sources ? c.sources.map(s => esc(s.from) + ' rank ' + s.rank).join(', ') : esc(c.from)) + '</span></li>').join('') + '</ol>' + (r.matched?.ranking ? '<p class="hint">Ordered by ' + esc(r.matched.ranking) + ': an issue several searches found ranks higher.</p>' : '') : '') : r.matched?.why ? '<br><span class="hint">' + esc(r.matched.why) + '</span>' : '') + '</div></div><div class="speed"><b>' + fmtMs(r.ms) + '</b>' + (r.tokens ? r.tokens + ' model tokens' : 'no model call') + '</div></div>' + traceDetails(r) + '</article>';
  const iss = r.issue, n = iss?.issue;
  if (r.outcome === 'NOT_A_BUG') return '<article class="card"><div class="card-head"><div class="stamp UNPROVEN">NOT A BUG</div><div><div class="verdict unknown">Feature request, not a bug: nothing to prove on <span class="rel">' + esc(r.release) + '</span></div><div class="sub">' + esc(r.why) + '<br><span class="hint">' + (iss?.title ? '<a href="' + esc(iss.url) + '" target="_blank" rel="noopener">#' + n + ' ' + esc(iss.title) + '</a>' : '#' + n) + '</span></div></div><div class="speed"><b>' + fmtMs(r.ms) + '</b>no model call</div></div>' + traceDetails(r) + '</article>';
  const title = iss?.title ? '<a href="' + esc(iss.url) + '" target="_blank" rel="noopener">#' + n + ' ' + esc(iss.title) + '</a>' : n ? '#' + n : 'your pasted report';
  let verdict, sub, stampNote = '';
  if (r.outcome === 'PROVEN') {
    // a run with non-default settings proves the verdict only with them, so the headline names them
    const cs = r.conditions || [], withC = cs.length === 1 ? ' <span class="cond">with <code>' + esc(cs[0]) + '</code></span>' : cs.length > 1 ? ' <span class="cond">with ' + cs.length + ' non-default settings</span>' : '';
    if (r.learning?.state === 'private') stampNote = 'not yet approved';
    verdict = r.verdict === 'BUG' ? 'Bug present in <span class="rel">' + esc(r.release) + '</span>' + withC : 'Not in <span class="rel">' + esc(r.release) + '</span>' + withC + ': the bug is gone there';
    sub = (cs.length > 1 ? '<ul class="conds">' + cs.map(c => '<li><code>' + esc(c) + '</code></li>').join('') + '</ul>' : '') + 'A script built from the reporter\'s SQL ran on the real ' + esc(r.release) + ' build and the bug ' + (r.verdict === 'BUG' ? 'showed' : 'did not show') + '.';
    if (r.switched_line) sub += '<br><span class="hint">' + esc(r.switched_line) + '</span>';
    // a self-check statement that errored: said up front, not only under "How we know"
    if (r.selfcheck?.errored?.length) sub += '<br><span class="hint"><b>' + (r.selfcheck.lines?.length ? 'One self-check statement failed to run' : 'Self-check failed to run') + '; verdict from the judge\'s reading of the output.</b> Details under "How we know".</span>';
    // proven by the runs, but its Learning is still private: say plainly who can read it
    if (r.learning?.state === 'private') sub += '<p class="notapproved"><span class="tag private">not yet approved</span> <b>PROVEN by runs; not yet approved for the team.</b> Only this answering agent reads its Learning (private memory). The team agent and other agents read only approved Learnings in Collective Memory, so they will not use it until the checker or the curator approves it.</p>';
  } else {
    const w = r.verdict === 'present' ? 'probably present in' : r.verdict === 'absent' ? 'probably not in' : 'no answer for';
    verdict = 'Unproven: ' + w + ' <span class="rel">' + esc(r.release) + '</span>';
    // what the run on this release showed, said once (UNCLEAR is "the run didn't tell"; NA is "can't test there")
    const ranWhy = { UNCLEAR: 'the run didn\'t tell', NA: 'the bug can\'t be tested there' }[r.nearest?.ran] || (r.nearest?.ran ? 'the run didn\'t tell (' + (VWORD[r.nearest.ran] || r.nearest.ran) + ')' : '');
    sub = (r.nearest?.ran ? 'The script ran on ' + esc(r.release) + ' but ' + esc(ranWhy) + ', so it proves nothing there' : 'No run on ' + esc(r.release) + ' yet') + (r.rejected ? ' (a curator rejected the last proof)' : '') + '.';
  }
  if (r.matched && !r.matched.issue) sub += '<br><span class="hint">Not the same bug as any proven issue: ' + esc(r.matched.why) + '</span>';
  const M = r.matched?.issue;
  const matchbar = M ? '<p class="matchbar">Your report was matched to <b>#' + M + '</b> by ' + esc(r.matched.found_by || 'search') + ' + a model pick: a guess, so check it. The ' + esc(r.outcome) + ' verdict below is for #' + M + ', not proof about your own report.' + (r.matched.why ? ' <span class="hint">Why the model picked it: ' + esc(r.matched.why) + '</span>' : '') + '</p>' : '';
  const left = [];
  if (r.strip) left.push('<section class="block"><p class="eyebrow">Every release we ran it on</p>' + stripHtml(r.strip, r.release, false, true) +
    '<div class="strip-legend">' + [['BUG','bug shows'],['OK','bug absent'],['NA','can\'t test there'],['UNCLEAR','run didn\'t tell']].filter(([k]) => r.strip.some(s => s.verdict === k)).map(([k, w]) => '<span><i class="c ' + k + '"></i>' + w + '</span>').join('') + (r.outcome === 'UNPROVEN' && !r.strip.some(s => s.release === r.release) ? '<span><i class="c" style="border:2px dashed var(--unp)"></i>your release, never run</span>' : '') + '</div>' + fixChips(iss?.windows, iss?.labels) + '</section>');
  if (r.settings?.length) left.push(settingsHtml(r.settings, r.outcome === 'PROVEN', r.switched));
  const how = [];
  if (r.outcome === 'PROVEN') {
    how.push('<section class="block"><p class="eyebrow">The run on ' + esc(r.release) + (r.run.secs != null ? ' · ' + r.run.secs + ' s' : '') + '</p><pre class="log">' + logHtml(r.run.excerpt, r.verdict) + '</pre>' +
      (r.selfcheck?.disagrees ? '<p class="warnline">The script\'s own self-check printed "' + esc(r.selfcheck.lines[0]) + '", which says the opposite. The verdict rests on the judge\'s reading of the direct output above, not on that line; read both.</p>' : '') +
      (r.selfcheck?.errored?.length ? '<p class="warnline">' + (r.selfcheck.lines?.length ? 'One self-check statement failed to run' : 'Self-check failed to run') + ' (script line ' + r.selfcheck.errored[0].line + ': ERROR: ' + esc(r.selfcheck.errored[0].error) + ')' + (r.selfcheck.lines?.length && !r.selfcheck.disagrees ? '; another self-check printed "' + esc(r.selfcheck.lines[0]) + '"' : '') + '. Verdict from the judge\'s reading of the output.</p>'
        : r.selfcheck?.lines?.length && !r.selfcheck.disagrees ? '<p class="hint">The script\'s own self-check printed "' + esc(r.selfcheck.lines[0]) + '", which agrees with the verdict.</p>' : '') + (r.judge_read ? '<p class="hint judge-read"><b>What the judge read in the runs:</b> ' + esc(r.judge_read) + '</p>' : '') + (r.script_note ? '<p class="hint judge-read">' + esc(r.script_note) + '</p>' : '') +
      (r.script ? '<details class="script"><summary>The SQL the prover built from the issue thread</summary><pre class="log">' + esc(r.script) + '</pre></details>' : '') + '</section>');
  } else {
    left.push('<section class="block"><div class="model-answer">' + (r.no_model ? (r.nocontrol ? '<span class="warn">RUN ON THIS BUILD, BUT NO CONTROL</span><p><b>No answer.</b> ' + esc(r.why) + '</p>'
        : r.lean ? '<span class="warn">A LEAN FROM NEARBY RUNS, NOT A RUN ON THIS BUILD</span><p><b>Lean: ' + esc(r.verdict) + '</b>. ' + esc(r.why) + '</p>'
        : '<span class="warn">NO RUN ON THIS BUILD YET</span><p><b>No answer yet.</b></p>') + '<p class="hint">' + (r.no_model_why ? 'No model guess: ' + esc(r.no_model_why) + '.' : 'No model guess right now.') + '</p>' : r.nocontrol ? '<span class="warn">RUN ON THIS BUILD, BUT NO CONTROL</span><p><b>No answer.</b> ' + esc(r.why) + '</p><p class="hint">For what it is worth, the model read the thread and guessed ' + esc(r.model_guess.answer) + '.</p>' : r.model_guess ? '<span class="warn">A LEAN FROM NEARBY RUNS, NOT A RUN ON THIS BUILD</span><p><b>Lean: ' + esc(r.verdict) + '</b>. ' + esc(r.why) + '</p><p class="hint">The model read the thread and guessed ' + esc(r.model_guess.answer) + ': ' + esc(r.model_guess.why) + '</p>' : '<span class="warn">A GUESS, NOT A RUN · THE MODEL READ THE THREAD</span><p><b>Model\'s guess: ' + esc(r.verdict) + '</b>. ' + esc(r.why) + '</p>') +
      (r.cached_guess ? '<p class="hint">Cached guess: the model gave this ' + esc(ago(r.cached_guess.at)) + ' (' + r.cached_guess.tokens + ' tokens then); asking again makes no new model call.</p>' : '') +
      '<p class="hint">' + (N?.unproven && !r.no_model ? 'In our test, a plain guess (claude-sonnet-4-6) was right ' + Math.round(N.unproven.acc * 100) + '% of the time; proven answers ' + Math.round(N.proven.acc * 100) + '%. This guess comes from a smaller model' + (r.model ? ' (' + esc(r.model) + ')' : '') + ', told the runs on other builds.' : '') + '</p></div>' +
      (r.job ? '<div class="queued"><span class="dot"></span>Queued prover job <b class="mono">#' + esc(r.job) + '</b>: run ' + (n ? '#' + n : 'this report') + ' on ' + esc(r.release) + '. <a href="/team" data-nav>See the queue</a></div>' : '') + (r.norun ? '<div class="queued">' + esc(r.norun) + '</div>' : '') +
      (r.nearest && (r.nearest.below || r.nearest.above) ? '<p class="hint" style="margin-top:12px">Nearest proven runs on the ' + esc(lineOf(r.release)) + ' line: ' + [r.nearest.below && esc(r.nearest.below[0]) + ' ' + VWORD[r.nearest.below[1]], r.nearest.above && esc(r.nearest.above[0]) + ' ' + VWORD[r.nearest.above[1]]].filter(Boolean).join(', ') + '. ' + (r.nearest.ran ? 'The run on ' + esc(r.release) + ' didn\'t tell' : 'No run on ' + esc(r.release) + ' yet' + (r.job ? '; one is queued' : '')) + '. Until then, ' + (r.no_model ? (r.lean ? 'only the lean above' : 'no answer') : 'only the guess above') + '.</p>' : '') +
      (r.nearest?.below && r.nearest?.above && r.nearest.below[1] === r.nearest.above[1] && ((r.nearest.below[1] === 'BUG' && r.verdict === 'absent') || (r.nearest.below[1] === 'OK' && r.verdict === 'present')) ? '<p class="warnline">The guess disagrees with the runs on both sides of ' + esc(r.release) + ' on this line (' + VWORD[r.nearest.below[1]] + ' on ' + esc(r.nearest.below[0]) + ' and ' + esc(r.nearest.above[0]) + '). Trust the runs more than the guess.</p>' : '') + '</section>');
  }
  const right = how;
  if (r.learning) {
    const L = r.learning, zone = L.state === 'promoted' ? '<span class="zone promoted">Collective Memory</span>' : L.state === 'rejected' ? '<span class="zone rejected">rejected</span>' : '<span class="zone private">private · awaiting curator</span>';
    right.push('<section class="block mem"><p class="eyebrow">' + (r.outcome === 'PROVEN' ? 'Meko Learning the answer came from' : 'What Meko remembers about this issue') + '</p>' + zone + '<div class="memtext ' + (L.state === 'promoted' ? '' : 'private') + '">' + esc(L.text) + '</div>' +
      '<div class="hint mono">memory ' + esc(L.memory_id.slice(0, 8)) + ' · written ' + esc(ago(L.written_at)) + (L.decided_at ? ' · ' + esc(L.state) + ' ' + esc(ago(L.decided_at)) + ' by ' + esc(L.decided_by) : '') + ' · read from ' + esc(L.from) + '</div>' +
      (L.state === 'private' ? '<p class="hint">Private memory: the answering agent reads it; the team agent reads only Collective Memory, so it will not use this Learning until the checker or the curator approves it. <a href="/curator" data-nav>See it on the Curator page</a></p>' : '') + '</section>');
  } else right.push('<section class="block mem"><p class="eyebrow">Meko memory</p><p class="hint">No Learning for ' + (n ? '#' + n : 'this report') + ' yet: nothing has been proven, so nothing is remembered as true.</p></section>');
  // the trace is written into this ask's Meko conversation after the answer; the card reads it back (conversation_get)
  right.push(traceBox(r));
  const L_ = r.learning;
  const prov = L_ ? '<p class="prov"><span class="zone ' + (L_.state === 'promoted' ? 'promoted' : L_.state === 'rejected' ? 'rejected' : 'private') + '">' + (L_.state === 'promoted' ? 'Collective Memory' : L_.state === 'rejected' ? 'rejected' : 'private memory') + '</span> ' + (r.outcome === 'PROVEN' ? (L_.state === 'private' ? 'Answer read from this agent\'s private Meko Learning (not yet approved for the team)' : 'Answer read from Meko Learning') : 'Meko remembers this issue:') + ' <span class="mono">' + esc(L_.memory_id.slice(0, 8)) + '</span> · ' + (r.tokens ? r.tokens + ' model tokens' : '0 model tokens') + '</p>' : '';
  return '<article class="card">' + matchbar + '<div class="card-head"><div class="stamp ' + r.outcome + '">' + r.outcome + (M ? '<small>for #' + M + '</small>' : '') + (stampNote ? '<small>' + stampNote + '</small>' : '') + '</div><div><div class="verdict ' + esc(r.verdict) + '">' + (M ? '#' + M + ': ' : '') + verdict + '</div><div class="sub">' + sub + '</div></div>' +
    '<div class="speed"><b>' + fmtMs(r.ms) + '</b>' + (r.tokens ? r.tokens + ' model tokens' : 'no model call') + '</div></div><div class="card-main">' + left.join('') + '<p class="issue-line">' + title + '</p>' + prov +
    '<details class="how"><summary>How we know: ' + (r.outcome === 'PROVEN' ? 'the run, ' : '') + 'the Meko Learning, the decision trace</summary><div class="how-body">' + how.join('') + '</div></details></div></article>';
}

// what happened to trace writing, said the same way on the card, the Team page and the Numbers page
const TRACE_NOTE = 'Traces were written to the ask\'s Meko conversation until Meko\'s free-tier message quota ran out on 2026-12-17; since then the card shows the AMP copy and says why; older asks still read their trace from Meko.';
// the decision trace on its own (cards with no run or Learning to show), read back from Meko like the others
const traceDetails = r => r.trace?.length ? '<div class="card-main"><details class="how"><summary>How we know: the decision trace</summary><div class="how-body">' + traceBox(r) + '</div></details></div>' : '';
const traceBox = r => '<section class="block tracebox"' + (r.conversation ? ' data-conv="' + esc(r.conversation) + '"' : '') + '><p class="eyebrow">Decision trace</p><p class="hint tracesrc">' + (r.conversation ? 'AMP copy (vt_asks) for now; reading the trace back from Meko conversation <span class="mono">' + esc(r.conversation) + '</span>...' : 'AMP copy (vt_asks): this ask has no Meko conversation (Meko did not open one; the conversation_create step says why).') + '</p>' + traceList(r.trace) + '</section>';
const traceList = steps => '<ol class="trace">' + (steps || []).map(t => '<li class="' + (t.error ? 'err' : '') + '"><span class="who">' + esc(t.agent) + '</span><span class="what">' + esc(t.action) + (t.note ? ' <span class="hint">' + esc(t.note) + '</span>' : '') + (t.skipped ? ' <span class="hint">' + esc(t.skipped) + '</span>' : '') + (t.error ? ' <span class="hint">' + esc(t.error) + '</span>' : '') + '</span><span class="ms">' + (t.ms != null ? fmtMs(t.ms) : '') + '</span></li>').join('') + '</ol>';
// read each card's trace back from its Meko conversation; Meko queues writes (seconds), so poll a few times, else keep the AMP copy
function loadTraces(root) {
  root.querySelectorAll('.tracebox[data-conv]:not([data-state])').forEach(box => {
    box.dataset.state = 'reading'; const conv = box.dataset.conv; let tries = 0;
    const once = async () => {
      if (!box.isConnected) return;
      let t = null; try { t = await api('/api/trace/' + conv); } catch (e) { t = { from: 'amp', why: e.message }; }
      if (!box.isConnected) return;
      if (t.from === 'meko') { box.dataset.state = 'meko'; box.querySelector('.tracesrc').innerHTML = 'Trace read from Meko conversation <span class="mono">' + esc(conv) + '</span> (conversation_get: ' + t.steps.length + ' steps and the answer, one message each' + (t.answer ? '; the answer message says: ' + esc(t.answer.output) : '') + ').'; box.querySelector('ol.trace').outerHTML = traceList(t.steps); return; }
      if (++tries < 8 && !/failed|No ask|AMP only|refused|not in Meko|not read from there|did not land|no trace in this Meko conversation \(/.test(t.why || '')) { box.querySelector('.tracesrc').innerHTML = 'AMP copy (vt_asks) for now: ' + esc(t.why || 'waiting for Meko') + '. Reading Meko conversation <span class="mono">' + esc(conv) + '</span> again...'; return setTimeout(once, 3000); }
      box.dataset.state = 'amp'; box.querySelector('.tracesrc').innerHTML = 'AMP copy (vt_asks): ' + esc(t.why || 'Meko did not return this trace') + '. Meko conversation <span class="mono">' + esc(conv) + '</span>. ' + TRACE_NOTE;
    };
    setTimeout(once, 2500);
  });
}
// the session settings the script ran with (SET, SET LOCAL, set_config), from the proof: a verdict is known only under them
function settingsHtml(s, proven, sw) { const MAX = 8; if (proven && sw?.length) proven = 'The verdict holds with these settings; ' + sw.map(x => x.name).join(', ') + (sw.length > 1 ? ' are' : ' is') + ' switched within the script to compare results.'; return '<p class="ranwith"><code>Ran with: ' + s.slice(0, MAX).map(esc).join('; ') + (s.length > MAX ? '; and ' + (s.length - MAX) + ' more in the script' : '') + '</code> <span class="hint">' + (proven ? esc(proven === true ? 'The verdict holds with these settings.' : proven) : 'The runs on file used these settings.') + '</span></p>'; }
const HIT = /(WARNING|ERROR|FATAL|PANIC|server closed|terminated abnormally|\bBUG\b|wrong result|TRAP)/i;
function logHtml(t, v) { return String(t || '').split('\n').map(l => v !== 'OK' && v !== 'NA' && HIT.test(l) && !/^\s*(--|SET |SELECT |CREATE |INSERT |DROP |\\|Test complete|#|echo )/i.test(l) ? '<span class="hit">' + esc(l) + '</span>' : esc(l)).join('\n'); }
function scrollLogs(root) { root.querySelectorAll('pre.log').forEach(p => { const h = p.querySelector('.hit'); if (h && p.offsetParent) p.scrollTop = Math.max(0, h.offsetTop - p.offsetTop - 14 - 2 * 19); }); }
document.addEventListener('toggle', e => { if (e.target.matches && e.target.matches('details') && e.target.open) scrollLogs(e.target); }, true);
// ---------- proofs ----------
let proofsCache = null;
let proofsAll = false;
document.addEventListener('click', e => { if (e.target.id === 'moreProofs') { proofsAll = true; loadProofs(); } });
async function loadProofs() {
  if (!proofsCache) { $('#matrix').innerHTML = '<div class="spinner"><i></i>Loading proofs...</div>'; proofsCache = await api('/api/proofs'); }
  const { stats, proofs } = proofsCache;
  $('#proofStats').innerHTML = [['issues run', stats.issues], ['issues with a proof', stats.issues_with_proof], ['release builds run', stats.releases_run], ['script runs', stats.runs], ['proven (issue, release) verdicts', stats.proven_pairs]].map(([k, v]) => '<div><b>' + v + '</b>' + k + '</div>').join('');
  const rows = proofs.filter(p => p.strip.length).sort((a, b) => (b.windows.length - a.windows.length) || (b.strip.filter(s => s.verdict === 'BUG' || s.verdict === 'OK').length - a.strip.filter(s => s.verdict === 'BUG' || s.verdict === 'OK').length));
  const settled = p => !p.untelling && !p.not_bug && p.strip.some(s => s.verdict === 'BUG') && p.strip.some(s => s.verdict === 'OK');
  const LN = [...new Set(rows.flatMap(p => p.strip.map(s => s.line)))].sort((a, b) => cmpV(a + '.0.0', b + '.0.0'));
  const MX = Object.fromEntries(LN.map(l => [l, Math.max(1, ...rows.map(p => p.strip.filter(s => s.line === l).length))]));
  const cols = '64px minmax(0,1fr) ' + LN.map(l => Math.max(MX[l] * 19 + 4, 52) + 'px').join(' ');
  const head = '<div class="mhead" style="grid-template-columns:' + cols + '"><span></span><span>Issue</span>' + LN.map(l => '<span>' + esc(l) + '</span>').join('') + '</div>';
  const rowHtml = p => '<a class="mrow g" style="grid-template-columns:' + cols + '" href="/issue/' + p.issue + '" data-nav><span class="n">#' + p.issue + '</span><span class="t" title="' + esc(p.title) + '">' + esc(p.title) + '</span>' + LN.map(l => '<span class="gc">' + p.strip.filter(s => s.line === l).sort((a, b) => cmpV(a.release, b.release)).map(s => '<i class="cell ' + s.verdict + '" title="' + esc(s.release + ': ' + (VWORD[s.verdict] || s.verdict)) + '"></i>').join('') + '</span>').join('') + '<span class="mob">' + stripHtml(p.strip, null, true) + '</span></a>';
  const rest = rows.filter(p => !settled(p));
  const S_ = rows.filter(settled), shownP = proofsAll ? S_ : S_.slice(0, 20);
  $('#matrix').innerHTML = head + shownP.map(rowHtml).join('') + (S_.length > shownP.length ? '<button class="ghost more" id="moreProofs">Show all ' + S_.length + ' proven issues</button>' : '') + (rest.length ? '<details class="fold"><summary>' + rest.length + ' more issues with runs but no proof (no run settled it, no control, or a feature request, not a bug)</summary>' + rest.map(rowHtml).join('') + '</details>' : '');
}
async function loadIssue(n) {
  $('#issueView').innerHTML = '<div class="spinner"><i></i>Loading #' + n + '...</div>';
  try {
    const p = await api('/api/proof/' + n);
    $('#issueView').innerHTML = '<div class="issue-head"><span class="n">yugabyte-db #' + n + '</span><h2 style="margin-top:6px">' + esc(p.title) + '</h2><p class="hint"><a href="' + esc(p.url) + '" target="_blank" rel="noopener">GitHub ↗</a> · Filed ' + esc(p.filed.slice(0, 10)) + (p.closed ? ' · closed ' + esc(p.closed.slice(0, 10)) : '') + ' · ' + p.attempts + ' prover attempt' + (p.attempts > 1 ? 's' : '') + '</p></div>' +
      (p.not_bug ? '<p class="err">Not a proof: ' + esc(p.not_bug.line) + ', so there is nothing to prove. Its runs show whether the requested behaviour is there, not whether a bug is.</p>' : '') + (p.untelling ? '<p class="err">Not a proof: ' + esc(p.untelling) + '</p>' : '') + '<div class="issue-strip">' + stripHtml(p.strip, null, false, true) + fixChips(p.windows, p.labels) + '</div>' +
      (p.settings?.length ? settingsHtml(p.settings, true).replace('The verdict holds with these settings.', 'Every verdict above holds with these settings.') : '') + (p.signature ? '<p class="hint">What means "bug shows" in the output: ' + esc(p.signature) + '</p>' : '') +
      '<h3 class="mt">Every run, newest release first</h3><div class="runs">' + (() => { const seen = new Set(); return p.strip.slice().reverse().map(s => { const open = s.verdict === 'BUG' && !seen.has(s.verdict) && seen.add(s.verdict); return '<details class="run"' + (open ? ' open' : '') + '><summary class="rh"><span class="v ' + s.verdict + '">' + s.verdict + '</span>' + esc(s.release) + '<span class="hint dur">' + (s.secs ? s.secs + ' s' : '') + '</span><a class="askrel" href="/?issue=' + n + '&release=' + esc(s.release) + '" data-nav>Ask about ' + esc(s.release) + '</a></summary><pre class="log">' + logHtml(p.runs[s.release].excerpt, s.verdict) + '</pre></details>'; }).join(''); })() + '</div>';
    scrollLogs($('#issueView'));
  } catch (e) { $('#issueView').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; }
}

// ---------- curator ----------
async function loadCurator() {
  $('#curatorList').innerHTML = '<div class="spinner"><i></i>Loading Learnings...</div>';
  const [{ learnings }] = await Promise.all([api('/api/curator'), proofsCache ? null : api('/api/proofs').then(x => proofsCache = x).catch(() => null)]);
  const byIss = new Map((proofsCache?.proofs || []).map(p => [String(p.issue), p]));
  const pend = learnings.filter(l => l.state === 'private');
  setPending(pend.length);
  const ord = { private: 0, promoted: 1, rejected: 2 }; learnings.sort((a, b) => (ord[a.state] ?? 3) - (ord[b.state] ?? 3));
  const SHOW = 5; const shown = curatorAll ? learnings : learnings.slice(0, SHOW);
  const short = t => String(t || '').replace(/^yugabyte-db #\d+ "[\s\S]*?": (?=verdicts)/, '').replace(/^verdicts proven by running the reporter's SQL on real YugabyteDB release builds\. /, '').replace(/\s*Scope:[^]*$/, '');
  $('#curatorList').innerHTML = (pend.length ? '<p class="waiting"><b>' + pend.length + '</b> waiting for a curator</p><div class="curname"><label for="curName">Your name</label><input id="curName" maxlength="40" autocomplete="name" value="' + esc(localStorage.getItem('curator') || '') + '" placeholder="signs every decision you make"><label for="curKey">Curator key</label><input id="curKey" type="password" autocomplete="off" value="' + esc(sessionStorage.getItem('curkey') || '') + '" placeholder="only the curator has it"><span class="err" id="curErr"></span></div><p class="hint">A promotion into Collective Memory cannot be undone in Meko, so only the curator, with the key, approves or rejects. Anyone can read every Learning and its runs.</p>' : '<p class="empty">Nothing waiting. Every Learning has been decided.</p>') + shown.map(l => {
    const p = byIss.get(String(l.issue));
    const zone = l.state === 'promoted' ? '<span class="zone promoted">in Collective Memory</span>' : l.state === 'rejected' ? '<span class="zone rejected">rejected</span>' : '<span class="zone private">private</span>';
    return '<div class="lcard" data-id="' + l.memory_id + '"><div><div class="ltitle">' + zone + ' <a href="/issue/' + l.issue + '" data-nav>#' + l.issue + ' ' + esc(l.title || '') + '</a></div>' + (p ? '<div class="tstrip">' + stripHtml(p.strip, null, true) + fixChips(p.windows, p.labels) + '</div>' : '<div class="ltext">' + esc(short(l.text)) + '</div>') + '<div class="meta">memory ' + l.memory_id.slice(0, 8) + ' · written by prover ' + ago(l.written_at) + (l.supersedes ? ' · supersedes ' + l.supersedes.slice(0, 8) + (l.prev_proven ? ' (' + Object.keys(l.prev_proven).length + ' release' + (Object.keys(l.prev_proven).length === 1 ? '' : 's') + ' then, ' + Object.keys(l.proven || {}).length + ' now)' : '') : '') + (l.decided_at ? ' · ' + l.state + ' ' + ago(l.decided_at) + ' by ' + esc(l.decided_by) : '') + (l.note ? ' · note: ' + esc(l.note) : '') + '</div></div>' +
      (p?.untelling && l.state === 'private' ? '<p class="warnline">No control yet: ' + esc(p.untelling) + ' Approving is off until a run shows both.</p>' : '') + (l.state === 'private' ? '<div class="acts"><a class="hint" href="/issue/' + l.issue + '" data-nav>read the runs</a><button class="approve' + (l === shown.find(x => x.state === 'private') ? ' first' : '') + '" data-act="approve"' + (p?.untelling ? ' disabled' : '') + '>Approve for the team</button><button class="reject" data-act="reject">Reject</button></div>' : '<div></div>') + '</div>';
  }).join('') + (learnings.length > shown.length ? '<button class="ghost more" id="moreLearnings">Show all ' + learnings.length + ' Learnings</button>' : '');
}
let curatorAll = false;
$('#curatorList').addEventListener('click', async e => {
  if (e.target.id === 'moreLearnings') { curatorAll = true; loadCurator(); return; }
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const c = b.closest('.lcard'), id = c.dataset.id, act = b.dataset.act;
  const who = ($('#curName')?.value || '').trim();
  if (who.length < 2) { $('#curErr').textContent = 'Type your name first: it signs the decision.'; $('#curName').focus(); return; }
  localStorage.setItem('curator', who);
  const key = ($('#curKey')?.value || '').trim();
  if (!key) { $('#curErr').textContent = 'Only the curator decides: enter the curator key.'; $('#curKey').focus(); return; }
  sessionStorage.setItem('curkey', key);
  $('#curErr').textContent = '';
  // the decision is made in a small form inside the card: a reason for a reject, a plain yes for a promotion
  c.querySelector('form.decide')?.remove();
  const f = document.createElement('form'); f.className = 'decide'; f.dataset.act = act; f.noValidate = true;
  f.innerHTML = act === 'reject'
    ? '<label for="why-' + id + '">Why reject? <span class="hint">kept with the decision</span></label><div class="drow"><input id="why-' + id + '" name="note" maxlength="500" autocomplete="off"><button type="submit" class="reject">Reject</button><button type="button" class="linkbtn" data-cancel>Cancel</button></div><p class="err" role="alert"></p>'
    : '<p>Promote into Collective Memory? Every member\'s agents will read it, and Meko cannot undo a promotion.</p><div class="drow"><button type="submit" class="approve">Promote</button><button type="button" class="linkbtn" data-cancel>Cancel</button></div><p class="err" role="alert"></p>';
  c.appendChild(f); (f.querySelector('input') || f.querySelector('button[type=submit]')).focus();
});
$('#curatorList').addEventListener('click', e => { const x = e.target.closest('[data-cancel]'); if (x) x.closest('form.decide').remove(); });
$('#curatorList').addEventListener('submit', async e => {
  const f = e.target.closest('form.decide'); if (!f) return; e.preventDefault();
  const c = f.closest('.lcard'), act = f.dataset.act, note = act === 'reject' ? f.note.value.trim() : '';
  const who = ($('#curName')?.value || '').trim(), key = ($('#curKey')?.value || '').trim(), msg = f.querySelector('.err');
  msg.textContent = '';
  if (who.length < 2 || !key) { msg.textContent = who.length < 2 ? 'Type your name above first: it signs the decision.' : 'Enter the curator key above first.'; return; }
  c.querySelectorAll('button').forEach(x => x.disabled = true);
  try { await api('/api/curator', { memory_id: c.dataset.id, action: act, note, curator: who, key }); proofsCache = null; loadCurator(); }
  catch (err) { msg.textContent = err.message; c.querySelectorAll('button').forEach(x => x.disabled = false); if (/curator key/i.test(err.message)) { $('#curKey').select(); $('#curKey').focus(); } }
});
function setPending(n) { const p = $('#pendingCount'); p.hidden = !n; p.textContent = n; }

// ---------- team ----------
function learnState(j) {
  const by = String(j.learning_decided_by || ''), st = j.learning_state || (j.result?.approved ? 'promoted' : 'private');
  const s = st === 'promoted' ? (by.startsWith('curator') ? 'promoted by the curator' : 'promoted by the checker (bug window clean)') : st === 'rejected' ? 'rejected by the curator' : 'private, waiting for the curator';
  return j.learning_superseded_by ? s + ', since replaced by a newer run' : s;
}
async function loadTeam() {
  $('#teamList').innerHTML = '<div class="spinner"><i></i>Reading Collective Memory from Meko...</div>';
  const [col, q] = await Promise.all([api('/api/collective').catch(e => ({ error: e.message })), api('/api/queue').catch(e => ({ error: e.message }))]);
  if (!proofsCache) proofsCache = await api('/api/proofs').catch(() => null);
  const byIss = new Map((proofsCache?.proofs || []).map(p => [String(p.issue), p]));
  if (!col.error) { const nw = new Map(); for (const l of col.learnings) { const k = String(l.issue), o = nw.get(k); if (!o || String(l.promoted_at) > String(o.promoted_at)) nw.set(k, l); } col.learnings = [...nw.values()].sort((a, b) => String(b.promoted_at).localeCompare(String(a.promoted_at))); }
  $('#teamList').innerHTML = col.error ? '<p class="err">' + esc(col.error) + '</p>' : !col.learnings.length ? '<p class="empty">No Learning has been promoted yet. <a href="/curator" data-nav>Promote one</a>.</p>' :
    '<p class="waiting"><b>' + col.learnings.length + '</b> proven bugs every agent can read</p>' + (col.note ? '<p class="hint countsnote">' + esc(col.note) + '</p>' : '') + '<div class="trows">' +
    col.learnings.map(l => { const p = byIss.get(String(l.issue));
      return '<div class="trow"><a class="ttl" href="/issue/' + l.issue + '" data-nav><span class="mono">#' + l.issue + '</span> ' + esc(p?.title || '') + '</a>' +
        (p ? '<div class="tstrip">' + stripHtml(p.strip, null, true) + fixChips(p.windows, p.labels) + '</div>' : '<div class="ltext">' + esc(l.text) + '</div>') +
        '<div class="meta">memory ' + l.id.slice(0, 8) + ' · written by ' + esc(l.agent) + ' · promoted ' + ago(l.promoted_at) + '</div></div>'; }).join('') + '</div>';
  renderLessons();
  if (q.error) { $('#queueList').innerHTML = '<p class="err">' + esc(q.error) + '</p>'; return; }
  const jobs = q.jobs.filter(j => j.state !== 'dropped'), filled = jobs.filter(j => j.state === 'done' && j.result?.judged_by), rest = jobs.filter(j => !filled.includes(j));
  $('#queueList').innerHTML = (filled.length ? '<ol class="filled">' + filled.map(j => { const r = j.result;
      return '<li><div class="fl1"><a href="/issue/' + j.issue + '" data-nav class="mono">#' + j.issue + '</a> on <b class="mono">' + esc(j.release) + '</b> <span class="fv ' + esc(r.verdict) + '">' + esc(r.verdict) + '</span> <span class="meta">asked ' + ago(j.at) + ' · ran ' + (r.secs ?? '?') + ' s on a fresh ' + esc(j.release) + ' node · ' + ago(j.done_at) + '</span></div>' +
        (r.why ? '<div class="fwhy">' + esc(r.why) + '</div>' : '') +
        '<div class="meta">' + (r.learning ? 'new Learning ' + r.learning.slice(0, 8) + (r.supersedes ? ' replaces ' + r.supersedes.slice(0, 8) : '') + ' · ' + learnState(j) : r.verdict === 'BUG' || r.verdict === 'OK' ? 'no control yet, so no Learning' : 'run did not settle it; stays unproven') + '</div></li>'; }).join('') + '</ol>' : '<p class="empty">No queued question has come back yet.</p>') +
    (rest.length ? '<details class="qmore"><summary>' + rest.length + ' other jobs (waiting, running, or could not run)</summary><div class="qwrap"><table class="q"><thead><tr><th>Job</th><th>Queued</th><th>Issue</th><th>Release</th><th>State</th></tr></thead><tbody>' + rest.map(j => '<tr><td class="mono">#' + j.id + '</td><td>' + ago(j.at) + '</td><td>' + (j.issue ? '<a href="/issue/' + j.issue + '" data-nav>#' + j.issue + '</a>' : esc(j.text || 'pasted report')) + '</td><td class="mono">' + esc(j.release) + '</td><td>' + esc(j.state) + (j.done_at ? ' ' + ago(j.done_at) : '') + (j.result?.why && j.state !== 'done' ? '<div class="meta">' + esc(String(j.result.why).replace(/^HARNESS: /, '')) + '</div>' : j.result?.verdict ? ' <span class="meta">' + esc(j.result.verdict) + '</span>' : '') + '</td></tr>').join('') + '</tbody></table></div></details>' : '');
    '<div class="qwrap"><table class="q"><thead><tr><th>Job</th><th>Queued</th><th>Issue</th><th>Release</th><th>State</th></tr></thead><tbody>' + q.jobs.map(j => '<tr><td class="mono">#' + j.id + '</td><td>' + ago(j.at) + '</td><td>' + (j.issue ? '<a href="/issue/' + j.issue + '" data-nav>#' + j.issue + '</a>' : esc(j.text || 'pasted report')) + '</td><td class="mono">' + esc(j.release) + '</td><td>' + esc(j.state) + (j.done_at ? ' ' + ago(j.done_at) : '') + '</td></tr>').join('') + '</tbody></table></div>';
}

async function renderLessons() {
  const [L, N] = await Promise.all([api('/api/lessons').catch(e => ({ error: e.message })), fetch('/numbers.json').then(r => r.json()).catch(() => null)]);
  if (L.error || !L.lessons?.length) { $('#lessonList').innerHTML = L.error ? '<p class="err">' + esc(L.error) + '</p>' : '<p class="empty">No lessons yet.</p>'; return; }
  const T = N?.lessons, on = L.lessons.filter(l => l.in_collective).length;
  const sg = x => (x > 0 ? '+' : '') + x;
  const res = T?.tests?.length ? '<div class="lres"><p><b>Tested before it was trusted.</b> Each test was pre-registered, on issues the lessons were never made from, first attempts only, scored against the release notes.</p><ul>' + T.tests.map(t => '<li><a href="https://github.com/ToukoUrsin/version-truth/blob/main/' + esc(t.prereg) + '" target="_blank" rel="noopener">' + esc(t.name) + '</a> (' + t.n_lessons + ' lessons, ' + t.issues + ' issues, ' + t.pairs + ' release pairs): right proofs <b>' + t.on.correct_proven + '</b> with lessons, <b>' + t.off.correct_proven + '</b> without (' + sg(t.diff_correct) + ', 95% CI ' + t.ci95_correct[0] + ' to ' + t.ci95_correct[1] + '); wrong proofs ' + t.on.wrong_proven + ' with, ' + t.off.wrong_proven + ' without. <b>' + (t.helps ? 'Helps.' : 'No proven help.') + '</b></li>').join('') + '</ul>' + (T.verdict ? '<p>' + esc(T.verdict) + '</p>' : '') + '</div>' : '';
  $('#lessonList').innerHTML = '<p class="hint">A lead agent read ' + (T?.n_failures ?? 'the') + ' first scripts that failed and wrote down what went wrong. Each lesson is a Meko memory, approved into Collective Memory (' + on + ' of ' + L.lessons.length + ' there now).</p>' + res +
    '<ol class="lessons">' + L.lessons.map((l, i) => '<li' + (i >= 4 ? ' class="more"' : '') + '>' + esc(l.text) + ' <span class="meta">from ' + (l.from_n ?? '?') + ' failures · memory ' + l.memory_id.slice(0, 8) + (l.in_collective ? ' · Collective Memory' : ' · removed from Collective Memory') + '</span></li>').join('') + '</ol>' +
    (L.lessons.length > 4 ? '<button class="linkbtn" id="lessonMore" type="button">Show all ' + L.lessons.length + ' lessons</button>' : '');
  $('#lessonMore')?.addEventListener('click', e => { $('#lessonList').classList.add('all'); e.target.remove(); });
}

let teamPending = null;
$('#teamAsk').addEventListener('submit', async e => {
  e.preventDefault(); $('#tqErr').textContent = '';
  // an empty question keeps the last answer, marked as the previous one (as on the Ask page)
  const qv = $('#tq').value.trim(); if (!qv) { const prev = $('#tqOut .tqa'); if (prev && !prev.querySelector('.prevq')) prev.insertAdjacentHTML('afterbegin', '<p class="prevq"><b>Previous answer</b>, to: ' + esc(prev.dataset.q) + '</p>'); $('#tqErr').textContent = 'Ask something, for example: is #24819 in 2024.1.5.0?' + (prev ? ' Your last answer stays below.' : ''); $('#tq').focus(); return; }
  teamPending?.abort(); const ctl = teamPending = new AbortController(), slow = setTimeout(() => ctl.abort(), 40e3);
  $('#tqOut').innerHTML = '<div class="spinner"><i></i>The team agent is reading Collective Memory...</div>';
  try {
    const r = await api('/api/team-ask', { question: qv }, ctl.signal); if (teamPending !== ctl) return;
    const cls = r.outcome === 'PROVEN' ? (r.verdict === 'BUG' ? 'BUG' : 'OK') : 'none';
    $('#tqOut').innerHTML = '<div class="tqa ' + cls + '" data-q="' + esc(qv) + '"><span class="stamp ' + (r.outcome === 'PROVEN' ? 'PROVEN' : 'UNPROVEN') + '">' + esc(r.outcome.replace(/_/g, ' ')) + '</span><p class="tqtext">' + esc(r.answer) + '</p>' +
      (r.conditions?.length > 1 ? '<ul class="conds">' + r.conditions.map(c => '<li><code>' + esc(c) + '</code></li>').join('') + '</ul>' : '') +
      // no issue number: the closest Learnings, each a button that asks again with its number (never a verdict)
      (r.found?.length ? '<ol class="cands">' + r.found.slice(0, 3).map(f => '<li><button type="button" class="linkbtn" data-tq="' + esc('is #' + f.issue + ' in ' + (r.release || '') + (r.release ? '?' : '')) + '">#' + f.issue + (f.title ? ' ' + esc(f.title) : '') + '</button></li>').join('') + '</ol>' : '') +
      (r.learning ? '<p class="hint mono">from Learning ' + esc(r.learning.memory_id.slice(0, 8)) + ' in Collective Memory</p>' : '') +
      '<ol class="trace">' + r.trace.map(t => '<li><span class="who">team-agent</span><span class="what">' + esc(t.action) + (t.current != null ? ' <span class="hint">' + t.count + ' promoted Learnings, ' + t.current + ' current</span>' + (t.note ? '<span class="hint tnote">' + esc(t.note) + '</span>' : '') : t.count != null ? ' <span class="hint">' + t.count + ' Learnings</span>' : '') + (t.hits != null ? ' <span class="hint">' + t.hits + ' hits</span>' : '') + '</span><span class="ms">' + fmtMs(t.ms) + '</span></li>').join('') + '</ol>' +
      '<p class="hint">' + r.tokens + ' model tokens · ' + fmtMs(r.ms) + ' · Meko conversation ' + (r.conversation ? esc(String(r.conversation).slice(0, 8)) : 'none') + '</p><p class="hint">' + TRACE_NOTE + ' The trace above is this answer\'s own copy.</p></div>';
  } catch (err) { if (teamPending !== ctl) return; $('#tqOut').innerHTML = ''; $('#tqErr').textContent = ctl.signal.aborted ? 'No answer within 40 s. Try again shortly.' : err.message; }
  finally { clearTimeout(slow); if (teamPending === ctl) teamPending = null; }
});

$('#tqOut').addEventListener('click', e => { const b = e.target.closest('button[data-tq]'); if (!b) return; $('#tq').value = b.dataset.tq; if (/\?$/.test(b.dataset.tq)) $('#teamAsk').requestSubmit(); else { $('#tq').focus(); $('#tqErr').textContent = 'Add your release, for example 2024.1.5.0.'; } });

// ---------- numbers ----------
function pct(x) { return (Math.round(x * 1000) / 10).toFixed(1) + '%'; }
async function loadNumbers() {
  try { N = await (await fetch('/numbers.json')).json(); } catch { return; }
  if (!N.headline) return;
  const h = N.headline;
  $('#numbersBody').innerHTML = '<h2>Does it work?</h2><p class="lede">A pre-registered test on ' + h.n_pairs + ' (issue, release) questions from ' + h.n_issues + ' real yugabyte-db issues, scored against what Yugabyte\'s own public release notes say, labels this build did not make.</p>' +
    '<div class="bignums"><div class="bignum hero-n"><b>+' + h.diff_pts + '<small>pts</small></b><span>more answers right than the plain model (95% CI ' + h.ci[0] + ' to ' + h.ci[1] + ')</span></div><div class="bignum"><b>' + pct(h.product_acc) + '</b><span>right: Version Truth, proven or flagged</span></div><div class="bignum"><b>' + pct(h.baseline_acc) + '</b><span>right: the same model reading the same thread, no runs</span></div></div>' +
    (N.meko ? '<h3 class="mh">With and without Meko, on the ' + N.meko.n_pairs + ' proven questions</h3><div class="bars">' +
      '<div class="bar ours"><span>Answer read back from the Meko Learning, ' + N.meko.with_model_tokens + ' model tokens</span><div class="track"><div class="fill" style="width:' + N.meko.with_acc * 100 + '%"></div></div><span class="v">' + pct(N.meko.with_acc) + '</span></div>' +
      '<div class="bar"><span>Same model, same thread, no Learning</span><div class="track"><div class="fill" style="width:' + N.meko.without_acc * 100 + '%"></div></div><span class="v">' + pct(N.meko.without_acc) + '</span></div></div>' : '') +
    (N.first_vs_repeat ? (F => '<h3 class="mh">First time vs asked again, on the ' + F.n_issues + ' issues the test proved</h3><div class="fvr"><div><b>' + F.first_time.median_steps + '</b> steps<br><b>' + F.first_time.median_model_tokens.toLocaleString('en') + '</b> model tokens<br><b>' + F.first_time.median_seconds + ' s</b> + installing builds<span>first time: write a script, run it on ' + F.first_time.median_release_runs + ' builds, read the output (medians)</span></div><div class="ours"><b>' + F.repeat.steps + '</b> steps<br><b>' + F.repeat.model_tokens + '</b> model tokens<br><b>' + F.repeat.median_seconds + ' s</b><span>asked again: the Learning read back from Meko (median in the test; live, the Collective Memory list is re-read from Meko at most every 60 s)</span></div></div>')(N.first_vs_repeat) : '') +
    '<p class="hint unp-line">Questions not proven yet are answered by the model and flagged as a guess: ' + pct(N.unproven.acc) + ' right on ' + N.unproven.n + '.</p>' + '<p class="hint">' + TRACE_NOTE + '</p>' + '<p class="fine">' + esc(N.fine || '') + ' Every number on this page comes from <a href="/numbers.json">numbers.json</a> (commit ' + esc((N.commit || '').slice(0, 7)) + ').</p>';
  if (location.hash === '#numbers') $('#numbers').scrollIntoView();
}

(async () => {
  route(); loadNumbers();
  try { const r = await api('/api/releases'); const ran = new Set(r.run); $('#releases').innerHTML = r.releases.slice().reverse().filter(v => cmpV(v, '2.14.0.0') >= 0).map(v => '<option value="' + v + '">' + (ran.has(v) ? 'has runs' : '') + '</option>').join(''); } catch {}
  try { const [r, p] = await Promise.all([api('/api/releases'), api('/api/proof/24819')]); const gap = r.releases.filter(v => lineOf(v) === '2024.2' && !p.runs[v]).sort(cmpV).pop(); if (gap) { EXAMPLES.push({ ref: '24819', release: gap, note: 'never run: flagged' }); renderExamples(); } } catch {}
  api('/api/curator').then(d => setPending(d.learnings.filter(l => l.state === 'private').length)).catch(() => {});
})();
