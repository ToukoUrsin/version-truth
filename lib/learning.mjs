// The text of a release-scoped verdict memory. One memory per issue; a new proof writes a new memory that supersedes the old one.
import { cmpV, windows } from './proofs.mjs';
export function learningText(p) {
  const rel = Object.entries(p.proven).sort((a, b) => cmpV(a[0], b[0]));
  const bug = rel.filter(([, v]) => v === 'BUG').map(([r]) => r), ok = rel.filter(([, v]) => v === 'OK').map(([r]) => r);
  const w = windows(p);
  const parts = ['yugabyte-db #' + p.issue + ' "' + p.title.replace(/\s+/g, ' ').slice(0, 140) + '": verdicts proven by running the reporter\'s SQL on real YugabyteDB release builds.'];
  if (bug.length) parts.push('Bug reproduces on ' + bug.join(', ') + '.');
  if (ok.length) parts.push('Does not reproduce on ' + ok.join(', ') + '.');
  for (const x of w) parts.push('Fixed on the ' + x.line + ' line between ' + x.last_bug + ' and ' + x.first_ok + '.');
  parts.push('Scope: only the releases listed; any other release is unproven until it is run.');
  return parts.join(' ');
}
export function learningMeta(p, extra = {}) {
  return { kind: 'release_verdict', issue: p.issue, proven: p.proven, windows: windows(p), script_sha: p.script_sha || null, batch: p.batch, ...extra };
}
