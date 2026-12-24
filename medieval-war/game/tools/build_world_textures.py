"""배경용 타일링 재질: 돌벽, 회벽, 초가, 목재, 진흙, 풀."""
import sys,numpy as np
from PIL import Image,ImageDraw,ImageFilter
from multiprocessing import Pool
O=sys.argv[1];n=1024
def noise(b,seed,lo=0):
    r=np.random.default_rng(seed);f=np.fft.fftfreq(n)*n;k=np.hypot(*np.meshgrid(f,f));a=np.where(k>lo,1/np.maximum(k,1)**b,0);x=np.fft.ifft2(np.fft.fft2(r.normal(size=(n,n)))*a).real;x-=x.mean();return x/x.std()
def normal(h,s):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*s;dy=(np.roll(h,-1,0)-np.roll(h,1,0))*s;v=np.dstack([-dx,dy,np.ones_like(h)]);return v/np.linalg.norm(v,axis=2,keepdims=True)*.5+.5
def save(k,a,q=88): Image.fromarray((np.clip(a,0,1)*255).astype('u1')).save(f'{O}/{k}.jpg',quality=q)
def out(k,c,h,s,r): save(k+'_c',np.clip(c,0,1)**(1/2.2));save(k+'_n',normal(h,s),90);r=np.broadcast_to(r,(n,n));save(k+'_r',np.dstack([np.ones((n,n)),np.clip(r,.04,1),np.zeros((n,n))]))
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
mix=lambda a,b,t:a*(1-t[...,None])+b*t[...,None]
C=lambda *c:np.array(c)[None,None]
def warp(a,dx,dy):
    y,x=np.mgrid[0:n,0:n];return a[(y+dy).astype(int)%n,(x+dx).astype(int)%n]
def stone(_):     # 3m 타일: 층을 맞춰 쌓은 막돌 벽
    r=np.random.default_rng(3);hs=r.uniform(.7,1.4,11);ys=np.concatenate([[0],np.cumsum(hs/hs.sum())])*n
    y,x=np.mgrid[0:n,0:n].astype(float);wx=noise(1.8,1)*5;wy=noise(1.8,2)*4;X=(x+wx)%n;Y=(y+wy)%n
    row=np.clip(np.searchsorted(ys,Y,side='right')-1,0,10);d=np.full((n,n),0.);col=np.zeros((n,n,3));H=np.zeros((n,n));tl=np.zeros((n,n))
    for i in range(11):
        k=int(r.integers(5,9));ws=r.uniform(.6,1.7,k);e=np.concatenate([[0],np.cumsum(ws/ws.sum())])*n;o=r.uniform(0,n);m=row==i;XX=(X+o)%n;c=np.clip(np.searchsorted(e,XX,side='right')-1,0,k-1)
        for j in range(k):
            q=m&(c==j);a=np.minimum(XX[q]-e[j],e[j+1]-XX[q]);b=np.minimum(Y[q]-ys[i],ys[i+1]-Y[q]);R=16;dd=np.where((a<R)&(b<R),R-np.hypot(R-a,R-b),np.minimum(a,b));d[q]=dd
            g=r.uniform(.62,1.12);t=r.normal(0,.018)*np.array([1,.45,-.35])+r.normal(0,.004,3);col[q]=(np.array([.36,.335,.295])+t)*g;H[q]=r.uniform(-2,2)+r.normal(0,.03)*(XX[q]-e[j])+r.normal(0,.04)*(Y[q]-ys[i])
    f=noise(.9,5);b=noise(1.5,6);s=sm(3,13,d+f*1.5);h=s*(14+H+b*2+f*1.1)+(1-s)*(f*.8+b)
    pit=sm(1.2,2.2,noise(.7,8,20))*s;c=mix(C(.33,.30,.25)*(1+.10*f[...,None]),col*(1+.09*f+.10*b)[...,None],s);c*=(1-.35*pit-.45*np.exp(-((d-4)/5)**2))[...,None]
    li=sm(1.1,1.9,noise(1.25,9))*s*.6;c=mix(c,C(.33,.33,.23),li);st=sm(.5,2.2,noise(1.7,10));c*=(1-.28*st)[...,None]
    out('stone',c,h-pit*3,.42,.88+.05*f)
def plaster(_):   # 3m 타일: 흙 섞인 회벽, 벗겨진 자리
    f=noise(.8,20);b=noise(1.6,21);p=sm(1.35,1.6,noise(1.5,22)+.15*f);c=mix(C(.60,.54,.43)*(1+.05*f+.09*b)[...,None],C(.33,.235,.15)*(1+.15*f)[...,None],p)
    im=Image.new('L',(3*n,3*n));D=ImageDraw.Draw(im);r=np.random.default_rng(4)
    for _ in range(16):
        a=r.uniform(0,n,2);an=r.uniform(0,6.28);pts=[a]
        for _ in range(int(r.uniform(12,50))): an+=r.normal(0,.35);pts.append(pts[-1]+8*np.array([np.cos(an),np.sin(an)]))
        for ox in range(3):
            for oy in range(3): D.line([(u+ox*n,v+oy*n) for u,v in pts],fill=255,width=2)
    k=np.asarray(im.filter(ImageFilter.GaussianBlur(.7)))[n:2*n,n:2*n]/255.;c*=(1-.5*k)[...,None];g=sm(.4,2,noise(1.9,24));c*=(1-.22*g)[...,None]
    out('plaster',c,b*3+f*1.0-p*7-k*4,.32,.93+.03*f)
