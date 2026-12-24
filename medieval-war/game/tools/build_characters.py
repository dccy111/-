"""CC0 인체 위에 15세기 갑옷과 의복을 만들어 GLB로 내보낸다."""
import sys, json, struct, bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils import Vector
from human import *
OUT=sys.argv[1]
nrm=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
bump=lambda x,c,w:np.exp(-((x-c)/w)**2)
def bw(**k):
    w=np.zeros(len(BONES))
    for n,v in k.items(): w[BI[n]]=v
    return w/w.sum()

class Builder:
    def __init__(s): s.m={}
    def add(s,mat,P,W,F,UV=None,FU=None,flip=False,N=None,tint=None):
        """F: 면 목록, FU: 코너별 UV 인덱스"""
        P=np.asarray(P,float); W=np.asarray(W,float)
        T=[];TU=[]
        for i,f in enumerate(F):
            u=FU[i] if FU is not None else f
            for k in range(1,len(f)-1):
                a=(f[0],f[k],f[k+1]); b=(u[0],u[k],u[k+1])
                if flip: a=a[::-1]; b=b[::-1]
                T.append(a);TU.append(b)
        T=np.array(T,int);TU=np.array(TU,int)
        if N is None:
            n=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]); N=np.zeros_like(P)
            for k in range(3): np.add.at(N,T[:,k],n)
            N=nrm(N)
        if UV is None: UV=np.zeros((len(P),2));TU=T
        key=T.reshape(-1).astype(np.int64)*(len(UV)+1)+TU.reshape(-1)
        uq,ix,inv=np.unique(key,return_index=True,return_inverse=True)
        vi=T.reshape(-1)[ix];ui=TU.reshape(-1)[ix]
        c=np.ones((len(vi),3)) if tint is None else np.broadcast_to(tint,(len(P),3))[vi]
        s.m.setdefault(mat,[]).append((P[vi],N[vi],np.asarray(UV)[ui],W[vi],c.copy(),inv.reshape(-1,3)))
    def merged(s):
        o={}
        for k,l in s.m.items():
            b=0;I=[]
            for a in l: I.append(a[5]+b); b+=len(a[0])
            o[k]=[np.concatenate([a[i] for a in l]) for i in range(5)]+[np.concatenate(I)]
        return o

def tube(B,mat,path,r,W,closed=False,n=5,uv=20):
    path=np.asarray(path,float);m=len(path)
    t=np.roll(path,-1,0)-np.roll(path,1,0)
    if not closed: t[0]=path[1]-path[0];t[-1]=path[-1]-path[-2]
    t=nrm(t);c=path.mean(0)
    a=nrm(np.cross(t,nrm(path-c)+[1e-4,2e-4,0]));b=np.cross(t,a)
    th=np.linspace(0,2*np.pi,n,endpoint=False)
    R=np.broadcast_to(np.asarray(r,float).reshape(-1,1,1),(m,1,1))
    P=path[:,None]+R*(np.cos(th)[None,:,None]*a[:,None]+np.sin(th)[None,:,None]*b[:,None])
    W=np.broadcast_to(np.asarray(W).reshape(-1,1,len(BONES)) if np.ndim(W)>1 else np.asarray(W)[None,None],(m,n,len(BONES)))
    L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(path,axis=0),axis=1))]
    F=[];
    for i in range(m if closed else m-1):
        for j in range(n): F.append([i*n+j,i*n+(j+1)%n,((i+1)%m)*n+(j+1)%n,((i+1)%m)*n+j])
    UV=np.stack([np.repeat(L*uv,n),np.tile(th/6.28*.2,m)],1)
    P=P.reshape(-1,3); 
    # 바깥을 향하도록 면 방향 확인
    f=F[0];nn=np.cross(P[f[1]]-P[f[0]],P[f[2]]-P[f[0]]);fl=np.dot(nn,P[f[0]]-path[0])<0
    B.add(mat,P,W.reshape(-1,len(BONES)),F,UV,flip=fl)

def sphere(B,mat,c,r,W,n=6,sq=(1,1,1)):
    P=[];F=[]
    for i in range(n+1):
        for j in range(n*2): 
            a=np.pi*i/n;b=np.pi*j/n;P.append([np.sin(a)*np.cos(b),np.cos(a),np.sin(a)*np.sin(b)])
    for i in range(n):
        for j in range(n*2): F.append([i*2*n+j,i*2*n+(j+1)%(2*n),(i+1)*2*n+(j+1)%(2*n),(i+1)*2*n+j])
    B.add(mat,np.array(P)*r*np.array(sq)+c,np.broadcast_to(W,(len(P),len(BONES))),F,np.array(P)[:,:2]*.1,N=nrm(np.array(P)/np.array(sq)))
    
def sheet(B,mat,G,W,closed=False,th=.0025,edge=.003,uv=(1,1),ends=(True,True),rivets=None,inner=False,center=None,uvG=None,edgemat=None,tint=None):
    """격자 G[nv,nu,3]를 두께와 말린 테두리가 있는 판으로 만든다."""
    nv,nu=G.shape[:2]
    W=np.broadcast_to(W,(nv,nu,len(BONES))).reshape(-1,len(BONES))
    P=G.reshape(-1,3);F=[]
    for i in range(nv-1):
        for j in range(nu if closed else nu-1):
            k=(j+1)%nu;F.append([i*nu+j,i*nu+k,(i+1)*nu+k,(i+1)*nu+j])
    if uvG is None:
        du=np.linalg.norm(np.diff(G,axis=1,append=G[:,:1]),axis=2).mean(0);U=np.r_[0,np.cumsum(du)][:nu+1]
        dv=np.linalg.norm(np.diff(G,axis=0),axis=2).mean(1);Vv=np.r_[0,np.cumsum(dv)]
    else: U,Vv=uvG
    UV=np.array([[U[j]*uv[0],Vv[i]*uv[1]] for i in range(nv) for j in range(nu+1)])
    FU=[]
    for i in range(nv-1):
        for j in range(nu if closed else nu-1): FU.append([i*(nu+1)+j,i*(nu+1)+j+1,(i+1)*(nu+1)+j+1,(i+1)*(nu+1)+j])
    c=G.reshape(-1,3).mean(0) if center is None else center
    A=np.array(F);n=np.cross(P[A[:,1]]-P[A[:,0]],P[A[:,2]]-P[A[:,0]])
    cc=c if np.ndim(c)==1 else c
    flip=(n*(P[A[:,0]]-cc)).sum()<0
    B.add(mat,P,W,F,UV,FU,flip=flip,tint=tint)
    N=np.zeros_like(P)
    for k in range(4): np.add.at(N,A[:,k],n)
    N=nrm(N)*(-1 if flip else 1)
    if inner: B.add(mat,P-N*th,W,F,UV,FU,flip=not flip,tint=np.full(3,.35))
    em=edgemat or mat
    Wg=W.reshape(nv,nu,-1)
    if edge:
        if closed:
            if ends[0]: tube(B,em,G[0],edge,Wg[0],True)
            if ends[1]: tube(B,em,G[-1],edge,Wg[-1],True)
        else:
            loop=np.concatenate([G[0],G[1:,-1],G[-1,::-1][1:],G[1:-1,0][::-1]]);wl=np.concatenate([Wg[0],Wg[1:,-1],Wg[-1,::-1][1:],Wg[1:-1,0][::-1]])
            tube(B,em,loop,edge,wl,True)
    if rivets:
        Ng=N.reshape(nv,nu,3)
        for (i,j) in rivets: sphere(B,'brass',G[i,j]+Ng[i,j]*.0006,.0036,Wg[i,j],3,(1,1,1))
    return N.reshape(nv,nu,3)

