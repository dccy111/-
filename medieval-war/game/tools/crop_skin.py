"""피부 텍스처에서 실제로 쓰는 머리 부분만 남기고 나머지는 단색으로 채운다. 원본: ara3d-data(CC0) 폴더를 인자로 받는다."""
from PIL import Image,ImageDraw,ImageFilter
import json,struct,sys,numpy as np
SRC={'footman':'skin_young_caucasian_male2_bare','knight':'skin_middleage_caucasian_male_bare'}
for n in SRC:
    d=open(f'public/models/{n}.glb','rb').read();L=struct.unpack('<I',d[12:16])[0];J=json.loads(d[20:20+L]);m=[i for i,x in enumerate(J['materials']) if x['name']=='skin'][0]
    p=[p for q in J['meshes'] for p in q['primitives'] if p['material']==m][0]
    def rd(A,c,t):
        v=J['bufferViews'][A['bufferView']];return np.frombuffer(d,t,c,28+L+v.get('byteOffset',0)+A.get('byteOffset',0))
    A=J['accessors'][p['attributes']['TEXCOORD_0']];U=rd(A,A['count']*2,'<f4').reshape(-1,2);A=J['accessors'][p['indices']];I=rd(A,A['count'],{5125:'<u4',5123:'<u2'}[A['componentType']]).reshape(-1,3)
    im=Image.open(f'{sys.argv[1]}/textures/{SRC[n]}.jpg').convert('RGB');W,H=im.size;k=Image.new('L',im.size,0);D=ImageDraw.Draw(k)
    for t in I:
        q=[(U[i][0]*W,U[i][1]*H) for i in t]
        if max(abs(q[a][j]-q[b][j]) for a in range(3) for b in range(3) for j in(0,1))<300: D.polygon(q,fill=255)
    k=k.filter(ImageFilter.MaxFilter(25));base=Image.new('RGB',im.size,(205,165,135));base.paste(im,(0,0),k);base.save(f'public/textures/skin_{n}.jpg',quality=88);print(n,'사용 면적',round(float(np.mean(np.array(k)>0)),3))
