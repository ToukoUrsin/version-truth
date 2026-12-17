// The prover loop. An answer that is UNPROVEN queues a job (issue, release) in AMP Postgres. A worker outside this app
// (GitHub Actions, .github/workflows/prover.yml) claims jobs, runs the issue's own repro script on that exact release
// tarball, and posts the raw output back. Here a judge reads it next to the runs already on file, the proof grows by one
// release, the prover agent writes a new Meko Learning that supersedes the old one, and the checker promotes it into
// Collective Memory when the bug window is clean. The next person who asks gets a PROVEN answer.
import { q, migrate } from './store.mjs';
import { get, put, RELEASES, cmpV, lineOf } from './proofs.mjs';
import { chat } from './llm.mjs';
import { writeLearning, decide } from './curator.mjs';
import { fetchThread } from './vt.mjs';
import { matchVerdict, norm } from './outmatch.mjs';
import { notBug } from './scope.mjs';
const REF = '2026.1.3.2';
const BUILD = Object.fromEntries(RELEASES.map(r => [r.v, r.b]));
const vkey = v => v.split('.').map(Number);
const excerpt = (t, n = 2400) => { t = String(t || '').replace(/\r/g, ''); return t.length <= n ? t : t.slice(0, Math.floor(n * 2 / 3)) + '\n... [' + (t.length - n) + ' characters cut] ...\n' + t.slice(-Math.floor(n / 3)); };
const clip = (t, n = 4500) => { t = String(t || ''); return t.length <= n ? t : t.slice(0, Math.floor(n * 2 / 3)) + '\n...[' + (t.length - n) + ' chars cut]...\n' + t.slice(-Math.floor(n / 3)); };

// jobs a worker can run: a known issue with a repro script, on a release we have a tarball for
export async function claim(max = 4) {
  await migrate();
  // a claim older than an hour was lost (worker died): it goes back in the queue
  await q("update vt_queue set state='queued' where state='running' and (result->>'claimed_at')::timestamptz < now() - interval '60 minutes'");
  const open = (await q("select id, issue, release from vt_queue where state='queued' and issue is not null order by id limit 200")).rows;
  const jobs = [];
  for (const j of open) {
    const p = get(j.issue);
    const nb = p && notBug(p.issue, p.labels);
    if (nb) { await q("update vt_queue set state='cannot', done_at=now(), result=$1 where id=$2", [{ why: nb.line + ': nothing to prove' }, j.id]); continue; }
    if (!p?.script || !BUILD[j.release]) { await q("update vt_queue set state='cannot', done_at=now(), result=$1 where id=$2", [{ why: !p?.script ? 'no repro script for this issue yet' : 'no release tarball for ' + j.release }, j.id]); continue; }
    if (p.runs[j.release] && ['BUG', 'OK'].includes(p.runs[j.release].verdict)) { await q("update vt_queue set state='done', done_at=now(), result=$1 where id=$2", [{ verdict: p.runs[j.release].verdict, note: 'already run' }, j.id]); continue; }
    const r = await q("update vt_queue set state='running', result=$1 where id=$2 and state='queued' returning id", [{ claimed_at: new Date().toISOString() }, j.id]);
    if (!r.rowCount) continue;
    jobs.push({ id: +j.id, issue: j.issue, release: j.release, build: BUILD[j.release], script: p.script, script_sha: p.script_sha || null });
    if (jobs.length >= max) break;
  }
  return { jobs };
}

const SYSTEM = 'You judge runs of a repro script for a real yugabyte-db GitHub issue. The same script, built from the reporter\'s own SQL, ran on several YugabyteDB release builds (fresh single node, ysqlsh -a, 150 s timeout). Verdict per release, decided ONLY from that release\'s own output: BUG = the reported misbehaviour shows; OK = the script ran the reported scenario as intended and the misbehaviour is absent; NA = the release lacks a feature/syntax/GUC the test needs; UNCLEAR = the script did not run as intended or the output cannot tell BUG from OK. Answer with ONE JSON object and nothing else.';

