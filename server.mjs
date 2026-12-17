import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
let L = null; const lib = () => (L ||= Promise.all([import('./lib/vt.mjs'), import('./lib/curator.mjs'), import('./lib/proofs.mjs'), import('./lib/collective.mjs'), import('./lib/store.mjs'), import('./lib/team.mjs')])
  .then(([vt, cur, pr, col, st, team]) => ({ ...vt, ...cur, pr, col, q: st.q, team })));
const PORT = process.env.PORT || 8080;
const PUB = path.join(import.meta.dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.mp4': 'video/mp4', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' };
const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
const body = req => new Promise((ok, bad) => { let s = '', big = false; req.on('data', c => { if (big) return; s += c; if (s.length > 100000) { big = true; s = ''; } }); req.on('end', () => { if (big) return bad(Object.assign(new Error('That is too long. Paste at most about 20,000 characters of the report.'), { user: true, code: 413 })); try { ok(s ? JSON.parse(s) : {}); } catch { bad(Object.assign(new Error('Body must be JSON.'), { user: true })); } }); });
const hits = new Map();
function limited(key, max) { const now = Date.now(); const a = (hits.get(key) || []).filter(t => now - t < 3600e3); a.push(now); hits.set(key, a); return a.length > max; }
const ipOf = req => req.headers['fly-client-ip'] || req.socket.remoteAddress;
const inflight = new Map();
// a hard stop for a whole request; the ask itself gives up on the model after 25 s and answers without it
const within = (ms, p, msg) => { let t; return Promise.race([p, new Promise((_, bad) => { t = setTimeout(() => bad(Object.assign(new Error(msg), { user: true, code: 503 })), ms); })]).finally(() => clearTimeout(t)); };

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/healthz') return send(res, 200, { ok: true });
    // can the model be used? (no model call: the LLM_PAUSED switch, or a spend-cap answer seen in the last 30 minutes)
    if (u.pathname === '/api/status') { const { modelDown } = await import('./lib/llm.mjs'); const p = modelDown(); return send(res, 200, { model: p ? 'paused' : 'live', line: p ? 'Live model checks are paused (budget used up). PROVEN answers come from real runs and Meko Learnings and need no model, so they still work; anything that needs the model says so.' : null }); }
    if (u.pathname.startsWith('/api/')) {
      const X = await lib();
      X.pr.sync(X.q);
      import('./lib/worker.mjs').then(W => W.maybeKick()).catch(e => console.error('kick', e.message));
      if (u.pathname === '/api/ask' && req.method === 'POST') {
        const b = await body(req);
        const key = JSON.stringify([b.ref || '', b.text || '', b.release || '']);
        if (!inflight.has(key)) {
          if (limited('a' + ipOf(req), 40)) return send(res, 429, { error: 'Forty questions an hour per visitor. Try again later.' });
          inflight.set(key, within(55e3, X.ask({ ref: b.ref, text: b.text, release: b.release }), 'That took too long on our side. Try again in a minute.').finally(() => setTimeout(() => inflight.delete(key), 1000)));
        }
        return send(res, 200, await inflight.get(key));
      }
      // an ask's decision trace, read back from its Meko conversation (conversation_get); AMP copy when Meko has not got it all
      const tm = u.pathname.match(/^\/api\/trace\/([0-9a-f-]{32,36})$/);
      if (tm) return send(res, 200, await X.askTrace(tm[1]));
      if (u.pathname === '/api/releases') return send(res, 200, { releases: [...new Set(X.pr.RELEASES.map(r => r.v))], run: [...new Set(Object.values(X.pr.proofs).flatMap(p => Object.keys(p.runs)))] });
      const pm = u.pathname.match(/^\/api\/proof\/(\d+)$/);
      if (pm) { const p = X.pr.get(+pm[1]); if (!p) return send(res, 404, { error: 'No runs for #' + pm[1] + ' yet.' }); return send(res, 200, { ...p, strip: X.strip(p), windows: X.pr.windows(p), settings: X.pr.settingsOf(p.script), release_notes: undefined }); }
      if (u.pathname === '/api/curator' && req.method === 'GET') return send(res, 200, { learnings: await X.pending() });
      if (u.pathname === '/api/curator' && req.method === 'POST') {
        const b = await body(req);
        if (!['approve', 'reject'].includes(b.action)) return send(res, 400, { error: 'action must be approve or reject' });
        if (!/^[0-9a-f-]{36}$/.test(String(b.memory_id))) return send(res, 400, { error: 'memory_id must be a UUID' });
        const who = String(b.curator || '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 40);
        if (who.length < 2) return send(res, 400, { error: 'Type your name first: every decision is signed.' });
        // promotion into Collective Memory is one-way in Meko, so only the curator (who holds the key) decides
        if (process.env.CURATOR_KEY && String(b.key || '') !== process.env.CURATOR_KEY) return send(res, 403, { error: 'Only the curator can decide: promotion into Collective Memory cannot be undone, so it needs the curator key. You can read every Learning and its runs.' });
        if (limited('c' + ipOf(req), 30)) return send(res, 429, { error: 'Too many decisions from you this hour.' });
        return send(res, 200, await X.decide(b.memory_id, b.action, b.note, 'curator: ' + who));
      }
      // the prover loop: a worker outside the app (GitHub Actions) claims queued questions, runs them, posts raw output
      if (u.pathname.startsWith('/api/worker/') && req.method === 'POST') {
        if (!process.env.WORKER_KEY || req.headers['x-worker-key'] !== process.env.WORKER_KEY) return send(res, 403, { error: 'worker key required' });
        const W = await import('./lib/worker.mjs'); const b = await body(req);
        if (u.pathname === '/api/worker/claim') return send(res, 200, await W.claim(Math.min(8, +b.max || 4)));
        if (u.pathname === '/api/worker/result') return send(res, 200, await W.result(+b.id, b.output));
      }
      if (u.pathname === '/api/filled') { const W = await import('./lib/worker.mjs'); return send(res, 200, { filled: await W.filled(30) }); }
      if (u.pathname === '/api/collective') {
        const all = await X.col.collective(X.DP, '');
        // every promoted bug Learning, and how many of them are current (the newest per bug); the same counts the team agent logs
        const c = X.team.currentOf(all.filter(m => /^yugabyte-db #/.test(m.text)));
        return send(res, 200, { counts: { promoted: c.promoted, current: c.current, superseded: c.superseded, not_bugs: c.not_bugs }, note: X.team.countsNote(c), learnings: c.learnings.map(m => ({ id: m.id, text: m.text, agent: m.agent, created_at: m.created_at, promoted_at: m.promoted_at, ...X.col.parseLearning(m.text) })) });
      }
      if (u.pathname === '/api/team-ask' && req.method === 'POST') {
        const b = await body(req);
        if (!String(b.question || '').trim()) return send(res, 400, { error: 'Ask a question, for example: is #24819 in 2024.1.5.0?' });
        if (limited('t' + ipOf(req), 40)) return send(res, 429, { error: 'Forty questions an hour per visitor. Try again later.' });
        return send(res, 200, await within(30e3, X.team.teamAsk(b.question).catch(e => { console.error('team-ask', e); throw Object.assign(new Error('The team agent could not read Collective Memory right now. Try again in a minute.'), { user: true, code: 503 }); }), 'The team agent could not read Collective Memory in time. Try again in a minute.'));
      }
      if (u.pathname === '/api/lessons') {
        const [rows, all] = await Promise.all([X.q("select memory_id, text, from_n, state, decided_by, written_at, decided_at from vt_lessons order by from_n desc nulls last").then(r => r.rows).catch(() => []), X.col.collective(X.DP, '').catch(() => [])]);
        const inCol = new Set(all.filter(m => String(m.text).startsWith('Prover lesson: ')).map(m => m.id));
        return send(res, 200, { lessons: rows.map(r => ({ ...r, text: r.text.replace(/^Prover lesson: /, ''), in_collective: inCol.has(r.memory_id) })) });
      }
      if (u.pathname === '/api/queue') return send(res, 200, { jobs: (await X.q("select j.id, j.at, j.issue, j.release, j.state, j.done_at, j.result, case when j.issue is null then left(j.text, 140) end as text, l.state as learning_state, l.decided_by as learning_decided_by, l.superseded_by as learning_superseded_by from vt_queue j left join vt_learnings l on l.memory_id::text = j.result->>'learning' order by j.id desc limit 60")).rows });
      if (u.pathname === '/api/activity') {
        const [asks, events] = await Promise.all([X.recentAsks(15), X.q("select at, agent, action, issue, memory_id from vt_events order by id desc limit 15").then(r => r.rows)]);
        return send(res, 200, { asks, events });
      }
      if (u.pathname === '/api/proofs') {
        const learn = new Map((await X.q('select issue, state from vt_learnings where superseded_by is null')).rows.map(r => [r.issue, r.state]));
        return send(res, 200, { stats: X.pr.stats, proofs: Object.values(X.pr.proofs).map(p => ({ issue: p.issue, title: p.title, labels: p.labels || null, strip: X.strip(p), windows: X.pr.windows(p), learning: learn.get(p.issue) || null, untelling: p.untelling || null, not_bug: p.not_bug || null })) });
      }
      if (u.pathname === '/api/stats') return send(res, 200, X.pr.stats);
      return send(res, 404, { error: 'not found' });
    }
    if (u.pathname === '/video' || u.pathname === '/video.mp4') {
      const f = path.join(PUB, 'film.mp4'); if (!fs.existsSync(f)) return send(res, 404, { error: 'no film yet' });
      const size = fs.statSync(f).size, m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      const head = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=3600' };
      if (m && (m[1] || m[2])) {
        let start = m[1] ? +m[1] : size - +m[2], end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
        if (start >= size || start > end) { res.writeHead(416, { 'content-range': 'bytes */' + size }); return res.end(); }
        res.writeHead(206, { ...head, 'content-range': 'bytes ' + start + '-' + end + '/' + size, 'content-length': end - start + 1 });
        return fs.createReadStream(f, { start, end }).pipe(res);
      }
      res.writeHead(200, { ...head, 'content-length': size }); return fs.createReadStream(f).pipe(res);
    }
    // the recorded first-screen answer: its Learning is re-read from the ledger, so a newer run's Learning replaces a superseded one
    if (u.pathname === '/default.json') {
      const d = JSON.parse(fs.readFileSync(path.join(PUB, 'default.json'), 'utf8'));
      try {
        const X = await lib(); await X.pr.sync(X.q);
        const L = (await X.q('select memory_id, state, written_at, decided_at, decided_by, text from vt_learnings where issue = $1 and superseded_by is null order by written_at desc limit 1', [d.issue.issue])).rows[0];
        const pf = X.pr.get(d.issue.issue);
        if (L && L.memory_id !== d.learning?.memory_id && (!pf || pf.proven[d.release] === d.verdict)) {
          d.learning_recorded = d.learning?.memory_id || null;
          d.learning = { memory_id: L.memory_id, state: L.state, written_at: L.written_at, decided_at: L.decided_at, decided_by: L.decided_by, text: L.text, from: 'the Learning ledger (AMP), read now' };
          if (pf) { d.issue = X.pr.summary(pf); d.strip = X.strip(pf); }
        }
        // the session settings the recorded run's script used (from the proof), shown as "Ran with"
        if (pf && d.outcome === 'PROVEN' && !d.script_note && !d.settings) d.settings = X.pr.settingsOf(pf.script);
        if (d.outcome === 'PROVEN' && d.settings && !d.conditions) d.conditions = X.pr.conditionsOf(d.settings);
      } catch (e) { console.error('default.json', e.message); }
      return send(res, 200, d);
    }
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || p === '/curator' || p === '/team' || p === '/proofs' || p === '/numbers' || /^\/issue\/\d+$/.test(p)) p = '/index.html';
    const f = path.join(PUB, path.normalize(p));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': p === '/index.html' ? 'no-cache' : 'public, max-age=300' });
    fs.createReadStream(f).pipe(res);
  } catch (e) {
    if (e.user) return send(res, e.code || 400, { error: e.message });
    // the details (upstream bodies, URLs) go to the log only
    console.error(req.method, u.pathname, e);
    send(res, e.llm ? 503 : 500, { error: e.llm ? 'The model is not available right now. Try again later.' : 'Something broke on our side. Try again in a minute.' });
  }
}).listen(PORT, () => console.log('listening on', PORT));
