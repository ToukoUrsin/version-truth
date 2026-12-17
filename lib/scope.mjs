// Scope: only a bug can be proven present or gone on a release. A feature request has no bug to prove, so its runs never
// answer PROVEN, its Learnings are never used as answers (here or by the team agent) and the curator cannot promote them.
// A feature request = GitHub labels kind/enhancement or kind/new-feature, and neither kind/bug nor kind/failing-test
// (a failing test is a defect even when it is also labelled an enhancement).
// NOT_BUGS: issues read by hand as not a bug although no label says so (#29831 asks for a new flag).
export const NOT_BUGS = new Set([29831]);
const FEATURE = /^kind\/(enhancement|new-feature)$/;
export function notBug(n, labels) {
  if (NOT_BUGS.has(+n)) return { labels: [], line: '#' + n + ' asks for a new flag: it is a feature request, not a bug' };
  const ls = Array.isArray(labels) ? labels : [];
  if (ls.includes('kind/bug') || ls.includes('kind/failing-test')) return null;
  const f = ls.filter(l => FEATURE.test(l));
  return f.length ? { labels: f, line: '#' + n + ' is a feature request (labelled ' + f.join(', ') + ' on GitHub), not a bug' } : null;
}
// the plain answer: nothing to prove
export const notBugAnswer = (nb, rel) => nb.line + ', so there is nothing to prove' + (rel ? ' on ' + rel : '') + '. Runs of its script show whether the requested behaviour is there, not whether a bug is.';
