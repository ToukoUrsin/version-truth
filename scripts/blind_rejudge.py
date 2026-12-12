# Blind re-judge, pre-registered in eval/prereg-blind.md. usage: python3 scripts/blind_rejudge.py prep|score RUN_DIRS...
import json, sys, re, random, os
cmd, dirs = sys.argv[1], sys.argv[2:]
OUT = 'eval/blind'; os.makedirs(OUT, exist_ok=True)
VER = re.compile(r'(?<![\w.])(?:2\.\d{1,2}|20\d\d\.\d)(?:\.\d+){1,2}(?:-b\d+)?(?![\w])')
SHORT = re.compile(r'(?<![\w.])(?:2\.(?:1[4-9]|2\d)|202[3-6]\.[1-4])(?![\w.]?\d)')
HDR = re.compile(r'\n--- OUTPUT on (REFERENCE \(newest\)|RELEASE UNDER TEST) (\S+) ---\n')
def finals():
    for d in dirs:
        L = d + '/llm'
        if not os.path.isdir(L): continue
        for f in sorted(os.listdir(L)):
            m = re.match(r'r(\d+)-judge\.out\.jsonl$', f)
            if not m: continue
            ins = {}
            for l in open(L + '/r%s-judge.in.jsonl' % m.group(1)):
                j = json.loads(l); ins[j['id']] = j
            for l in open(L + '/' + f):
                o = json.loads(l)
                try: v = json.loads(re.search(r'\{[\s\S]*\}', o.get('text') or '').group(0))
                except Exception: continue
                if v.get('retry') or not v.get('verdicts') or o['id'] not in ins: continue
                yield d, o['id'], ins[o['id']], v
if cmd == 'prep':
    rnd = random.Random(11); n = 0; keys = {}
    with open(OUT + '/in.jsonl', 'w') as out:
        for d, cid, it, v in finals():
            p = it['prompt']; parts = HDR.split(p); head = parts[0]; secs = []
            for i in range(1, len(parts), 3): secs.append((parts[i], parts[i + 1], parts[i + 2]))
            tail_m = re.search(r'\nRead the outputs and judge\.[\s\S]*$', secs[-1][2]) if secs else None
            if not tail_m: continue
            tail = tail_m.group(0); secs[-1] = (secs[-1][0], secs[-1][1], secs[-1][2][:tail_m.start()])
            tested = [s[1] for s in secs if s[0] != 'REFERENCE (newest)']
            codes = ['build-' + c for c in 'ABCDEFGHJKLMNP'[:len(tested)]]; rnd.shuffle(codes); cmap = dict(zip(tested, codes))
            body = []
            sh = secs[:]; rnd.shuffle(sh)
            for kind, ver, txt in sh:
                lab = 'REFERENCE (newest release)' if kind.startswith('REFERENCE') else 'RELEASE UNDER TEST ' + cmap[ver]
                body.append('\n--- OUTPUT on %s ---\n%s\n' % (lab, txt.strip('\n')))
            vk = ', '.join('"%s":"BUG|OK|NA|UNCLEAR"' % c for c in sorted(codes))
            tail = re.sub(r'Attempts left after this one: \d+', 'Attempts left after this one: 0', tail)
            tail = re.sub(r'"verdicts":\{[^}]*\}', '"verdicts":{' + vk + '}', tail)
            text = head + ''.join(body) + tail
            text = VER.sub('[version]', text); text = SHORT.sub('[version]', text)
            system = SHORT.sub('[version]', VER.sub('[version]', it['system']))
            bid = '%s|%s' % (d.split('/up3/')[-1], cid)
            keys[bid] = {'map': cmap, 'orig': v['verdicts']}
            out.write(json.dumps({'id': bid, 'system': system, 'prompt': text}) + '\n'); n += 1
    json.dump(keys, open(OUT + '/keys.json', 'w'))
    print(n, 'blind prompts')
else:
    keys = json.load(open(OUT + '/keys.json')); rows = []
    for l in open(OUT + '/out.jsonl'):
        o = json.loads(l); k = keys.get(o['id'])
        if not k: continue
        try: v = json.loads(re.search(r'\{[\s\S]*\}', o.get('text') or '').group(0)).get('verdicts', {})
        except Exception: v = {}
        for rel, code in k['map'].items():
            if rel not in k['orig']: continue
            rows.append({'id': o['id'], 'release': rel, 'orig': k['orig'][rel], 'blind': v.get(code, 'MISSING')})
    with open(OUT + '/rows.jsonl', 'w') as f:
        for r in rows: f.write(json.dumps(r) + '\n')
    dec = [r for r in rows if r['orig'] in ('BUG', 'OK')]
    same = sum(r['orig'] == r['blind'] for r in dec)
    fl = lambda a, b: sum(r['orig'] == a and r['blind'] == b for r in dec)
    res = {'what': 'eval/prereg-blind.md', 'calls': len(keys), 'pairs_bug_or_ok': len(dec), 'same': same, 'agreement': round(same / max(1, len(dec)), 4),
           'bug_to_ok': fl('BUG', 'OK'), 'ok_to_bug': fl('OK', 'BUG'), 'to_na_unclear_missing': sum(r['blind'] not in ('BUG', 'OK') for r in dec)}
    json.dump(res, open(OUT + '/result.json', 'w'), indent=1); print(json.dumps(res))