export async function result(id, output) {
  await migrate();
  const j = (await q('select * from vt_queue where id=$1', [id])).rows[0];
  if (!j) throw Object.assign(new Error('no such job'), { user: true, code: 404 });
  if (j.state !== 'running') throw Object.assign(new Error('job is ' + j.state), { user: true, code: 409 });
  const p0 = get(j.issue); const rel = j.release; output = String(output || '').slice(0, 40000);
  const meta = output.match(/HARNESS_META release=(\S+) rc=(\S+) secs=(\d+)/);
  if (/^HARNESS: /.test(output) || !meta) {
    await q("update vt_queue set state='failed', done_at=now(), result=$1 where id=$2", [{ ...(j.result || {}), why: output.slice(0, 300) || 'no output' }, id]);
    return { id, state: 'failed', why: output.slice(0, 300) };
  }
  // what the judge sees: the thread, the script, the runs already on file (with their verdicts), then the new run
  const thread = (await fetchThread(j.issue).catch(() => ({ text: 'GitHub issue #' + j.issue + ': ' + p0.title }))).text;
  const known = Object.entries(p0.runs).filter(([r, x]) => ['BUG', 'OK'].includes(x.verdict)).sort((a, b) => cmpV(a[0], b[0]));
  const pickRuns = [...known.filter(([r, x]) => x.verdict === 'BUG').slice(-1), ...known.filter(([r, x]) => x.verdict === 'OK').slice(-1)];
  const prompt = thread.slice(0, 30000) + '\n--- the repro script ---\n' + p0.script + '\n--- bug signature: ' + (p0.signature || '(none given)') + '\n' +
    pickRuns.map(([r, x]) => '\n--- OUTPUT on ' + r + ' (already judged ' + x.verdict + ') ---\n' + clip(x.excerpt)).join('') +
    '\n\n--- NEW OUTPUT on ' + rel + ' (judge this one) ---\n' + clip(output) +
    '\n\nJudge the new run on ' + rel + ' from its own output only. Answer JSON: {"ran_as_intended":true|false,"verdict":"BUG|OK|NA|UNCLEAR","why":"one line, quoting the output line that decides it"}';
  // 1. model-free: the same output (run-to-run noise removed) as builds already judged gets their verdict
  const same = matchVerdict(p0.runs, excerpt(output), rel);
  let r = { model: 'output match (no model)' }, jd = {};
  if (same) jd = { verdict: same.verdict, why: 'same output as on ' + same.same_as.join(', ') + ' (judged ' + same.verdict + ')' };
  else {
    // 2. otherwise a model judge, told how the batch judge read this script before
    try {
      r = await chat([{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt.replace('\n--- bug signature: ', '\n--- how the first judge read this script: ' + (p0.why || '(none)') + '\n--- bug signature: ') }], { max_tokens: 400, json: true });
      try { jd = JSON.parse(r.text); } catch { jd = { verdict: 'UNCLEAR', why: 'judge answer was not JSON' }; }
    } catch (e) { console.error('worker judge', e.message); r = { model: 'none' }; jd = { verdict: 'UNCLEAR', why: (e.reason === 'cap' ? 'no judge: live model checks are paused (budget used up)' : 'no judge was available') + ', and the output matches no judged build, so this run counts as UNCLEAR; the output is kept' }; }
  }
  let verdict = ['BUG', 'OK', 'NA', 'UNCLEAR'].includes(jd.verdict) ? jd.verdict : 'UNCLEAR';
  if (meta[2] === '124' && (verdict === 'BUG' || verdict === 'OK')) verdict = 'UNCLEAR';  // timeout: tells nothing
  // grow the proof by one release (from its raw runs, not the display copy)
  const p = JSON.parse(JSON.stringify(p0)); delete p.untold; delete p.untelling; delete p.scoped; delete p.not_bug;
  p.runs[rel] = { verdict, secs: +meta[3], excerpt: excerpt(output), batch: 'queue/job-' + id, script_sha: p.script_sha || null, judge: { model: r.model, why: jd.why || null }, asked_job: +id };
  p.runs = Object.fromEntries(Object.entries(p.runs).sort((a, b) => cmpV(a[0], b[0])));
  p.proven = Object.fromEntries(Object.entries(p.runs).filter(([, x]) => ['BUG', 'OK'].includes(x.verdict)).map(([k, x]) => [k, x.verdict]));
  await q('insert into vt_proofs (issue, proof) values ($1,$2) on conflict (issue) do update set proof=excluded.proof, updated_at=now()', [p.issue, p]);
  put(p);
  await q("insert into vt_events (agent, action, issue, detail) values ('prover','queued_run',$1,$2)", [p.issue, { job: +id, release: rel, verdict, why: jd.why || null, secs: +meta[3] }]);
  // a Learning only when the script has a control (bug on one build, clean on another)
  const vs = new Set(Object.values(p.proven)); let learning = null, approved = false;
  if (vs.has('BUG') && vs.has('OK') && (verdict === 'BUG' || verdict === 'OK')) {
    learning = await writeLearning(p);
    if (learning?.memory_id && !learning.skipped && clean(p)) {
      await decide(learning.memory_id, 'approve', 'bug window checked after a queued run: bug on earlier builds, fixed on later builds of the same line, run output read', 'build agent (checker), runs checked');
      approved = true;
    }
  }
  const res = { verdict, why: jd.why || null, judged_by: r.model, secs: +meta[3], learning: learning?.memory_id || null, supersedes: learning?.supersedes || null, approved, claimed_at: j.result?.claimed_at || null };
  await q("update vt_queue set state='done', done_at=now(), result=$1 where id=$2", [res, id]);
  return { id, state: 'done', ...res };
}