def straw(k,seed,nn,base,ang,L):   # 짚 가닥을 겹쳐 그린다
    r=np.random.default_rng(seed);im=Image.new('RGB',(n,n),tuple(int(v*255*.35) for v in base));hm=Image.new('L',(n,n),0);D=ImageDraw.Draw(im);E=ImageDraw.Draw(hm)
    for i in range(nn):
        x,y=r.uniform(0,n,2);a=np.pi/2+r.normal(0,ang);l=r.uniform(*L);g=r.uniform(.45,1.15)*(.55+.45*i/nn);t=r.normal(0,.03);cc=tuple(int(np.clip(v*g+t,0,1)*255) for v in base);z=int(40+200*i/nn*r.uniform(.7,1));w=int(r.integers(2,5))
        for ox in(-n,0,n):
            for oy in(-n,0,n):
                q=[x+ox,y+oy,x+ox+np.cos(a)*l,y+oy+np.sin(a)*l]
                if max(q[0],q[2])<0 or min(q[0],q[2])>n or max(q[1],q[3])<0 or min(q[1],q[3])>n: continue
                D.line(q,fill=cc,width=w);E.line(q,fill=z,width=w)
    c=(np.asarray(im)/255.)**2.2;h=np.asarray(hm.filter(ImageFilter.GaussianBlur(.8)))/255.;b=noise(1.6,seed+1);c=c*(1+.18*b)[...,None];out(k,c,h*14+b*2,.40,.95)
def wood(_):      # 1m 타일, 결은 세로
    r=np.random.default_rng(7);y,x=np.mgrid[0:n,0:n]/n;f=np.fft.fftfreq(n);X,Y=np.meshgrid(f,f)
    def an(sx,sy,s): v=np.fft.ifft2(np.fft.fft2(np.random.default_rng(s).normal(size=(n,n)))*np.exp(-((X*sx)**2+(Y*sy)**2)*20)).real;return v/v.std()
    g=an(1.2,70,31);g2=an(5,160,32);b=noise(1.7,33);ck=sm(1.7,2.3,an(1.5,110,34));c=C(.235,.165,.105)*(1+.20*g+.18*g2+.08*b)[...,None];c=mix(c,C(.25,.235,.21)*(1+.15*g)[...,None],sm(-.3,1.8,b)*.6);c*=(1-.75*ck)[...,None]
    out('timber',c,g*1.4+g2*1.6-ck*9+b,.42,.86+.05*g)
def mud(_):       # 4m 타일: 발자국으로 다져진 젖은 진흙
    r=np.random.default_rng(12);h=noise(1.7,41)*5;y,x=np.mgrid[0:n,0:n]
    for i in range(210):
        cx,cy=r.uniform(0,n,2);a=r.uniform(0,6.28);dx=(x-cx+n/2)%n-n/2;dy=(y-cy+n/2)%n-n/2;u=dx*np.cos(a)+dy*np.sin(a);v=-dx*np.sin(a)+dy*np.cos(a);q=np.hypot(u/31,v/(12+3*np.sin(u/14)));dp=r.uniform(4,9);h=h-dp*sm(1.05,.75,q)+dp*.45*np.exp(-((q-1.18)/.16)**2)
    f=noise(.85,42);p=sm(1.3,1.8,noise(.55,43,30));h=h+f*1.3+p*5;hh=(h-h.min())/(h.max()-h.min());w=sm(.52,.36,hh);c=C(.150,.108,.070)*(1+.12*f+.45*(hh-.5))[...,None];c=mix(c,C(.24,.215,.18),p*.5);c*=(1-.38*w)[...,None]
    out('mud',c,h,.30,.86-.42*w+.05*f)
def grass(_):
    r=np.random.default_rng(15);im=Image.new('RGB',(n,n),(38,34,20));hm=Image.new('L',(n,n),0);D=ImageDraw.Draw(im);E=ImageDraw.Draw(hm);P=[(74,82,34),(96,98,44),(122,112,62),(58,68,30),(140,124,76)]
    for i in range(30000):
        x,y=r.uniform(0,n,2);a=r.uniform(0,6.28);l=r.uniform(10,34);g=.5+.6*i/30000;cc=tuple(int(v*g*r.uniform(.8,1.15)) for v in P[r.integers(5)]);z=int(30+200*i/30000)
        for ox in(-n,0,n):
            for oy in(-n,0,n):
                q=[x+ox,y+oy,x+ox+np.cos(a)*l,y+oy+np.sin(a)*l]
                if max(q[0],q[2])<0 or min(q[0],q[2])>n or max(q[1],q[3])<0 or min(q[1],q[3])>n: continue
                D.line(q,fill=cc,width=2);E.line(q,fill=z,width=2)
    c=(np.asarray(im)/255.)**2.2*(1+.2*noise(1.6,16))[...,None];out('grass',c,np.asarray(hm)/255.*10+noise(1.6,17)*3,.35,.95)
def run(k): {'stone':stone,'plaster':plaster,'wood':wood,'mud':mud,'grass':grass,'thatch':lambda _:straw('thatch',50,15000,(.47,.40,.28),.07,(60,190)),'hay':lambda _:straw('hay',60,12000,(.66,.54,.30),3,(50,150))}[k](0)
if __name__=='__main__':
    with Pool(4) as p: p.map(run,['stone','plaster','wood','mud','grass','thatch','hay'])
