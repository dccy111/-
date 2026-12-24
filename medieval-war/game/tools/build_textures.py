"""타일링되는 재질 텍스처 생성: 색(albedo)과 노멀, ORM(G=거칠기, B=금속)."""
import sys,numpy as np
from PIL import Image
O=sys.argv[1];rng=np.random.default_rng(5)
def noise(n,b,seed=None):          # 주기적 스펙트럼 노이즈
    r=np.random.default_rng(seed);f=np.fft.fftfreq(n)*n;k=np.hypot(*np.meshgrid(f,f));a=np.where(k>0,1/np.maximum(k,1)**b,0)
    x=np.fft.ifft2(np.fft.fft2(r.normal(size=(n,n)))*a).real;x-=x.mean();return x/x.std()
def aniso(n,sx,sy,seed):
    r=np.random.default_rng(seed);f=np.fft.fftfreq(n);X,Y=np.meshgrid(f,f);x=np.fft.ifft2(np.fft.fft2(r.normal(size=(n,n)))*np.exp(-((X*sx)**2+(Y*sy)**2)*20)).real;return x/x.std()
def normal(h,s):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*s;dy=(np.roll(h,-1,0)-np.roll(h,1,0))*s;v=np.dstack([-dx,dy,np.ones_like(h)]);v/=np.linalg.norm(v,axis=2,keepdims=True);return v*.5+.5
def save(n,a,q=90): Image.fromarray((np.clip(a,0,1)*255).astype('u1')).save(f'{O}/{n}.jpg',quality=q)
def orm(r,m): return np.dstack([np.ones_like(r),np.clip(r,.04,1),np.broadcast_to(m,r.shape)])
def rgb(c,v): return np.array(c)[None,None]*v[...,None]
def scratches(n,k,seed,L=(20,160)):
    from PIL import ImageDraw
    r=np.random.default_rng(seed);im=Image.new('L',(n*3,n*3));d=ImageDraw.Draw(im)
    for _ in range(k):
        x,y=r.uniform(n,2*n,2);a=r.normal(0,.9);l=r.uniform(*L);v=int(r.uniform(40,220))
        for ox in(-n,0,n):
            for oy in(-n,0,n): d.line([x+ox,y+oy,x+ox+np.cos(a)*l,y+oy+np.sin(a)*l],fill=v,width=1)
    return np.asarray(im)[n:2*n,n:2*n]/255.
n=1024
# 강철: 망치 자국, 닦은 결, 긁힘, 옅은 녹
sc=scratches(n,260,1);big=noise(n,1.7,2);fine=noise(n,.8,3);br=aniso(n,2,60,4);rust=np.clip((noise(n,1.25,6)-1.35)*1.2,0,1)
v=1+.035*big+.02*br;A=rgb([.60,.60,.61],v);A=A*(1-rust[...,None]*.75)+rgb([.23,.115,.055],1+.2*fine)*rust[...,None]*.75;A+=sc[...,None]*.08
save('steel_c',A**(1/2.2));save('steel_n',normal(big*1.2+fine*.10-sc*.8-rust*.5*(1+fine),.35),93);save('steel_r',orm(.30+.055*big+.035*fine+.02*br+.15*sc+.45*rust,1-.75*rust))
# 사슬: 4-in-1 고리
m=512;c=4;H=np.zeros((m,m));y,x=np.mgrid[0:m,0:m]/m*c
for row in range(-1,c*2+2):
    for col in range(-1,c+2):
        cx=col+.5+(.5 if row%2 else 0);cy=row*.5+.25;dx=x-cx;dy=(y-cy)
        d=np.hypot(dx,dy);t=d-.40;h=np.sqrt(np.clip(.105**2-t**2,0,None))
        tilt=.22*dy*(1 if row%2 else -1)+.16
        H=np.maximum(H,np.where(h>0,h+tilt,0))
occ=np.clip(H/.34,0,1);save('mail_n',normal(H*m/c,.55),94);save('mail_c',(rgb([.46,.46,.47],.10+.90*occ**1.4*(1+.08*noise(m,1,8))))**(1/2.2));save('mail_r',orm(.38+.4*(1-occ)+.04*noise(m,1,9),np.where(H>.03,1,.2)))
# 직물 공통 짜임
def weave(n,k):
    y,x=np.mgrid[0:n,0:n]/n*k*2*np.pi;a=np.abs(np.sin(x/2))**.6;b=np.abs(np.sin(y/2))**.6;ch=(np.floor(x/2/np.pi)+np.floor(y/2/np.pi))%2;return np.where(ch>0,a*(.6+.4*b),b*(.6+.4*a))
# 누비: 세로 골과 바느질
w=weave(n,128);y,x=np.mgrid[0:n,0:n]/n;ch=8;u=(x*ch)%1;puff=np.abs(np.sin(np.pi*u))**.45;wr=noise(n,1.6,11)*(1-np.abs(u-.5)*1.2)
near=np.exp(-((np.minimum(u,1-u))/.05)**2);st=near*(np.sin(y*np.pi*2*48)>0);H=puff*9+wr*1.1+w*.35-st*2+aniso(n,50,4,12)*.45*near*2
save('gambeson_n',normal(H,.55),93);g=.62+.30*puff+.05*noise(n,1.2,13)+.10*(w-.6);dirt=np.clip(noise(n,1.5,14)*.10,-.2,.25);save('gambeson_c',(rgb([.80,.78,.74],g-dirt))**(1/2.2));save('gambeson_r',orm(.90+.05*noise(n,1,15),0))
# 모직, 리넨
for nm,k,c0,s0 in(('wool',90,[.80,.78,.75],16),('linen',110,[.74,.66,.52],20)):
    w=weave(n,k);f=noise(n,.55,s0);b=noise(n,1.6,s0+1);save(nm+'_n',normal(w*1.5+f*.5+b*1.6,.45),92);save(nm+'_c',rgb(c0,.72+.22*w+.06*f+.07*b)**(1/2.2));save(nm+'_r',orm(.92+.03*f,0))
# 가죽: 셀 무늬
pts=rng.uniform(0,1,(1500,2));from_=np.full((n,n),9.);s2=from_.copy();y,x=np.mgrid[0:n,0:n]/n
for p in pts:
    xi=(np.arange(-46,47)+int(p[0]*n))%n;yi=(np.arange(-46,47)+int(p[1]*n))%n;dx=np.arange(-46,47)/n-(p[0]*n%1)/n;d=np.hypot(*np.meshgrid(dx,np.arange(-46,47)/n-(p[1]*n%1)/n))
    ix=np.ix_(yi,xi);a=from_[ix];b=s2[ix];s2[ix]=np.where(d<a,a,np.minimum(b,d));from_[ix]=np.minimum(a,d)
cr=np.clip((s2-from_)*n/7,0,1);b=noise(n,1.6,30);sc=scratches(n,90,31,(10,80))
save('leather_n',normal(cr*1.8+b*2+noise(n,.9,32)*.35-sc*1.5,.5),92);save('leather_c',(rgb([.30,.155,.075],.70+.25*cr+.16*b)+sc[...,None]*.05)**(1/2.2));save('leather_r',orm(.60-.10*cr+.07*b+.12*sc,0))
# 피부 잔주름 노멀
f=noise(512,.95,40);cr2=noise(512,1.5,41);save('skin_n',normal(-np.abs(f)*.8+cr2*.5,.30),92)