class Caster:
    def __init__(s,V,F): s.t=BVHTree.FromPolygons([Vector(v) for v in V],[list(map(int,f)) for f in F])
    def r(s,c,d,far=.45):
        h=s.t.ray_cast(Vector(c+d*far),Vector(-d),far)
        return np.nan if h[0] is None else far-h[3]

def smooth_r(R,su=1.5,sv=1.0,closed=True,env=True):
    R=np.array(R,float)
    nv,nu=R.shape
    x=np.arange(nu)
    for i in range(nv):
        b=np.isnan(R[i])
        if b.all(): continue
        if b.any(): R[i][b]=np.interp(x[b],x[~b],R[i][~b],period=nu if closed else None)
    y=np.arange(nv)
    for j in range(nu):
        b=np.isnan(R[:,j])
        if b.any(): R[b,j]=np.interp(y[b],y[~b],R[~b,j])
    def g(A,s,ax,wrap):
        if s<=0: return A
        k=int(3*s)+1;w=np.exp(-(np.arange(-k,k+1)/s)**2/2);w/=w.sum()
        A=np.pad(A,[(k,k) if a==ax else (0,0) for a in(0,1)],mode='wrap' if wrap else 'edge')
        return np.apply_along_axis(lambda v:np.convolve(v,w,'valid'),ax,A)
    S=g(g(R,su,1,closed),sv,0,False)
    if env and min(R.shape)>2:      # 몸이 판을 뚫지 않도록 바깥쪽으로 감싼다
        for _ in range(5): S=g(g(np.maximum(R-.0015,S),su,1,closed),sv,0,False)
    return S

def limb(C,A,Bp,t0,t1,nv,nu,th0=-np.pi,th1=np.pi,front=(0,0,1),su=1.5,sv=1.):
    """뼈대 축을 따라 단면 반지름을 재서 매끈한 관을 만든다."""
    a=nrm(Bp-A);f=np.array(front,float);f=nrm(f-a*np.dot(f,a));sd=np.cross(a,f)
    closed=th1-th0>6.28
    T=np.linspace(t0,t1,nv);TH=np.linspace(th0,th1,nu,endpoint=not closed)
    D=np.cos(TH)[:,None]*f+np.sin(TH)[:,None]*sd
    cen=A+T[:,None]*(Bp-A)
    R=np.array([[C.r(c,d,.2) for d in D] for c in cen])
    return cen,D,smooth_r(R,su,sv,closed),T,TH
mk=lambda cen,D,R:cen[:,None]+R[...,None]*D[None]

