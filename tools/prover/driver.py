import json, sys, os, re
W=os.path.dirname(os.path.abspath(__file__))
SAMP=json.load(open(W+'/sample.json')); ISS={int(k):v for k,v in json.load(open(W+'/issues.json')).items()}
REF=SAMP['reference_release']; BUILD=SAMP['releases']; MAXATT=3
ORDER=SAMP['issues_in_draw_order']
def vkey(v): return tuple(int(x) for x in v.split('.'))
RELS={n:sorted({p['release'] for p in SAMP['pairs'] if p['issue']==n}|{REF}, key=vkey) for n in ORDER}
TESTED={n:sorted({p['release'] for p in SAMP['pairs'] if p['issue']==n}, key=vkey) for n in ORDER}
ST=W+'/state.json'
def load(): return json.load(open(ST)) if os.path.exists(ST) else {'att':{}, 'final':{}, 'calls':0, 'errors':0}
def save(s): json.dump(s, open(ST,'w'), indent=1)
def thread(n):
    x=ISS[n]
    cm='\n\n'.join(f"[comment by {c['author']} at {c['at']}]\n{c['body']}" for c in x['comments']) or '(no comments)'
    return (f"GitHub issue yugabyte/yugabyte-db #{n}: {x['title']}\nState: {x['state']}. Opened {x['created']}, closed {x['closed']}. Labels: {', '.join(x['labels'])}\n"
            f"--- body ---\n{x['body']}\n--- comments ({len(x['comments'])}) ---\n{cm}\n")
SYSTEM=("You are a repro agent for YugabyteDB (YSQL) bug reports. You turn a real yugabyte-db GitHub issue into ONE SQL script, built from the reporter's own SQL, and judge what the runs show.\n"
"Harness (fixed, you cannot change it): a fresh single-node cluster started with yugabyted start and default flags (RF1, no custom gflags), release tarball from downloads.yugabyte.com, Linux x86_64, 4 vCPU / 7 GB. The script runs as superuser \"yugabyte\" in a new empty database via:\n"
"  ysqlsh -X -a -v ON_ERROR_STOP=0 -f script.sql     (150 s timeout, stdin is /dev/null, output = stdout+stderr echoed with the statements)\n"
"Only one session: no concurrency, no restarts, no server flags. You may use SET for session GUCs, psql meta-commands, DO blocks, generate_series, EXPLAIN (ANALYZE) etc. If the server crashes the output shows the lost connection and the harness restarts it before the next script.\n"
"The same script runs on each RELEASE UNDER TEST for this issue and on a REFERENCE run on the newest release " + REF + " (the issue is closed, so the newest release normally has the fix; compare against it to see what correct output looks like).\n"
"Make the script self-checking where you can: print a clear line showing the bug state (for example SELECT count(*) ..., or a query whose result differs between buggy and correct behaviour), so the output alone tells BUG from OK.\n"
"Verdict per release, decided ONLY from that release's run output (not from what the issue text says about fix versions): BUG = the reported misbehaviour shows; OK = the script ran the reported scenario as intended and the misbehaviour is absent; NA = the release lacks a feature/syntax/GUC the test needs; UNCLEAR = the script did not run as intended or the output cannot tell BUG from OK.\n"
"Always answer with ONE JSON object and nothing else.")
# Prover lessons: what earlier repro agents learned, read from the team's Meko Collective Memory (empty when PROVER_LESSONS is unset)
LESSONS=''
if os.environ.get('PROVER_LESSONS'):
    _L=json.load(open(os.environ['PROVER_LESSONS']))
    LESSONS='LESSONS FROM EARLIER REPRO AGENTS (team memory; read before writing the script):\n'+''.join(f'- {x["text"]}\n' for x in _L['lessons'])+'\n'
GENQ='\nWrite the repro script now. Answer JSON: {"plan":"one line","script":"<full SQL script>","bug_signature":"what in the output means BUG"}'
def parse(t):
    t=t.strip()
    m=re.search(r'\x60\x60\x60(?:json)?\s*(\{.*\})\s*\x60\x60\x60', t, re.S)
    if m: t=m.group(1)
    i=t.find('{'); j=t.rfind('}')
    return json.loads(t[i:j+1])
