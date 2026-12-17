// Proofs: every (issue, release) verdict the prover reached by running the reporter's SQL on that exact YugabyteDB release.
import fs from 'node:fs';
import path from 'node:path';
import { notBug } from './scope.mjs';
const D = path.join(import.meta.dirname, '..', 'data');
const raw = JSON.parse(fs.readFileSync(path.join(D, 'proofs.json'), 'utf8'));
export const RELEASES = JSON.parse(fs.readFileSync(path.join(D, 'releases.json'), 'utf8'));
export const proofs = raw.proofs;
// A proof needs a control: the same script must show the bug on at least one build AND come back clean on at least one
// other. A script that prints the same thing everywhere has not shown it can tell a broken build from a fixed one, so
// its runs stay visible as runs, never as PROVEN.
// A feature request is out of scope (lib/scope.mjs): its proven runs move to p.scoped and it proves nothing.
function markUntelling() {
  for (const p of Object.values(proofs)) {
    if (p.scoped) { p.proven = p.scoped; delete p.scoped; }
    const src = p.untold || p.proven || {}; const rs = Object.keys(src); const vs = new Set(Object.values(src));
    if (rs.length && !(vs.has('BUG') && vs.has('OK'))) {
      p.untold = src; p.proven = {};
      p.untelling = vs.has('BUG') ? 'The script showed the bug on every build it ran (' + rs.join(', ') + ') and never came back clean, so it has not shown it can tell a broken build from a fixed one. None of these runs counts as a proof yet.'
        : 'The script never showed the bug on any build it ran (' + rs.join(', ') + '), so a clean run here may only mean the script missed it. None of these runs counts as a proof yet.';
    } else if (p.untold) { p.proven = p.untold; delete p.untold; delete p.untelling; }
    const nb = notBug(p.issue, p.labels);
    if (nb) { p.not_bug = nb; p.scoped = p.proven; p.proven = {}; } else delete p.not_bug;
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
  if (p.not_bug) return { proven: false, release: rel, ran: null, below: null, above: null, not_bug: p.not_bug };
  if (p.untelling) return { proven: false, release: rel, ran: run ? 'same result on every build it ran, so no control' : null, below: null, above: null, untelling: p.untelling };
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
// The session settings a repro script ran with: every SET / SET LOCAL statement and every set_config() call in it.
// A verdict is only known to hold with these settings: a bug that needs a setting may not show without it.
export function settingsOf(script) {
  if (!script) return [];
  const s = String(script).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, '');
  const out = [], seen = new Set(), add = x => { x = x.replace(/\s+/g, ' ').trim(); if (x && !seen.has(x.toLowerCase())) { seen.add(x.toLowerCase()); out.push(x); } };
  // statements outside function bodies ($$ ... $$) that start with SET; psql's own \set is not a session setting
  for (const st of s.replace(/\$([A-Za-z_]*)\$[\s\S]*?\$\1\$/g, ';').split(';')) if (/^SET\s/i.test(st.trim())) add(st);
  for (const m of s.matchAll(/\bset_config\s*\(\s*'[^']*'\s*,\s*'[^']*'\s*(?:,\s*\w+\s*)?\)/gi)) add(m[0]);
  return out;
}
// The settings a verdict depends on: every setting above except the ones that only change which notices print or how
// output is formatted. A PROVEN headline names these, since the bug may not show without them.
const COSMETIC = new Set(['client_min_messages', 'datestyle', 'intervalstyle', 'extra_float_digits', 'bytea_output', 'lc_messages', 'lc_monetary', 'lc_numeric', 'lc_time', 'application_name', 'yb_explain_hide_non_deterministic_fields']);
export function conditionsOf(settings) {
  const out = [];
  for (const s of settings || []) {
    let m = s.match(/^SET\s+(?:SESSION\s+|LOCAL\s+)?([\w.]+)\s*(?:=|\s+TO\s+)\s*(.+)$/i) || s.match(/set_config\s*\(\s*'([^']*)'\s*,\s*'([^']*)'/i);
    if (!m) { out.push(s.replace(/^SET\s+/i, '')); continue; }
    if (!COSMETIC.has(m[1].toLowerCase())) out.push(m[1] + ' = ' + m[2].trim().replace(/^'(.*)'$/, '$1'));
  }
  return out;
}
export function summary(p) {
  return { issue: p.issue, title: p.title, url: p.url, filed: p.filed, closed: p.closed, labels: p.labels || null, proven: p.proven, windows: windows(p), untelling: p.untelling || null, not_bug: p.not_bug || null };
}
// newer proofs (queue batches) live in AMP Postgres; overlay them on the bundled file
let lastSync = 0;
export async function sync(q) {
  if (Date.now() - lastSync < 120e3) return; lastSync = Date.now();
  try { const r = await q('select issue, proof from vt_proofs'); for (const x of r.rows) proofs[x.issue] = x.proof; markUntelling(); Object.assign(stats, computeStats()); } catch {}
}
export const stats = computeStats();
// a proof the prover loop just grew: take it now instead of waiting for the next sync
export function put(p) { proofs[p.issue] = p; markUntelling(); Object.assign(stats, computeStats()); }
function computeStats() {
  const ps = Object.values(proofs);
  return { issues: ps.length, issues_with_proof: ps.filter(p => Object.keys(p.proven).length).length,
    proven_pairs: ps.reduce((s, p) => s + Object.keys(p.proven).length, 0), runs: ps.reduce((s, p) => s + Object.keys(p.runs).length, 0),
    releases_run: new Set(ps.flatMap(p => Object.keys(p.runs))).size, not_bugs: ps.filter(p => p.not_bug).length };
}
