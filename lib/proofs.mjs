// Proofs: every (issue, release) verdict the prover reached by running the reporter's SQL on that exact YugabyteDB release.
import fs from 'node:fs';
import path from 'node:path';
const D = path.join(import.meta.dirname, '..', 'data');
const raw = JSON.parse(fs.readFileSync(path.join(D, 'proofs.json'), 'utf8'));
export const RELEASES = JSON.parse(fs.readFileSync(path.join(D, 'releases.json'), 'utf8'));
export const proofs = raw.proofs;
// A script that gives BUG on every build, including the newest line, of an issue that was closed cannot tell a fixed build
// from a broken one: none of its verdicts is a proof. They stay visible as runs, never as PROVEN.
// "Long after": the build's tarball was published 60+ days after the issue was closed (fixes take time to reach a release).
const DATES = (() => { try { return JSON.parse(fs.readFileSync(path.join(D, 'release_dates.json'), 'utf8')); } catch { return {}; } })();
export const UNTELL_DAYS = 60;
function markUntelling() {
  for (const p of Object.values(proofs)) {
    const src = p.untold || p.proven || {}; const rs = Object.keys(src);
    const late = p.closed ? rs.filter(r => DATES[r] && Date.parse(DATES[r].last_modified) - Date.parse(p.closed) > UNTELL_DAYS * 864e5) : [];
    if (rs.length >= 2 && rs.every(r => src[r] === 'BUG') && late.length) {
      p.untold = src; p.proven = {}; p.untelling = 'The script printed BUG on every build it ran (' + rs.join(', ') + '), including ' + late.join(', ') + ', published more than ' + UNTELL_DAYS + ' days after the issue was closed as fixed. It cannot tell a fixed build from a broken one, so none of these runs counts as a proof.';
    }
  }
}
const K = v => v.split('.').map(Number);
export const cmpV = (a, b) => { const x = K(a), y = K(b); for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
export const lineOf = v => v.split('.').slice(0, 2).join('.');
export const RELSET = new Set(RELEASES.map(r => r.v));
markUntelling();
export function normRelease(s) {
  const m = String(s || '').trim().match(/(\d{1,4}\.\d{1,2}\.\d{1,2}\.\d{1,2})/);
  return m && RELSET.has(m[1]) ? m[1] : null;
}
export function get(n) { return proofs[n] || null; }
// What the runs say about one release: PROVEN only when that exact release ran and the judge said BUG or OK.
export function verdictFor(p, rel) {
  const run = p.runs[rel];
  if (p.untelling) return { proven: false, release: rel, ran: run ? 'same result on every build, so it does not tell' : null, below: null, above: null, untelling: p.untelling };
  if (run && (run.verdict === 'BUG' || run.verdict === 'OK')) return { proven: true, verdict: run.verdict, release: rel, run };
  // nearest proven runs on the same release line, shown as context only (never as the answer)
  const same = Object.entries(p.proven).filter(([r]) => lineOf(r) === lineOf(rel)).sort((a, b) => cmpV(a[0], b[0]));
  const below = same.filter(([r]) => cmpV(r, rel) < 0).pop() || null, above = same.find(([r]) => cmpV(r, rel) > 0) || null;
  return { proven: false, release: rel, ran: run ? run.verdict : null, below, above };
}
// The fix window a strip shows: last BUG and first OK after it on the same line.
export function windows(p) {
  const byLine = {};
  for (const [r, v] of Object.entries(p.proven)) (byLine[lineOf(r)] ||= []).push([r, v]);
  const out = [];
  for (const [line, a] of Object.entries(byLine)) {
    a.sort((x, y) => cmpV(x[0], y[0]));
    for (let i = 1; i < a.length; i++) if (a[i - 1][1] === 'BUG' && a[i][1] === 'OK') out.push({ line, last_bug: a[i - 1][0], first_ok: a[i][0] });
  }
  return out;
}
export function summary(p) {
  return { issue: p.issue, title: p.title, url: p.url, filed: p.filed, closed: p.closed, proven: p.proven, windows: windows(p), untelling: p.untelling || null };
}
// newer proofs (queue batches) live in AMP Postgres; overlay them on the bundled file
let lastSync = 0;
export async function sync(q) {
  if (Date.now() - lastSync < 120e3) return; lastSync = Date.now();
  try { const r = await q('select issue, proof from vt_proofs'); for (const x of r.rows) proofs[x.issue] = x.proof; markUntelling(); Object.assign(stats, computeStats()); } catch {}
}
export const stats = computeStats();
function computeStats() {
  const ps = Object.values(proofs);
  return { issues: ps.length, issues_with_proof: ps.filter(p => Object.keys(p.proven).length).length,
    proven_pairs: ps.reduce((s, p) => s + Object.keys(p.proven).length, 0), runs: ps.reduce((s, p) => s + Object.keys(p.runs).length, 0),
    releases_run: new Set(ps.flatMap(p => Object.keys(p.runs))).size };
}
