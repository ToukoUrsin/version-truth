# claim.json -> jobs.tsv (VER-BUILD, job id, sql file) + sql/<id>.sql, the format tools/prover/run_jobs.sh reads
import json, os, sys
jobs = json.load(open(sys.argv[1]))['jobs']
os.makedirs('sql', exist_ok=True)
with open('jobs.tsv', 'w') as f:
    for j in jobs:
        open('sql/%d.sql' % j['id'], 'w').write(j['script'])
        f.write('%s-%s\t%d\tsql/%d.sql\n' % (j['release'], j['build'], j['id'], j['id']))
print(len(jobs), 'jobs claimed')
