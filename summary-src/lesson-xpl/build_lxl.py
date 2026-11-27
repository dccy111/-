import json, re, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lxl_data import L
F = sys.argv[1] if len(sys.argv) > 1 else '/home/user/-/mulchi-web/index.html'
H = open(F, encoding='utf-8').read()
D = json.loads(re.search(r'<script id="data" type="application/json">(.*?)</script>', H, re.S).group(1))
X = json.loads(re.search(r'<script id="xpl" type="application/json">(.*?)</script>', H, re.S).group(1).replace('<\\/', '</'))
SK = {s['id']: s for s in D['skills']}; IT = {i['id']: dict(i, sid=s['id']) for s in D['skills'] for i in s['items']}
bad = []; out = {}
for sid, v in L.items():
    s = SK.get(sid)
    if not s or not s.get('lesson'): bad.append(f'{sid}: no lesson'); continue
    cards = s['lesson']['cards']; n = len(cards)
    if len(v['ex']) > 2: bad.append(f'{sid}: ex>2')
    ex = []
    afters = set()
    for a, iid, lead in v['ex']:
        if not (0 <= a < n): bad.append(f'{sid}: after {a} out of range')
        if a in afters: bad.append(f'{sid}: dup after {a}')
        afters.add(a)
        it = IT.get(iid)
        if not it or it['sid'] != sid or it['k'] != 'ox' or iid not in X: bad.append(f'{sid}: bad ex item {iid}')
        elif X[iid].get('er'): bad.append(f'{sid}: er item {iid}')
        if len(lead) > 28: bad.append(f'{sid}: lead too long {len(lead)}')
        ex.append(dict(a=a, id=iid, lead=lead))
    pts = []
    if len(v['pts']) > 3: bad.append(f'{sid}: pts>3')
    for iid in v['pts']:
        if iid not in X or IT[iid]['sid'] != sid or X[iid].get('er') or not X[iid].get('m'): bad.append(f'{sid}: bad pt {iid}')
        pts.append(iid)
    refs = {}
    for k, iid in v['refs'].items():
        if not (0 <= k < n) or cards[k]['t'] not in ('ox', 'cloze', 'pick', 'match', 'case'): bad.append(f'{sid}: ref card {k} not a question')
        if iid not in X or IT[iid]['sid'] != sid or X[iid].get('er'): bad.append(f'{sid}: bad ref {iid}')
        refs[str(k)] = iid
    out[sid] = dict(ex=ex, pts=pts, refs=refs)
if bad: print('\n'.join(bad)); sys.exit(1)
blob = json.dumps(out, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
H = re.sub(r'<script id="lxl" type="application/json">.*?</script>\n', '', H, flags=re.S)
H = H.replace('<script id="data" type="application/json">', f'<script id="lxl" type="application/json">{blob}</script>\n<script id="data" type="application/json">', 1)
open(F, 'w', encoding='utf-8').write(H)
print('lxl skills', len(out), 'ex', sum(len(v['ex']) for v in out.values()), 'bytes', len(blob))
