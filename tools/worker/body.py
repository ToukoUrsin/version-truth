# out/<id>.txt -> the JSON body for /api/worker/result
import json, sys
i = sys.argv[1]
try: out = open('out/%s.txt' % i, errors='replace').read()
except FileNotFoundError: out = 'HARNESS: the worker produced no output for this job'
print(json.dumps({'id': int(i), 'output': out[-40000:] if 'HARNESS_META' in out[-400:] else out[:40000]}))