def build(kind,mix,skin,seed):
    h=Human(mix);B=Builder();rng=np.random.default_rng(seed)
    body=h.groups['body'];V=h.V;W=h.W
    dom=W.argmax(1);name=[b[0] for b in BONES]
    fd=lambda F,names:[ [c[0] for c in f] for f in F if name[dom[f[0][0]]] in names]
    tights=h.groups['helper-tights']
    heavy=kind=='knight'
    # ---------- 피부: 옷에 가려지는 면은 뺀다
    keep=[]
    for f in body:
        n=name[dom[f[0][0]]];y=V[f[0][0]][1]
        if n in('Head','Neck') or (n in('Chest','ClavL','ClavR') and y>1.40 and not heavy): keep.append(f)
    N=np.zeros_like(V)
    for f in body:
        q=[c[0] for c in f];n=np.cross(V[q[1]]-V[q[0]],V[q[2]]-V[q[0]]);N[q]+=n
    N=nrm(N)
    remap=lambda Fs:(lambda ids:(ids,{a:i for i,a in enumerate(ids)}))(sorted({c[0] for f in Fs for c in f}))
    def put(mat,Fs,off=0,VV=None,uvscale=1,tint=None):
        ids,mp=remap(Fs);P=(V if VV is None else VV)[ids]+N[ids]*(off if np.ndim(off)==0 else off[ids][:,None])
        B.add(mat,P,W[ids],[[mp[c[0]] for c in f] for f in Fs],h.VT*uvscale,[[c[1] for c in f] for f in Fs],tint=None if tint is None else tint[ids])
    ey=h.proxy('eyes_high-poly')[0];eyy=ey[:,1].mean();fz=ey[:,2].max();d=V-[0,eyy,fz]
    low=ss(-.028,-.055,d[:,1]-.25*np.abs(d[:,0]))*ss(-.150,-.120,d[:,1])*ss(-.105,-.06,d[:,2]);lip=np.exp(-((d[:,0]/.026)**2+((d[:,1]+.0685)/.0095)**2)**2);beard=np.clip(low*(1-lip),0,1)*(.62 if heavy else .38)
    HC=h.j('Head')+[0,.055,.012]
    keep=[f for f in keep if not(lambda p:p[1]>eyy-.13 and p[2]<HC[2]+.021*ss(.035,.06,abs(p[0]))-.014 or p[1]>eyy+.075)(V[[c[0] for c in f]].mean(0))]
    put('skin',keep,tint=1-beard[:,None]*np.array([.50,.56,.58]))
    for p,mat in(('eyes_high-poly','eye'),('eyebrows_eyebrow%03d'%(1 if heavy else 9),'brow'),('eyelashes_eyelashes02','lash')):
        P,w,F,U,uv=h.proxy(p);B.add(mat,P,w,F,uv,U)
    # ---------- 장갑: 손 전체
    hands=[f for f in body if name[dom[f[0][0]]][:4] in('Hand',) or name[dom[f[0][0]]][0]=='F' and name[dom[f[0][0]]][1].isdigit() or name[dom[f[0][0]]].startswith('Twist')]
    put('leather',hands,.0022,uvscale=6)
    # ---------- 두건(아밍캡): 얼굴을 뺀 머리
    eyeY=h.proxy('eyes_high-poly')[0][:,1].mean();hc=h.j('Head')+[0,.055,.012]
    def hood(f):
        p=V[[c[0] for c in f]].mean(0);n=name[dom[f[0][0]]]
        if n not in('Head','Neck'): return False
        return p[1]>eyeY+.058 or p[2]<hc[2]+.021*ss(.035,.06,abs(p[0])) and p[1]>eyeY-.15 or (n=='Neck' and p[1]<eyeY-.17)
    hf=[f for f in body if hood(f)]
    # 귀를 눌러 덮는 매끈한 두건: 면을 펴고 가장자리에 단을 두른다
    ids,mp=remap(hf);P=V[ids].copy();Fi=[[mp[c[0]] for c in f] for f in hf]
    cnt={}
    for f in Fi:
        for k in range(len(f)):
            e=(f[k],f[(k+1)%len(f)]);cnt.setdefault(tuple(sorted(e)),[]).append(e)
    E=np.array(list(cnt));bd=[v[0] for v in cnt.values() if len(v)==1];Eb=np.array(bd);isb=np.zeros(len(P),bool);isb[Eb.ravel()]=True
    def rel(P,E,l,mask):
        S=np.zeros_like(P);c=np.zeros(len(P));np.add.at(S,E[:,0],P[E[:,1]]);np.add.at(S,E[:,1],P[E[:,0]]);np.add.at(c,E[:,0],1);np.add.at(c,E[:,1],1)
        Q=P.copy();Q[mask]+=l*(S[mask]/c[mask][:,None]-P[mask]);return Q
    c0=np.array([0,eyeY+.02,hc[2]-.02])
    for _ in range(40): P=rel(rel(P,Eb,.5,isb),E,.6,~isb)
    q=P-c0;hd=V[[c[0] for f in body for c in f if name[dom[c[0]]]=='Head']];P=c0+q*(1+.0095/np.linalg.norm(q,axis=1))[:,None]
    B.add('linen',P,W[ids],Fi,h.VT*5,[[c[1] for c in f] for f in hf])
    nx={a:b for a,b in bd}
    while nx:
        a0,b=nx.popitem();lp=[a0]
        while b!=a0 and b in nx: lp.append(b);b=nx.pop(b)
        if len(lp)>8: tube(B,'linen',P[lp],.0022,W[ids][lp],True)
    # ---------- 몸통 측정용 표면
    tors=Caster(V,fd(body,('Hips','Spine','Spine1','Chest','ClavL','ClavR','Neck','ThighL','ThighR'))+[])
    jS=h.j('Chest')
    nu=64;TH=np.linspace(-np.pi,np.pi,nu,endpoint=False)          # 0=앞, +=왼쪽
    D=np.stack([np.sin(TH),0*TH,np.cos(TH)],1)
    def torso(ys,su=2.2,sv=1.6,zc=.0):
        cen=np.stack([0*ys,ys,0*ys+zc],1)
        R=np.array([[tors.r(c,d,.4) for d in D] for c in cen]);R=np.where(R>.27,np.nan,R)
        return cen,smooth_r(R,su,sv)
    hem=.70 if not heavy else .80
    # ---------- 갬비슨(누비옷): 몸통·팔은 타이츠 도우미 메시를 부풀린다
    def cloth(mat,names,off,scale,ymin=-9,ymax=9,smoothit=3,tint=None):
        Fs=[f for f in tights if name[dom[f[0][0]]] in names and ymin<V[f[0][0]][1]<ymax]
        ids,mp=remap(Fs);P=V[ids].copy();Fi=[[mp[c[0]] for c in f] for f in Fs]
        E=np.array([[f[k],f[(k+1)%len(f)]] for f in Fi for k in range(len(f))])
        def lap(P,l):
            S=np.zeros_like(P);n=np.zeros(len(P))
            np.add.at(S,E[:,0],P[E[:,1]]);np.add.at(n,E[:,0],1);np.add.at(S,E[:,1],P[E[:,0]]);np.add.at(n,E[:,1],1)
            return P+l*(S/n[:,None]-P)
        for _ in range(smoothit): P=lap(lap(P,.5),-.35)
        A=np.array([f[:3] for f in Fi]);nn=np.cross(P[A[:,1]]-P[A[:,0]],P[A[:,2]]-P[A[:,0]]);n=np.zeros_like(P)
        for k in range(3): np.add.at(n,A[:,k],nn)
        for _ in range(3): n=nrm(lap(nrm(n),.5))
        o=off(P,[name[dom[i]] for i in ids]) if callable(off) else off
        P=P+n*np.reshape(o,(-1,1) if np.ndim(o) else ())
        if mat=='gambeson' and not heavy:   # 목깃 안쪽으로 파고든 천은 옷깃 아래로 누른다
            r=np.hypot(P[:,0],P[:,2]-.012);P[:,1]=np.minimum(P[:,1],1.432+ss(.10,.15,r)*.2)
        # 부위별 원통 UV(실제 길이 m)
        UV=[];FU=[]
        for f,fi in zip(Fs,Fi):
            b=name[dom[f[0][0]]];s=b[-1]
            if b[:-1] in('UpArm','ForeArm','Twist','Hand'): a,c,r=(h.j('UpArm'+s),h.j('ForeArm'+s),.055) if b[:-1]=='UpArm' else (h.j('ForeArm'+s),h.j('Hand'+s),.05)
            elif b[:-1] in('Thigh','Shin','Foot','Toe'): a,c,r=(h.j('Thigh'+s),h.j('Shin'+s),.08) if b[:-1]=='Thigh' else (h.j('Shin'+s),h.j('Foot'+s),.055)
            else: a,c,r=np.array([0,1.5,0]),np.array([0,.9,0]),.15
            ax=nrm(c-a);fr=nrm(np.array([0,0,1.])-ax*ax[2]);sd=np.cross(ax,fr);an=[]
            for v in fi:
                q=P[v]-a;an.append([np.arctan2(q@sd,q@fr),q@ax])
            an=np.array(an);
            if np.ptp(an[:,0])>np.pi: an[an[:,0]<0,0]+=2*np.pi
            FU.append(list(range(len(UV),len(UV)+len(fi))));UV+=[[x*r*scale,y*scale] for x,y in an]
        UV=np.round(np.array(UV),5);u,inv=np.unique(UV,axis=0,return_inverse=True);inv=inv.reshape(-1)
        B.add(mat,P,W[ids],Fi,u,[[inv[i] for i in f] for f in FU])
        return P,Fi,W[ids],n
    TOR=('Hips','Spine','Spine1','Chest','ClavL','ClavR');ARM=('UpArmL','UpArmR','ForeArmL','ForeArmR','TwistL','TwistR')
    LEG=('ThighL','ThighR','ShinL','ShinR','FootL','FootR','ToeL','ToeR')
    if heavy: cloth('gambeson',TOR+ARM,lambda P,n:np.array([.005 if x[:4] in('UpAr','Fore') else .002 if x[:4]=='Twis' else .006 for x in n]),1)
    else: GP=cloth('gambeson',TOR+ARM,lambda P,n:np.array([.017 if x[:4]in('UpAr',) else .013 if x[:4]=='Fore' else .009 if x[:4]=='Twis' else .019 for x in n]),1)
    cloth('wool',LEG,.001 if heavy else .004,1,ymin=.0 if heavy else .2)
    # ---------- 치마(갬비슨 자락 / 사슬 자락)
    def skirt(mat,y0,y1,add,flare,n=13,wave=.006,edge=.004,uv=(1,1),slit=False):
        ys=np.linspace(y0,y1,n);cen,R=torso(np.maximum(ys,.93),2.5,1.2)
        t=np.linspace(0,1,n)[:,None];R=R+add+flare*t**1.2
        R=R+wave*t*np.sin(TH*11+seed)*(1+.5*np.sin(TH*3))
        G=cen[:,None]*0;G=np.stack([np.zeros((n,nu)),np.broadcast_to(ys[:,None],(n,nu)),np.zeros((n,nu))],2)+R[...,None]*D[None]
        w=np.zeros((n,nu,len(BONES)));k=(ss(.97,.70,ys)*.72)[:,None]
        l=ss(-.09,.09,G[...,0]);w[...,BI['ThighL']]=k*l;w[...,BI['ThighR']]=k*(1-l);w[...,BI['Hips']]=1-k
        up=ss(.98,1.06,ys)[:,None];w*=1-up[...,None];w[...,BI['Spine']]+=up
        sheet(B,mat,G,w,True,.006,edge,uv,ends=(False,True))
    if heavy:
        skirt('mail',1.02,.735,.020,.030,wave=.004,edge=.0025)
        skirt('gambeson',1.02,.80,.012,.02)
    else: skirt('gambeson',1.04,.66,.021,.075,n=15,wave=.010,edge=.005)
    # ---------- 허리띠
    def belt(y,add,hgt=.036,tilt=0):
        ys=np.array([y+hgt/2,y,y-hgt/2]);cen,R=torso(ys);G=mk(cen,D,R+add);G[...,1]+=tilt*np.sin(TH)
        sheet(B,'leather',G,bw(Hips=.5,Spine=.5),True,.003,.0018,(4,4))
        z=R[1,nu//2]+add
        c=np.array([0,y,z+.004]);sq=np.array([[-.026,-.026,0],[.026,-.026,0],[.026,.026,0],[-.026,.026,0]])
        tube(B,'brass',np.concatenate([np.linspace(sq[i],sq[(i+1)%4],4)[:-1] for i in range(4)])+c,.0035,bw(Hips=.5,Spine=.5),True)
        tube(B,'brass',[c+[-.026,0,.002],c+[.02,0,.004]],.0022,bw(Hips=.5,Spine=.5))
        return R[1]+add
    if not heavy:
        r=belt(1.03,.036)
        j=int(nu*.5+nu*(-.23)) ; p=np.array([D[j][0]*r[j],.955,D[j][2]*r[j]])    # 주머니
        sphere(B,'leather',p+D[j]*.022,.055,bw(Hips=.7,ThighR=.3),8,(.75,1.05,.5))
        tube(B,'leather',[p+[0,.09,0]+D[j]*.004,p+[0,.03,0]+D[j]*.03],.008,bw(Hips=1))
    # 론델 단검 (오른쪽 허리)
    jx=int(nu*.5-nu*.16);cen,R=torso(np.array([1.0]));q=D[jx]*(R[0,jx]+.045)+[0,1.02,0];dv=nrm(np.array([-.25,-1,.12]))
    w=bw(Hips=.85,ThighR=.15)
    tube(B,'leather',[q,q+dv*.1,q+dv*.2,q+dv*.27],[.013,.012,.009,.004],w);tube(B,'wood',[q-dv*.012,q-dv*.055,q-dv*.105],[.010,.013,.010],w)
    for k in(.006,.108): tube(B,'brass',[q-dv*(k-.003),q-dv*(k+.003)],.024,w,n=14); sphere(B,'brass',q-dv*k,.024,w,6,(1,.25,1))

    # ================= 다리
    for s in 'LR':
        sg=1 if s=='L' else -1
        hip,kn,an,toe=h.j('Thigh'+s),h.j('Shin'+s),h.j('Foot'+s),h.j('Toe'+s)
        cT=Caster(V,fd(body,('Thigh'+s,'Shin'+s)));cF=Caster(V,fd(body,('Foot'+s,'Toe'+s,'Shin'+s)))
        if heavy:
            cen,Dl,R,T,Th=limb(cT,hip,kn,.27,.93,12,30,-2.15,2.15)
            R=R+.013+.008*bump(T,.27,.05)[:,None]+.006*bump(Th,0,.22)[None]*np.ones((12,1))
            G=mk(cen,Dl,R);G[0,:,1]+=.03*np.sin(Th*sg)          # 바깥쪽이 높다
            sheet(B,'steel',G,bw(**{'Thigh'+s:1}),center=cen.mean(0),rivets=[(1,j) for j in range(2,29,5)])
            for t in(.45,.72):
                c2,D2,R2,_,_=limb(cT,hip,kn,t-.018,t+.018,2,28);sheet(B,'leather',mk(c2,D2,R2+.011),bw(**{'Thigh'+s:1}),True,.002,.0012,(4,4))
            # 무릎 (폴레인): 앞쪽 반구와 바깥 날개, 위아래 라메
            nvp,nup=11,19;v=np.linspace(-1,1,nvp);u=np.linspace(-1,1,nup);ax=nrm(kn-hip)
            fz=nrm(np.array([sg*.08,0,1.])-ax*np.dot([sg*.08,0,1.],ax));sx=np.cross(ax,fz)
            for m,(o,sc,hh) in enumerate([(.0,1,.060),(-.052,.93,.032),(.055,.93,.036)]):
                a=u*1.75;rr=.074*sc*(1-.16*(v[:,None]**2))+(.012*bump(a,0,.3)[None]*(1-v[:,None]**2) if m==0 else 0)
                if m==0: rr=rr+.045*ss(.9,1.7,-a*sg)[None]*(1-np.abs(v[:,None])**2*.75)   # 바깥 날개
                P=kn+[0,0,.004]+ax*((o+v*hh)[:,None,None])+rr[...,None]*(np.cos(a)[None,:,None]*fz+np.sin(a)[None,:,None]*sx)
                sheet(B,'steel',P,bw(**{'Knee'+s:1} if m==0 else {'Knee'+s:.5,('Thigh' if m==1 else 'Shin')+s:.5}),center=kn,rivets=[(5,3),(5,15)] if m==0 else None)
            cen,Dl,R,T,Th=limb(cT,kn,an,.13,.93,16,32)
            R=R+.009+.004*bump(Th,0,.18)[None]+.008*bump(T,.93,.05)[:,None]+.004*bump(T,.13,.05)[:,None]
            sheet(B,'steel',mk(cen,Dl,R),bw(**{'Shin'+s:1}),True,rivets=[(i,j) for i in(3,8,13) for j in(7,9,23,25)])
            c2,D2,R2,_,_=limb(cT,kn,an,.35,.40,2,32);sheet(B,'leather',mk(c2,D2,R2+.0115),bw(**{'Shin'+s:1}),True,.002,.0012,(4,4))
        # 발: 신발과 철신
        Fs=[f for f in tights if name[dom[f[0][0]]] in('Foot'+s,'Toe'+s,'Shin'+s) and V[f[0][0]][1]<(.11 if heavy else .36)]
        ids,mp=remap(Fs);P=V[ids].copy();P2=nrm(P-(an+[0,.02,.06])*[1,0,1]-[0,.05,0])
        Fi=[[mp[c[0]] for c in f] for f in Fs];A=np.array([f[:3] for f in Fi]);nn=np.cross(P[A[:,1]]-P[A[:,0]],P[A[:,2]]-P[A[:,0]]);n=np.zeros_like(P)
        for k in range(3): np.add.at(n,A[:,k],nn)
        n=nrm(n);P=P+n*(.006 if heavy else .007+.004*ss(.2,.33,P[:,1])[:,None]+.003*np.sin(P[:,1:2]*150)*ss(.08,.12,P[:,1:2])*ss(.3,.2,P[:,1:2]))
        P[:,1]=np.maximum(P[:,1],.004)
        yl=P[:,1:2];uvb=np.stack([np.arctan2(P[:,0]-an[0],P[:,2]-an[2])*.06,P[:,1]+P[:,2]],1)*4
        B.add('leather',P,W[ids],Fi,uvb)
        # 밑창
        th=np.linspace(0,2*np.pi,36,endpoint=False);lo=P[P[:,1]<.05];c0=np.array([(lo[:,0].min()+lo[:,0].max())/2,0,(lo[:,2].min()+lo[:,2].max())/2])
        ring=[]
        for a in th:
            d=np.array([np.sin(a),0,np.cos(a)]);k=(lo-c0)@d;perp=np.abs((lo-c0)@np.array([d[2],0,-d[0]]));ring.append(np.max(k[perp<.013]) if (perp<.013).any() else .04)
        ring=smooth_r(np.array([ring]),1.2,0)[0]+.004;d=np.stack([np.sin(th),0*th,np.cos(th)],1)
        Gs=np.stack([c0+d*ring[:,None]*k+[0,y,0] for k,y in((.02,.0),(.98,.0),(1.02,.006),(1.0,.016),(.9,.02))])
        ws=np.zeros((5,36,len(BONES)));tt=ss(toe[2]-.03,toe[2]+.02,Gs[...,2]);ws[...,BI['Toe'+s]]=tt;ws[...,BI['Foot'+s]]=1-tt
        sheet(B,'leather',Gs,ws,True,edge=0,inner=False,uv=(4,4),tint=np.full(3,.5),center=c0+[0,.01,0])
        if heavy:
            fw=nrm((toe-an)*[1,0,1]);sx=np.cross([0,1,0],fw);a=np.linspace(-1.62,1.62,17)
            zs=np.linspace(-.045,.232,8)
            cF2=Caster(P,Fi)
            for i in range(7):
                rows=[]
                for z in(zs[i]-.006,(zs[i]+zs[i+1])/2,zs[i+1]+.004):
                    c=an*[1,0,1]+fw*z+[0,.022,0];r=np.array([cF2.r(c,np.sin(x)*sx+np.cos(x)*np.array([0,1.,0]),.2) for x in a])
                    if np.isnan(r).all(): r=np.full(17,.03)
                    r=smooth_r(np.where(r>.13,.13,r)[None],1.5,0,False)[0];r=np.minimum(r,.095)
                    rows.append(c+(r+.006+(0 if i%2 else .0015))[:,None]*(np.sin(a)[:,None]*sx+np.cos(a)[:,None]*np.array([0,1.,0])))
                t=float(ss(toe[2]-an[2]-.02,toe[2]-an[2]+.02,zs[i]+.018))
                sheet(B,'steel',np.array(rows),bw(**{'Toe'+s:t+1e-6,'Foot'+s:1-t+1e-6}),center=an*[1,0,1]+fw*(zs[i]+.018)+[0,.02,0],edge=.0016)
        else:
            c2,D2,R2,_,_=limb(cT,kn,an,.29,.43,3,28);G=mk(c2,D2,R2+np.array([.017,.024,.020])[:,None]);sheet(B,'leather',G,bw(**{'Shin'+s:1}),True,.004,.004,(4,4),tint=np.full(3,.8))
            c2,D2,R2,_,_=limb(cT,kn,an,.07,.10,2,28);sheet(B,'leather',mk(c2,D2,R2+.008),bw(**{'Shin'+s:1}),True,.002,.0015,(4,4))

    # ================= 팔
    for s in 'LR':
        sg=1 if s=='L' else -1
        sh,el,wr=h.j('UpArm'+s),h.j('ForeArm'+s),h.j('Hand'+s);tip=h.j('F31'+s)
        cU=Caster(V,fd(body,('UpArm'+s,'ForeArm'+s,'Twist'+s)));cH=Caster(V,fd(body,('Hand'+s,'F21'+s,'F31'+s,'F41'+s,'F51'+s)))
        au=nrm(el-sh);af=nrm(wr-el);out=nrm(np.array([sg*1.,.6,0])-au*np.dot([sg*1.,.6,0],au))
        if heavy:
            cen,Dl,R,T,Th=limb(cU,sh,el,.36,.86,8,28,front=out);sheet(B,'steel',mk(cen,Dl,R+.0135+.003*bump(T,.36,.06)[:,None]),bw(**{'UpArm'+s:1}),True)
            cen,Dl,R,T,Th=limb(cU,el,wr,.16,.86,10,28,front=out);sheet(B,'steel',mk(cen,Dl,R+.0105+.006*bump(T,.16,.08)[:,None]),bw(**{'ForeArm'+s:.75,'Twist'+s:.25}),True,rivets=[(i,j) for i in(2,7) for j in(6,8,20,22)])
            # 팔꿈치 (쿠터)
            ob=nrm(nrm(el-sh)-nrm(wr-el));ax=nrm(au+af);ob=nrm(ob-ax*np.dot(ob,ax));sx=np.cross(ax,ob)
            v=np.linspace(-1,1,9);a=np.linspace(-1.9,1.9,21);inn=np.sign(np.dot(sx,[0,0,1]))
            rr=.056*(1-.22*v[:,None]**2)+.016*bump(a,0,.35)[None]*(1-v[:,None]**2)+.034*ss(1.,1.9,a*inn)[None]*(1-.8*v[:,None]**2)
            P=el+ax*(v*.055)[:,None,None]+rr[...,None]*(np.cos(a)[None,:,None]*ob+np.sin(a)[None,:,None]*sx)
            sheet(B,'steel',P,bw(**{'Elbow'+s:1}),center=el,rivets=[(4,3),(4,17)])
            # 어깨 (폴드론): 덮개 + 라메 4장
            v=np.linspace(0,1,10);a=np.linspace(-1.95,1.95,27)
            sx=np.cross(au,out);top=nrm(out)
            s0=-.052;S=s0+v*.115;rr=.088*np.sqrt(np.clip(1-((S-.03)/.112)**2,.05,1));rr=rr[:,None]*(1+.10*bump(a,0,1.0))[None]
            P=sh+au*S[:,None,None]+top*.004+rr[...,None]*(np.cos(a)[None,:,None]*top+np.sin(a)[None,:,None]*sx)
            sheet(B,'steel',P,bw(**{'Pauld'+s:1}),center=sh+au*.02,edge=.0036,rivets=[(8,j) for j in(3,8,13,18,23)])
            for i in range(4):
                S=np.array([.052+.026*i,.066+.026*i,.084+.026*i]);r0=.0905-.0055*i;aa=np.linspace(-1.75+.08*i,1.75-.08*i,23)
                rr=np.array([r0-.002,r0,r0-.0015])[:,None]*(1+.07*bump(aa,0,1.))[None]
                P=sh+au*S[:,None,None]+top*.002+rr[...,None]*(np.cos(aa)[None,:,None]*top+np.sin(aa)[None,:,None]*sx)
                k=(i+1)/5;sheet(B,'steel',P,bw(**{'Pauld'+s:1-k,'UpArm'+s:k}),center=sh+au*.08,edge=.0018,rivets=[(1,2),(1,20)])
        # 장갑 목과 손등
        ah=nrm(tip-wr);dors=nrm(np.cross(h.j('F51'+s)-h.j('F21'+s),ah)*-sg)
        cen,Dl,R,T,Th=limb(cU,el,wr,.72,1.0,7,28,front=out)
        fl=np.linspace(1,0,7)[:,None];R=R+(.012 if heavy else .017)+(.026 if heavy else .014)*fl**1.6
        sheet(B,'steel' if heavy else 'leather',mk(cen,Dl,R),bw(**{'Hand'+s:.35,'Twist'+s:.65}),True,edge=.0025,uv=(1,1) if heavy else (4,4),rivets=[(1,j) for j in range(1,28,4)] if heavy else None)
        if heavy:
            c0=wr-ah*.004;a=np.linspace(-1.5,1.5,15);sx=np.cross(ah,dors);L=np.linalg.norm(tip-wr)
            for i in range(3):
                rows=[]
                for t in(i/3-.03,i/3+.17,i/3+.36):
                    c=wr+ah*L*t*1.03;r=np.array([cH.r(c,np.cos(x)*dors+np.sin(x)*sx,.1) for x in a])
                    if np.isnan(r).all(): r=np.full(15,.03)
                    r=smooth_r(r[None],1.3,0,False)[0];rows.append(c+(r+.0065+(i%2)*.0012)[:,None]*(np.cos(a)[:,None]*dors+np.sin(a)[:,None]*sx))
                sheet(B,'steel',np.array(rows),bw(**{'Hand'+s:1}),center=wr+ah*L*(i/3+.16)-dors*.01,edge=.0014)
            for f in range(1,6):
                J=[h.j(f'F{f}{k}{s}') for k in(1,2,3)];J.append(h.tail[f'finger{f}-3.{s}'])
                for k in range(3):
                    d=nrm(J[k+1]-J[k]);dn=nrm(dors-d*np.dot(dors,d)) if f>1 else nrm(np.cross(d,np.cross(dors+np.array([0,0,.6]),d)))
                    sx2=np.cross(d,dn);r=(.0112-.0012*k)*(1.12 if f==1 else 1 if f<5 else .88);aa=np.linspace(-1.35,1.35,9)
                    t=np.linspace(-.10,.98,4)[:,None,None]*np.linalg.norm(J[k+1]-J[k])
                    P=J[k]+d*t+(r*np.array([1.18,1.05,.98,.96]))[:,None,None]*(np.cos(aa)[None,:,None]*dn+np.sin(aa)[None,:,None]*sx2)
                    sheet(B,'steel',P,bw(**{f'F{f}{k+1}{s}':1}),center=(J[k]+J[k+1])/2,edge=.0009,inner=False)

    # ================= 몸통 갑옷
    if heavy:
        def shell(yb,ytop,add,nv=18,uv=(1,1),**k):
            v=np.linspace(0,1,nv);yt=ytop(np.abs(TH));ys=yb(TH)[None]*(1-v[:,None])+yt[None]*v[:,None]
            gy=np.linspace(ys.min(),ys.max(),40);cen,R=torso(gy,2.6,2.4)
            R2=np.stack([np.interp(ys[:,j],gy,R[:,j]) for j in range(nu)],1)
            R2=R2+add(TH[None],ys);G=np.stack([R2*D[:,0],ys,R2*D[:,2]],2)
            return sheet(B,'steel',G,bw(Chest=.75,Spine1=.25),True,edge=.0048,center=np.array([0,1.25,0]),**k),G
        ytop=lambda a:1.425-.105*ss(.75,1.35,a)+.135*ss(1.7,2.35,a)-.0*a+.02*bump(a,.62,.22)
        # 흉갑: 앞 능선, 허리 조임, 고딕 홈 주름
        add=lambda t,y:.024+.024*bump(y,1.27,.10)*ss(1.5,.3,np.abs(t))+.013*bump(t,0,.13)*ss(1.42,1.25,y)-.004*bump(y,1.09,.03)+.0022*np.cos(t*22)*ss(1.05,.5,np.abs(t))*ss(1.30,1.16,y)
        shell(lambda t:1.085+.0*t,ytop,add,rivets=[(16,j) for j in range(2,64,6)])
        # 하복부 겹판(플래카트): 가운데가 솟은 V자
        t=TH;v=np.linspace(0,1,9);yt=1.13+.145*np.clip(1-np.abs(t)/1.15,0,1)**.8;ys=1.075*(1-v[:,None])+yt[None]*v[:,None]
        gy=np.linspace(1.07,1.30,16);cen,R=torso(gy,2.6,2.4);R2=np.stack([np.interp(ys[:,j],gy,R[:,j]) for j in range(nu)],1)+add(t[None],ys)+.009
        jj=np.where(np.abs(t)<1.45)[0];G=np.stack([R2*D[:,0],ys,R2*D[:,2]],2)[:,jj];sheet(B,'steel',G,bw(Chest=.75,Spine1=.25),center=np.array([0,1.2,0]),edge=.003,rivets=[(1,2),(1,len(jj)-3)])
        # 폴드: 허리 아래 고리 5장
        for i in range(5):
            y=1.095-.034*i;ys=np.array([y,y-.02,y-.042]);cen,R=torso(np.maximum(ys,.95),2.8,.8);G=np.stack([0*ys,ys,0*ys],1)[:,None]+(R+.0225+.0085*i+np.array([0,.003,.005])[:,None])[...,None]*D[None]
            k=i/4;sheet(B,'steel',G,bw(Hips=.35+.65*k,Spine=.65*(1-k)+1e-6),True,edge=.0022,center=np.array([0,y,0]),rivets=[(1,16),(1,48),(1,30),(1,34)])
        # 태싯: 허벅지 앞 판
        for sg in(1,-1):
            a0=.44*sg;a=np.linspace(-.42,.42,13);v=np.linspace(0,1,10);RT=torso(np.array([.94,.95,.96]))[1][1]
            rows=[]
            for q in v:
                wdt=1-.55*q**2.2;c=np.array([0,.952-.21*q,0]);r=np.interp(a0+a*wdt,TH,RT)+.066+.034*q+.008*bump(a,0,.12)
                rows.append(c+r[:,None]*np.stack([np.sin(a0+a*wdt),0*a,np.cos(a0+a*wdt)],1))
            sheet(B,'steel',np.array(rows),bw(**{'Hips':.45,'Thigh'+('L' if sg>0 else 'R'):.55}),center=np.array([0,.85,0]),edge=.0035,rivets=[(1,2),(1,6),(1,10)])
            for o in(-.055,.055): 
                rq=np.interp(a0+o*3.4,TH,RT)+.058;p=np.array([np.sin(a0+o*3.4)*rq,.965,np.cos(a0+o*3.4)*rq]);q=nrm(p*[1,0,1]);tube(B,'leather',[p+q*.012+[0,.035,0],p+q*.010,p+q*.012-[0,.035,0]],.0065,bw(Hips=1))
        # 고짓(목가리개) + 사슬 옷깃
        nk=Caster(V,fd(body,('Neck','Head','Chest','ClavL','ClavR')))
        def neck(mat,y,rad,add,z,wt,edge,n=40):
            t=np.linspace(-np.pi,np.pi,n,endpoint=False);d=np.stack([np.sin(t),0*t,np.cos(t)],1)
            G=np.stack([np.array([0,yy,zz])+d*[r,1,r*1.08]+np.stack([0*t,dr*np.cos(t),0*t],1) for yy,r,zz,dr in zip(y,rad,z,add)]);sheet(B,mat,G,wt,True,edge=edge,center=np.array([0,np.mean(y),np.mean(z)]))
        neck('mail',[1.415,1.445,1.475,1.50],[.150,.112,.086,.080],[-.03,-.02,-.01,0],[.012,.014,.020,.026],bw(Chest=1),.002)
        neck('steel',[1.435,1.462,1.492,1.522,1.535],[.118,.100,.086,.081,.084],[-.018,-.014,-.008,0,0],[.018,.022,.026,.032,.033],bw(Chest=.6,Neck=.4),.0034)
        # 옆구리 끈
        for sg in(1,-1):
            for y in(1.15,1.24):
                cen,R=torso(np.array([y]));a=np.linspace(1.25,1.95,7)*sg;r=np.interp(a,TH,R[0])+.029
                tube(B,'leather',np.stack([np.sin(a)*r,0*a+y,np.cos(a)*r],1),.007,bw(Chest=.75,Spine1=.25))
    else:
        # 사슬 어깨 망토(스탠더드)와 누비 옷깃
        t=np.linspace(-np.pi,np.pi,48,endpoint=False);d=np.stack([np.sin(t),0*t,np.cos(t)],1)
        gP,gF,gW,gN=GP;cc=np.array([0,1.475,.012]);rd=np.array([.215,.175,.185])
        f=np.linalg.norm((gP-cc)/rd,axis=1);f*=1+.03*np.sin(np.arctan2(gP[:,0],gP[:,2])*14)
        Fs=[q for q in gF if min(f[i] for i in q)<1 and max(np.hypot(gP[i,0],gP[i,2]-.012) for i in q)>.098];ids=sorted({i for q in Fs for i in q});mp={a:i for i,a in enumerate(ids)}
        Q=gP[ids]+gN[ids]*.007;ff=f[ids];out=ff>1;Q[out]=cc+(Q[out]-cc)/ff[out][:,None]
        an=np.arctan2(Q[:,0],Q[:,2]);rr=np.linalg.norm(Q-cc,axis=1);FF=[[mp[i] for i in q] for q in Fs];uv=[];fu=[]
        for q in FF:   # 목을 중심으로 한 극좌표 UV, 등 쪽 이음매는 면마다 푼다
            a=an[q].copy()
            if np.ptp(a)>np.pi: a[a<0]+=2*np.pi
            fu.append(list(range(len(uv),len(uv)+len(q))));uv+=[[x*.17,rr[i]] for x,i in zip(a,q)]
        uv=np.round(np.array(uv),5);uq,inv=np.unique(uv,axis=0,return_inverse=True);inv=inv.reshape(-1)
        B.add('mail',Q,gW[ids],FF,uq,[[inv[i] for i in q] for q in fu])
        o=np.argsort(an[out]);ring=Q[out][o];tube(B,'mail',ring,.0035,gW[ids][out][o],True)
        G=np.stack([np.array([0,y,z])+d*[r,1,r*1.08] for y,r,z in((1.405,.158,-.012),(1.432,.128,-.002),(1.452,.100,.012),(1.475,.081,.02),(1.508,.075,.027),(1.525,.076,.03))]);sheet(B,'mail',G,bw(Chest=.55,Neck=.45),True,.004,.004)

    # ================= 투구
    head=Caster(V,fd(body,('Head',)));n=56;t=np.linspace(-np.pi,np.pi,n,endpoint=False);d=np.stack([np.sin(t),0*t,np.cos(t)],1)
    c=np.array([0,eyeY+.03,hc[2]+.004])
    mid=np.array([head.r(c,x,.3) for x in d]);top=V[[f[0][0] for f in body]][:,1].max()+.020-c[1]
    ex=(mid[np.abs(np.abs(t)-np.pi/2)<.3].mean()+.017);zf=mid[np.abs(t)<.25].mean()+.017;zb=mid[np.abs(t)>2.9].mean()+.019
    rad=np.sqrt(1/((np.sin(t)/ex)**2+(np.cos(t)/np.where(np.cos(t)>0,zf,zb))**2))
    Hw=bw(Head=1)
    if heavy:      # 살렛: 얼굴이 트이고 뒤로 꼬리가 빠진다
        a=np.abs(t);rim=.030*ss(1.25,.75,a)-.105*ss(.85,1.25,a)-.025*ss(2.0,3.0,a)
        rows=[]
        for v in np.linspace(0,1,17):
            ph=v*np.pi/2;y=np.where(True,rim+(top-rim)*np.sin(ph),0);below=np.clip(-y/.13,0,1)
            hh=np.clip(y/top,0,1);k=np.sqrt(np.clip(1-hh**2.2,0,1))
            r=rad*k*(1-.03*below)+below**1.6*(.012+.085*ss(1.9,3.0,a))
            r=r+.006*bump(np.sin(t),0,.10)*k
            rows.append(c+np.stack([np.sin(t)*r,y+.006*bump(np.sin(t),0,.10),np.cos(t)*r],1))
        sheet(B,'steel',np.array(rows),Hw,True,edge=.0042,center=c,ends=(True,False),rivets=[(1,j) for j in range(1,n,5)])
        # 들어 올린 면갑
        a=np.linspace(-1.45,1.45,31);rows=[]
        for v in np.linspace(0,1,8):
            el=.50+v*.62;r=np.interp(a,t,rad)+.010;y=np.sin(el)*(top+.012)*np.cos(a*.62)+.02*(1-np.cos(a*.62));hh=np.clip(y/(top+.012),0,1);k=np.sqrt(np.clip(1-hh**2.2,.0,1))
            rows.append(c+np.stack([np.sin(a)*r*k*1.02,y,np.cos(a)*r*k+.012*(1-v)*np.cos(a)],1))
        sheet(B,'steel',np.array(rows),Hw,center=c,edge=.0032)
        for sg in(1,-1): sphere(B,'brass',c+[sg*(ex+.013),.030,.02],.011,Hw,6,(.5,1,1))
        # 턱끈과 깃털
        tube(B,'leather',[c+[ex*.98,-.05,.01],c+[.062,-.115,.05],c+[0,-.135,.075],c+[-.062,-.115,.05],c+[-ex*.98,-.05,.01]],.005,Hw)
        p0=c+[0,top*.80,-zb*.62];tube(B,'brass',[p0+[0,-.01,.0],p0+[0,.035,-.022]],.007,Hw)
        for i in range(7):
            q=np.linspace(0,1,12);sp=(i-3)*.018;pth=p0+np.stack([sp*q**1.3*1.6,.03+.20*np.sin(q*1.9)*(1-.05*abs(i-3)),-.022-.22*q**1.6-.01*abs(i-3)*q],1)
            wd=.022*np.sin(np.clip(q*1.05+.08,0,1)*np.pi)**.6+.002
            G=np.stack([pth+[k*wd_ for k in(1,.25,0)] if False else pth+np.outer(wd*k,[1,.35,0]) for k in(-1,-.4,0,.4,1)],1);G[:,2,1]+=.004
            sheet(B,'plume',G,Hw,edge=0,uv=(1,1),uvG=(np.linspace(0,1,6),np.linspace(0,1,12)))
    else:          # 주전자 투구
        a=np.abs(t);rows=[]
        for v in np.linspace(0,1,13):
            hh=np.sin(v*np.pi/2);k=np.sqrt(np.clip(1-hh**2.3,0,1));r=rad*k*1.02+.004*bump(np.sin(t),0,.09)*k
            rows.append(c+np.stack([np.sin(t)*r,0*t+.028+(top+.006-.028)*hh,np.cos(t)*r],1))
        sheet(B,'steel',np.array(rows),Hw,True,edge=0,center=c,ends=(False,False))
        G=np.stack([c+np.stack([np.sin(t)*(rad*1.02+o),0*t+y,np.cos(t)*(rad*1.02+o)],1) for o,y in((.0,.034),(.004,.027),(.022,.020),(.045,.008),(.066,-.008))])
        sheet(B,'steel',G,Hw,True,edge=.0036,center=c+[0,-.3,0])
        G=np.stack([c+np.stack([np.sin(t)*(rad*1.02+.003),0*t+y,np.cos(t)*(rad*1.02+.003)],1) for y in(.050,.034)]);sheet(B,'steel',G,Hw,True,edge=.0016,center=c,rivets=[(0,j) for j in range(0,n,4)])
        tube(B,'leather',[c+[ex*1.0,.02,.01],c+[ex*.86,-.06,.022],c+[.055,-.118,.05],c+[0,-.137,.072],c+[-.055,-.118,.05],c+[-ex*.86,-.06,.022],c+[-ex*1.0,.02,.01]],.005,Hw)
    return h,B

def ao(M):
    P=np.concatenate([m[0] for m in M.values()]);b=0;T=[]
    for m in M.values(): T.append(m[5]+b);b+=len(m[0])
    T=np.concatenate(T);bvh=BVHTree.FromPolygons([Vector(p) for p in P],T.tolist());rng=np.random.default_rng(1)
    D=nrm(rng.normal(size=(20,3)))
    for k,m in M.items():
        if k in('eye','lash','brow','plume'): continue
        a=np.zeros(len(m[0]))
        for i,(p,n) in enumerate(zip(m[0],m[1])):
            o=Vector(p+n*.003);s=0
            for d in D:
                v=nrm(d+n*1.05);h=bvh.ray_cast(o,Vector(v),.10)
                s+=1 if h[0] is None else (h[3]/.10)**.7
            a[i]=s/len(D)
        m[4]=m[4]*(.18+.82*a[:,None]**1.25)

def write(path,h,M):
    blob=bytearray();views=[];acc=[]
    def put(a,ct,ty,tgt=None,mm=False):
        while len(blob)%4: blob.append(0)
        views.append({'buffer':0,'byteOffset':len(blob),'byteLength':a.nbytes,**({'target':tgt} if tgt else {})});blob.extend(a.tobytes())
        q={'bufferView':len(views)-1,'componentType':ct,'count':len(a),'type':ty}
        if mm: q['min']=a.min(0).tolist();q['max']=a.max(0).tolist()
        if ct in(5121,5123) and ty!='SCALAR' and a.dtype in(np.uint8,np.uint16) and mm is None: q['normalized']=True
        acc.append(q);return len(acc)-1
    nodes=[]
    for i,(n,p,_) in enumerate(BONES):
        o=h.J[i]-(h.J[BI[p]] if p else 0);nodes.append({'name':n,'translation':o.tolist()})
    for i,(n,p,_) in enumerate(BONES):
        if p: nodes[BI[p]].setdefault('children',[]).append(i)
    ibm=np.tile(np.eye(4,dtype='<f4'),(len(BONES),1,1));ibm[:,3,:3]=-h.J
    ib=put(ibm.reshape(-1,16).astype('<f4'),5126,'MAT4');mats=[];prims=[];tri=0
    for k,(P,N,UV,Wt,C,I) in M.items():
        o=np.argsort(-Wt,1)[:,:4];w=np.take_along_axis(Wt,o,1);w/=w.sum(1,keepdims=True);w8=np.round(w*65535).astype('<u2');w8[:,0]+=(65535-w8.astype(int).sum(1)).astype('<u2');tri+=len(I)
        at={'POSITION':put(P.astype('<f4'),5126,'VEC3',34962,True),'NORMAL':put(N.astype('<f4'),5126,'VEC3',34962),'TEXCOORD_0':put(np.stack([UV[:,0],1-UV[:,1]],1).astype('<f4'),5126,'VEC2',34962),
            'COLOR_0':put(np.c_[np.clip(C,0,1),np.ones(len(C))].__mul__(255).astype('u1'),5121,'VEC4',34962,None),'JOINTS_0':put(o.astype('u1'),5121,'VEC4',34962),'WEIGHTS_0':put(w8,5123,'VEC4',34962,None)}
        prims.append({'attributes':at,'indices':put(I.reshape(-1).astype('<u4'),5125,'SCALAR',34963),'material':len(mats)});mats.append({'name':k,'pbrMetallicRoughness':{'metallicFactor':float(k in('steel','mail','brass')),'roughnessFactor':.5}})
    nodes+=[{'name':'Body','mesh':0,'skin':0},{'name':'Root','children':[0,len(BONES)]}]
    g={'asset':{'version':'2.0','generator':'medieval-war build_characters.py'},'scene':0,'scenes':[{'nodes':[len(nodes)-1]}],'nodes':nodes,'meshes':[{'primitives':prims}],'materials':mats,
       'skins':[{'joints':list(range(len(BONES))),'inverseBindMatrices':ib,'skeleton':0}],'accessors':acc,'bufferViews':views,'buffers':[{'byteLength':len(blob)}]}
    j=json.dumps(g,separators=(',',':')).encode();j+=b' '*(-len(j)%4);blob+=b'\0'*(-len(blob)%4)
    open(path,'wb').write(struct.pack('<4sII',b'glTF',2,28+len(j)+len(blob))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(blob),b'BIN\0')+blob)
    print(path,'tri',tri,'verts',sum(len(m[0]) for m in M.values()),'KB',(len(blob)+len(j))//1024,{k:len(m[5]) for k,m in M.items()})

MIX={'knight':({'macrodetails/caucasian-male-young':.45,'macrodetails/caucasian-male-old':.42,'macrodetails/universal-male-young-maxmuscle-averageweight':.75,'macrodetails/universal-male-old-averagemuscle-averageweight':.25,
        'head/head-square':.35,'head/head-rectangular':.3,'chin/chin-width-incr':.35,'chin/chin-prominent-incr':.3,'cheek/l-cheek-bones-incr':.5,'cheek/r-cheek-bones-incr':.5,'eyebrows/eyebrows-trans-down':.5},'middleage',3),
     'footman':({'macrodetails/caucasian-male-young':.8,'macrodetails/caucasian-male-old':.12,'macrodetails/universal-male-young-averagemuscle-averageweight':.7,'macrodetails/universal-male-young-maxmuscle-minweight':.3,
        'head/head-oval':.3,'chin/chin-height-incr':.25,'cheek/l-cheek-inner-decr':.4,'cheek/r-cheek-inner-decr':.4,'eyebrows/eyebrows-angle-down':.4},'young',8)}
if __name__=='__main__':
    for k,(mix,skin,seed) in MIX.items():
        h,B=build(k,mix,skin,seed);M=B.merged();ao(M);write(f'{OUT}/{k}.glb',h,M)
