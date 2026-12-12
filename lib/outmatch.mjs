// Model-free judge for a re-run: if a new output is the same (after removing what changes from run to run) as the
// output on builds already judged, it gets their verdict. Only when every matching build agrees; otherwise no verdict.
const VER = /(?<![\w.])(?:\d{1,2}\.\d{1,2}|20\d\d\.\d)(?:\.\d+){1,2}(?:-b\d+)?(?:-YB-[\w.-]+)?/g;
export function norm(s) {
  return String(s || '').split('\n')
    .filter(l => !/^HARNESS_META|^Time: |^Timing is|^ysqlsh:.*(could not|connection)|^\s*$/.test(l))
    .map(l => l.replace(/^(ysqlsh|psql):[^:]*:(\d+):/, '$1:$2:').replace(/PostgreSQL [\d.]+-YB-[\w.-]+/g, 'PG')
      .replace(VER, 'V').replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, 'UUID')
      .replace(/\b[0-9a-f]{16,}\b/gi, 'HEX').replace(/\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(\.\d+)?([+-]\d\d(:?\d\d)?|Z)?/g, 'TS')
      .replace(/\b\d+(\.\d+)? ?(ms|s|sec|seconds)\b/g, 'DUR').replace(/(actual time|cost)=[\d.]+\.\.[\d.]+/g, '$1=X')
      .replace(/\b(pid|PID|oid|OID|relfilenode|tablet|Tablet)[ =:]*\d+/g, '$1 N').replace(/\s+$/, ''))
    .join('\n').trim();
}
// runs: { release: { verdict, excerpt } }, out: the new excerpt -> { verdict, same_as: [releases] } or null
export function matchVerdict(runs, out, skip) {
  const n = norm(out); if (n.length < 40) return null;
  const same = Object.entries(runs).filter(([r, x]) => r !== skip && ['BUG', 'OK'].includes(x.verdict) && x.excerpt && norm(x.excerpt) === n);
  const vs = new Set(same.map(([, x]) => x.verdict));
  return vs.size === 1 ? { verdict: [...vs][0], same_as: same.map(([r]) => r) } : null;
}
