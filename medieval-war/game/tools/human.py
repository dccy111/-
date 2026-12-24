"""CC0 MakeHuman 인체 데이터를 조립한다. 단위 m, Y가 위, +Z가 정면, +X가 캐릭터의 왼쪽."""
import json, gzip, struct, os
import numpy as np
MH=os.environ['MH_DATA']; ARA=os.environ['ARA_ASSETS']

def load_base():
    V=[];VT=[];groups={};g=None
    for l in open(f'{MH}/3dobjs/base.obj'):
        p=l.split()
        if not p: continue
        if p[0]=='v': V.append([float(x) for x in p[1:4]])
        elif p[0]=='vt': VT.append([float(x) for x in p[1:3]])
        elif p[0]=='g': g=p[1]; groups.setdefault(g,[])
        elif p[0]=='f': groups[g].append([[int(a)-1 for a in q.split('/')[:2]] for q in p[1:]])
    return np.array(V),np.array(VT),groups

def target(path):
    i=[];d=[]
    op=gzip.open if path.endswith('.gz') else open
    for l in op(f'{MH}/targets/{path}.target','rt'):
        if l.startswith('#') or not l.strip(): continue
        p=l.split(); i.append(int(p[0])); d.append([float(x) for x in p[1:4]])
    return np.array(i,int),np.array(d).reshape(-1,3)

def shape(V,mix):
    V=V.copy()
    for name,w in mix.items():
        i,d=target(name)
        if len(i): V[i]+=d*w
    return V

def pack(name):
    d=gzip.open(f'{ARA}/proxies/{name}.pack').read()
    n=struct.unpack('<I',d[4:8])[0]; h=json.loads(d[8:8+n]); base=8+n; base+=(-base)%4
    T={'Uint32Array':'<u4','Float32Array':'<f4','Uint8Array':'u1','Uint16Array':'<u2','Int32Array':'<i4'}
    # 배열 시작 위치는 전체 길이에서 역산한다
    end=max(a['offset']+a['length']*np.dtype(T[a['type']]).itemsize for a in h['arrays'])
    base=len(d)-end if 0<=len(d)-end-(8+n)<8 else base
    return h['meta'],{a['name']:np.frombuffer(d,T[a['type']],a['length'],base+a['offset']) for a in h['arrays']}

BONES=[ # 이름, 부모, 관절 위치로 쓸 원본 뼈
 ('Hips',None,None),('Spine','Hips','spine04'),('Spine1','Spine','spine03'),('Chest','Spine1','spine02'),
 ('Neck','Chest','neck01'),('Head','Neck','head')]
for s in 'LR':
    BONES+=[(f'Clav{s}','Chest',f'clavicle.{s}'),(f'UpArm{s}',f'Clav{s}',f'upperarm01.{s}'),(f'ForeArm{s}',f'UpArm{s}',f'lowerarm01.{s}'),
            (f'Twist{s}',f'ForeArm{s}',f'lowerarm02.{s}'),(f'Hand{s}',f'ForeArm{s}',f'wrist.{s}'),
            (f'Pauld{s}',f'Clav{s}',f'upperarm01.{s}'),(f'Elbow{s}',f'UpArm{s}',f'lowerarm01.{s}')]
    for f in range(1,6):
        for k in range(1,4): BONES.append((f'F{f}{k}{s}',f'Hand{s}' if k==1 else f'F{f}{k-1}{s}',f'finger{f}-{k}.{s}'))
    BONES+=[(f'Thigh{s}','Hips',f'upperleg01.{s}'),(f'Shin{s}',f'Thigh{s}',f'lowerleg01.{s}'),(f'Foot{s}',f'Shin{s}',f'foot.{s}'),
            (f'Toe{s}',f'Foot{s}',f'toe2-1.{s}'),(f'Knee{s}',f'Thigh{s}',f'lowerleg01.{s}')]
BI={b[0]:i for i,b in enumerate(BONES)}

def bone_map(n):
    s=n[-1] if n[-2:] in('.L','.R') else ''
    b=n[:-2] if s else n
    if b in('root','pelvis','spine05'): return 'Hips'
    if b=='spine04': return 'Spine'
    if b=='spine03': return 'Spine1'
    if b in('spine02','spine01','breast'): return 'Chest'
    if b in('neck01','neck02'): return 'Neck'
    if b in('clavicle','shoulder01'): return 'Clav'+s
    if b.startswith('upperarm'): return 'UpArm'+s
    if b=='lowerarm01': return 'ForeArm'+s
    if b=='lowerarm02': return 'Twist'+s
    if b=='wrist' or b.startswith('metacarpal'): return 'Hand'+s
    if b.startswith('finger'): return f'F{b[6]}{b[8]}{s}'
    if b.startswith('upperleg'): return 'Thigh'+s
    if b.startswith('lowerleg'): return 'Shin'+s
    if b=='foot': return 'Foot'+s
    if b.startswith('toe'): return 'Toe'+s
    return 'Head'

class Human:
    def __init__(s,mix):
        V,s.VT,s.groups=load_base(); V=shape(V,mix)
        rig=json.load(open(f'{MH}/rigs/default.mhskel')); W=json.load(open(f'{MH}/rigs/default_weights.mhw'))['weights']
        jp=lambda j:V[rig['joints'][j]].mean(0)
        feet=V[[f[0] for q in s.groups['body'] for f in q]][:,1].min()
        s.V=(V-[0,feet,0])*0.1
        J={n:(jp(b['head']),jp(b['tail'])) for n,b in rig['bones'].items()}
        cv=lambda p:(p-np.array([0,feet,0]))*0.1
        s.J=np.zeros((len(BONES),3))
        for i,(n,p,src) in enumerate(BONES):
            s.J[i]=cv(J[src][0]) if src else cv((J['upperleg01.L'][0]+J['upperleg01.R'][0])/2)+[0,0.03,0]
        s.tail={n:cv(J[n][1]) for n in J}
        w=np.zeros((len(V),len(BONES)))
        for n,l in W.items():
            if l: a=np.array(l); w[a[:,0].astype(int),BI[bone_map(n)]]+=a[:,1]
        s.W=w/np.maximum(w.sum(1,keepdims=True),1e-9)
    def j(s,n): return s.J[BI[n]]
    def proxy(s,name):
        m,a=pack(name); r=a['refs'].reshape(-1,3).astype(int); w=a['weights'].reshape(-1,3); o=a['offsets'].reshape(-1,3)
        sc=np.array([abs(s.V[v1][k]-s.V[v2][k])/d for k,(v1,v2,d) in enumerate(m['scale'])]) if m.get('scale') else np.full(3,.1)
        P=(s.V[r]*w[...,None]).sum(1)+o*sc
        W=(s.W[r]*w[...,None]).sum(1); W=np.clip(W,0,None); W/=np.maximum(W.sum(1,keepdims=True),1e-9)
        F=[];U=[];k=0
        for n in map(int,a["faceSizes"]):
            F.append(a['faceVerts'][k:k+n]); U.append(a['faceUVs'][k:k+n]); k+=n
        return P,W,F,U,a['uvs'].reshape(-1,2)