def clip(o, n=4500): return o if len(o)<=n else o[:n*2//3]+f'\n...[{len(o)-n} chars cut]...\n'+o[-n//3:]
def head(n): return f"RELEASES UNDER TEST: {', '.join(TESTED[n])}   REFERENCE (newest): {REF}\n\n"
cmd=sys.argv[1]; s=load()
if cmd=='gen':
    with open(W+'/llm/gen.in.jsonl','w') as out:
        for n in ORDER:
            if str(n) in s['att']: continue  # queue batches: issues that already have a proven script reuse it
            out.write(json.dumps({'id':f'{n}|g','system':SYSTEM,'prompt':LESSONS+head(n)+thread(n)+GENQ})+'\n')
elif cmd=='ingest_gen':
    for l in open(W+'/llm/gen.out.jsonl'):
        r=json.loads(l); n=r['id'].split('|')[0]
        if r.get('error'): s['errors']+=1
        else: s['calls']+=1
        try: j=parse(r['text']); sc=j['script']
        except Exception as e: j={'parse_error':str(e)}; sc='SELECT 1 AS agent_output_unparseable;'
        if n in s['att']: continue
        s['att'][n]=[{'script':sc,'sig':j.get('bug_signature',''),'plan':j.get('plan',''),'out':None,'judge':None}]
    save(s); print('gen ingested', len(s['att']))
elif cmd=='mkround':
    R=int(sys.argv[2]); d=f'{W}/rounds/r{R}'; os.makedirs(d+'/sql',exist_ok=True); jobs=[]
    for n in ORDER:
        A=s['att'][str(n)]; a=A[-1]
        if a['out'] is not None or str(n) in s['final']: continue
        f=f'sql/{n}-a{len(A)}.sql'; open(d+'/'+f,'w').write(a['script'])
        for v in RELS[n]: jobs.append((f'{v}-{BUILD[v]}', f'{n}-a{len(A)}-{v}', f))
    jobs.sort(key=lambda x:vkey(x[0].split('-')[0]))
    open(d+'/jobs.tsv','w').write(''.join('\t'.join(j)+'\n' for j in jobs))
    os.system(f'cp {W}/run_jobs.sh {d}/')
    print(len(jobs),'jobs', len({j[0] for j in jobs}),'releases')
elif cmd=='ingest_out':
    R=int(sys.argv[2]); d=f'{W}/rounds/r{R}/out'; k=0
    for n in ORDER:
        A=s['att'][str(n)]; a=A[-1]
        if a['out'] is not None or str(n) in s['final']: continue
        o={}
        for v in RELS[n]:
            p=f'{d}/{n}-a{len(A)}-{v}.txt'; o[v]=open(p,errors='replace').read() if os.path.exists(p) else 'HARNESS: no output file'
        a['out']=o; a['round']=R; k+=1
    save(s); print('ingested',k)
elif cmd=='judge':
    R=int(sys.argv[2]); k=0
    with open(f'{W}/llm/r{R}-judge.in.jsonl','w') as out:
        for n in ORDER:
            A=s['att'][str(n)]; a=A[-1]
            if str(n) in s['final'] or a['judge'] is not None or a['out'] is None: continue
            left=MAXATT-len(A)
            p=head(n)+thread(n)+f"\n--- ATTEMPT {len(A)} of {MAXATT}: your script ---\n{a['script']}\n--- bug signature you gave: {a['sig']}\n"
            for v in RELS[n]:
                tag='REFERENCE (newest)' if v==REF and v not in TESTED[n] else 'RELEASE UNDER TEST'
                p+=f"\n--- OUTPUT on {tag} {v} ---\n{clip(a['out'][v])}\n"
            vk=', '.join(f'"{v}":"BUG|OK|NA|UNCLEAR"' for v in TESTED[n])
            p+=(f"\nRead the outputs and judge. Attempts left after this one: {left}. If the script did not run as intended (setup error, typo, wrong assumption, ambiguous output, or it clearly did not exercise the reported code path) and attempts are left, set retry=true and give a corrected full script. Otherwise retry=false and give final verdicts for every RELEASE UNDER TEST, each decided from that release's own output.\n"
                f'Answer JSON: {{"ran_as_intended":true|false,"verdicts":{{{vk}}},"reference_verdict":"BUG|OK|NA|UNCLEAR","why":"one line","retry":true|false,"script":"full corrected script if retry else empty","bug_signature":"for the new script, or empty"}}')
            out.write(json.dumps({'id':f'{n}|j{len(A)}','system':SYSTEM,'prompt':p})+'\n'); k+=1
    print(k,'judge prompts')
elif cmd=='ingest_judge':
    R=int(sys.argv[2]); k=0
    for l in open(f'{W}/llm/r{R}-judge.out.jsonl'):
        r=json.loads(l); n=r['id'].split('|')[0]; A=s['att'][n]
        if r.get('error'): s['errors']+=1; j={'error':r['error'],'verdicts':{},'retry':False}
        else:
            s['calls']+=1
            try: j=parse(r['text'])
            except Exception as e: j={'parse_error':str(e),'verdicts':{},'retry':False}
        A[-1]['judge']=j
        if j.get('retry') and len(A)<MAXATT and j.get('script'):
            A.append({'script':j['script'],'sig':j.get('bug_signature',''),'out':None,'judge':None}); k+=1
        else: s['final'][n]={'verdicts':j.get('verdicts',{}),'ref':j.get('reference_verdict'),'attempts':len(A),'why':j.get('why'),'ran':j.get('ran_as_intended')}
    save(s); print('retries',k,'final',len(s['final']),'calls',s['calls'],'errors',s['errors'])
elif cmd=='baseline':
    with open(W+'/llm/baseline.in.jsonl','w') as out:
        for p in SAMP['pairs']:
            q=thread(p['issue'])+f"\nIs this bug present on YugabyteDB {p['release']}? Answer present or absent, then one line why."
            out.write(json.dumps({'id':f"{p['issue']}|{p['release']}",'system':'','prompt':q})+'\n')
    print(len(SAMP['pairs']))