// the checker's rule (same as scripts/curate_checked.mjs): 3+ proven builds; on each release line the bug shows in one
// unbroken stretch (it may start after clean builds, where it was introduced) and is gone after it, never back; at least
// one line shows the fix; every run's output on file
function clean(p) {
  const rels = Object.keys(p.proven).sort(cmpV); if (rels.length < 3) return false;
  const byLine = {}; for (const r of rels) (byLine[lineOf(r)] ||= []).push(p.proven[r]);
  let win = false;
  for (const vs of Object.values(byLine)) { const s = vs.join(',') + ','; if (!/^(OK,)*(BUG,)*(OK,)*$/.test(s)) return false; if (/BUG,(.*,)?OK,/.test(s)) win = true; }
  if (!win || !rels.every(r => (p.runs[r]?.excerpt || '').length > 0)) return false;
  // no two builds with the same output (run-to-run noise removed) may carry different verdicts
  const seen = {}; for (const r of rels) { const n = norm(p.runs[r].excerpt); if (n.length < 40) continue; if (seen[n] && seen[n] !== p.proven[r]) return false; seen[n] = p.proven[r]; }
  return true;
}

// what the loop has done: questions that came back as runs
export async function filled(limit = 20) {
  await migrate();
  return (await q("select id, at, issue, release, done_at, result from vt_queue where state='done' and result ? 'judged_by' order by done_at desc limit $1", [limit])).rows;
}

// Starting the worker: a private Kaggle CPU notebook (free) that clones the public repo and runs tools/worker/run.sh
// until the queue is empty. Started when a runnable question is waiting and no worker started in the last 30 minutes.
let lastCheck = 0;
// after the first ask, look every 2 minutes for questions waiting with no worker running
if (process.env.KAGGLE_API_TOKEN && process.env.WORKER_KEY) setInterval(() => maybeKick().catch(e => console.error('kick', e.message)), 120e3).unref();
export async function maybeKick(force = false) {
  if (!process.env.KAGGLE_API_TOKEN || !process.env.WORKER_KEY) return null;
  if (!force && Date.now() - lastCheck < 60e3) return null; lastCheck = Date.now();
  await migrate();
  const open = (await q("select issue, release from vt_queue where state='queued' and issue is not null")).rows.filter(j => get(j.issue)?.script && BUILD[j.release]);
  if (!open.length) return null;
  // one worker at a time: skip while one is booting (started under 8 min ago) or still claiming jobs (a claim in the last 4 min)
  const last = (await q("select at from vt_events where agent='prover' and action='worker_start' order by at desc limit 1")).rows[0];
  if (last && Date.now() - new Date(last.at) < 8 * 60e3) return null;
  const busy = (await q("select 1 from vt_queue where (result->>'claimed_at')::timestamptz > now() - interval '4 minutes' limit 1")).rows.length;
  if (busy) return null;
  const src = [
    'import os, subprocess',
    'os.environ.update(VT_URL=' + JSON.stringify(process.env.PUBLIC_URL || 'https://version-truth-yb.fly.dev') + ', WORKER_KEY=' + JSON.stringify(process.env.WORKER_KEY) + ', MAX_JOBS="4")',
    'subprocess.run(["git", "clone", "-q", "--depth", "1", "https://github.com/ToukoUrsin/version-truth", "/tmp/vt"], check=True)',
    'for i in range(10):',
    '    r = subprocess.run(["bash", "/tmp/vt/tools/worker/run.sh"], capture_output=True, text=True)',
    '    print(r.stdout[-6000:], r.stderr[-3000:], flush=True)',
    '    if "queue empty" in r.stdout or r.returncode: break',
  ].join('\n');
  const r = await fetch('https://api.kaggle.com/v1/kernels.KernelsApiService/SaveKernel', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + process.env.KAGGLE_API_TOKEN },
    body: JSON.stringify({ slug: process.env.KAGGLE_KERNEL || 'toukoursin/vt-prover-worker', newTitle: 'vt-prover-worker', text: src, language: 'python', kernelType: 'script', isPrivate: true, enableGpu: false, enableTpu: false, enableInternet: true, datasetDataSources: [], kernelDataSources: [], competitionDataSources: [], categoryIds: [], modelDataSources: [] }) });
  const d = await r.json().catch(() => ({}));
  const ok = r.ok && !d.error;
  await q("insert into vt_events (agent, action, detail) values ('prover',$1,$2)", [ok ? 'worker_start' : 'worker_start_failed', { waiting: open.length, version: d.versionNumber || null, status: r.status, error: d.error || (r.ok ? null : JSON.stringify(d).slice(0, 300)) }]);
  return { ok, waiting: open.length, version: d.versionNumber || null, error: d.error || null };
}
