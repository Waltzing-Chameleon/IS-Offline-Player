# Repaints the fan map for the app. Not part of the build; src/art/map.webp is its result.
# Needs numpy, scipy, Pillow, and two files from https://notofthisworld.itch.io/ironlands-map in the current folder:
#   col.webp    the color version, 1545x2000
#   im-001.jpg  page 2 (no labels) of the PDF:  pdfimages -j IronlandsHanddrawnMap.pdf im
# Run: python3 paint-map.py im-001.jpg   then: convert map.png -quality 84 map.webp
import numpy as np, sys, json
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
W,H=1545,2000; rng=np.random.default_rng(4)
A={'shattered-wastes':[[150,-20],[1600,-20],[1600,640],[1545,585],[1510,558],[1440,524],[1340,508],[1290,452],[1210,392],[1140,382],[1080,336],[960,388],[870,356],[780,366],[720,372],[650,326],[570,288],[500,268],[400,272],[330,245],[270,203],[190,196]],
'veiled-mountains':[[190,196],[270,203],[330,245],[400,272],[500,268],[570,288],[650,326],[720,372],[780,366],[870,356],[960,388],[1080,336],[1140,382],[1210,392],[1290,452],[1340,508],[1440,524],[1510,558],[1545,585],[1600,640],[1600,860],[1500,860],[1430,640],[1345,585],[1270,520],[1150,492],[1000,506],[850,522],[700,480],[560,486],[420,492],[240,500]],
'tempest-hills':[[240,500],[420,492],[560,486],[700,480],[850,522],[1000,506],[1150,492],[1270,520],[1345,585],[1375,650],[1240,636],[1080,660],[1000,690],[880,700],[700,692],[560,704],[400,694],[200,705]],
'hinterlands':[[200,705],[400,694],[560,704],[700,692],[880,700],[1000,690],[1080,660],[1240,636],[1375,650],[1440,830],[1430,910],[1310,905],[1230,872],[1130,885],[1080,965],[960,968],[870,945],[760,905],[650,958],[520,985],[390,1045],[330,985],[318,900],[290,850],[215,830]],
'ragged-coast':[[215,830],[290,850],[318,900],[330,985],[390,1045],[430,1110],[500,1160],[560,1205],[590,1295],[640,1345],[700,1455],[790,1535],[900,1568],[985,1548],[985,1632],[900,1720],[800,1690],[640,1590],[560,1440],[440,1290],[340,1130],[240,960]],
'deep-wilds':[[390,1045],[520,985],[600,958],[720,985],[762,1030],[758,1150],[792,1225],[808,1290],[882,1340],[895,1400],[955,1470],[968,1545],[900,1568],[790,1535],[700,1455],[640,1345],[590,1295],[560,1205],[500,1160],[430,1110]],
'flooded-lands':[[1135,1345],[1235,1318],[1420,1300],[1420,1560],[1290,1672],[1125,1665],[1135,1530],[1115,1420]],
'havens':[[390,1045],[520,985],[650,958],[760,905],[870,945],[960,968],[1080,965],[1130,885],[1230,872],[1310,905],[1430,910],[1430,1330],[1420,1700],[1150,1790],[900,1790],[985,1632],[985,1548],[900,1568],[600,1300]],
'barrier-islands':[[160,930],[240,960],[340,1130],[440,1290],[560,1440],[640,1590],[800,1690],[890,1735],[960,1830],[800,1840],[600,1690],[400,1510],[280,1330],[190,1050]]}
order=['shattered-wastes','veiled-mountains','tempest-hills','hinterlands','ragged-coast','deep-wilds','flooded-lands','barrier-islands','havens']
C={'shattered-wastes':'#b9c8cf','veiled-mountains':'#7986a3','tempest-hills':'#a8824c','hinterlands':'#56877a','ragged-coast':'#a45a46','deep-wilds':'#40653a','flooded-lands':'#785f86','havens':'#aaa65c','barrier-islands':'#c98d4e'}
rgb=lambda h:np.array([int(h[i:i+2],16) for i in (1,3,5)],float)/255
col=np.asarray(Image.open('col.webp').convert('RGB').resize((W,H)),float)/255
ink0=Image.open([a for a in sys.argv if 'im-' in a][0]).convert('L')
# title out of the ink
d=ImageDraw.Draw(ink0); k=ink0.width/W; d.rectangle([int(700*k),int(70*k),int(1480*k),int(212*k)],fill=255)
ink=1-np.asarray(ink0.resize((W,H),Image.LANCZOS),float)/255
# sea: blue in the colour version, connected to the west edge or the bays
r,g,b=col[...,0],col[...,1],col[...,2]; blue=(b-r)>.17
lab,n=nd.label(blue); sz=nd.sum(blue,lab,range(1,n+1)); sea=np.isin(lab,[i+1 for i,s in enumerate(sz) if s>30000]); 
seaf=nd.binary_closing(sea,iterations=2); land=nd.binary_opening(~seaf,iterations=1)
q,qn=nd.label(land); qs=nd.sum(land,q,range(1,qn+1)); land=np.isin(q,[i+1 for i,v in enumerate(qs) if v>20000])
# islands: compact pale shapes inside the island chain; wave lines are thin and bluer
bm=Image.new('L',(W,H),0); ImageDraw.Draw(bm).polygon([tuple(p) for p in A['barrier-islands']],fill=1); bm=np.asarray(bm)>0
L0=col@np.array([.3,.59,.11]); c,cn=nd.label((L0>.70)&((b-r)<.17)&~land); ob=nd.find_objects(c); small=np.zeros((H,W),bool); keep=np.zeros((H,W),bool)
for i,o in enumerate(ob):
    o=tuple(slice(max(0,z.start-4),z.stop+4) for z in o); m=c[o]==i+1; n_=m.sum()
    if n_<10 or n_>5000: continue
    cy,cx=nd.center_of_mass(m); band=bm[min(H-1,int(cy+o[0].start)),min(W-1,int(cx+o[1].start))]; thick=nd.distance_transform_edt(m).max()
    if not band:
        ring=nd.binary_dilation(m,iterations=2)&~nd.binary_erosion(m)
        if n_>60 and thick>=4 and ink[o][ring].mean()>.15 and cx+o[1].start<1000: keep[o]|=nd.binary_dilation(nd.binary_fill_holes(m),iterations=1)
        continue
    if thick>=1.9: small[o]|=nd.binary_dilation(nd.binary_fill_holes(m),iterations=1)
land|=small|keep; print('islands',nd.label(small)[1])
ink=np.where(bm&~nd.binary_dilation(land&~small,iterations=6),np.where(small&~nd.binary_erosion(small),.62,0),ink)
# compass, scale and credit sit on the sea
for x0,y0,x1,y1 in [(90,1625,320,1920),(1300,1860,1470,1920)]: land[y0:y1,x0:x1]=False
# warped region index so borders wander like brushwork
def noise(s): z=nd.gaussian_filter(rng.standard_normal((H,W)),s); return z/z.std()
yy,xx=np.mgrid[0:H,0:W]; wx=np.clip(xx+noise(26)*9+noise(7)*2.5,0,W-1).astype(int); wy=np.clip(yy+noise(26)*9+noise(7)*2.5,0,H-1).astype(int)
idx=Image.new('L',(W,H),255); dr=ImageDraw.Draw(idx)
for i in reversed(range(len(order))): dr.polygon([tuple(p) for p in A[order[i]]],fill=i)
I=np.asarray(idx).copy(); near=nd.distance_transform_edt(I==255,return_indices=True)[1]; I=I[near[0],near[1]]; I=I[wy,wx]
li,ln=nd.label(land); sizes=nd.sum(land,li,range(1,ln+1)); main=1+int(np.argmax(sizes))
isl=land&(li!=main)
bi=order.index('barrier-islands'); I[((li==main)|keep)&(I==bi)]=order.index('ragged-coast')
hv=order.index('havens')
base=np.zeros((H,W,3)); tot=np.zeros((H,W))
for i,k_ in enumerate(order):
    m=nd.gaussian_filter((I==i).astype(float),3.2); base+=m[...,None]*rgb(C[k_]); tot+=m
base/=np.maximum(tot,1e-6)[...,None]
# paint texture: light and shade from the colour version, exaggerated
L=col@np.array([.3,.59,.11]); lo=nd.gaussian_filter(L,1.2)-nd.gaussian_filter(L,25); lo[60:235,660:1500]=0
wash=noise(60)*.028+noise(14)*.016+noise(1.2)*.012
base=base*(1+wash[...,None])+np.clip(lo,-.25,.12)[...,None]*.75
# dark rim just inside each border
e=np.zeros((H,W),bool); e[:,1:]|=I[:,1:]!=I[:,:-1]; e[1:]|=I[1:]!=I[:-1]; de=nd.distance_transform_edt(~e)
base*=(1-.20*np.exp(-(de/7)**2))[...,None]
# inland water
water=(b-r>.10)&land&(nd.uniform_filter((b-r),3)>.10)&(L<.82); water[:230,650:]=False; water&=nd.binary_erosion(land,iterations=3)
wm=nd.gaussian_filter(water.astype(float),.7)[...,None]; base=base*(1-wm)+wm*rgb('#2f5670')
# grime, so it sits with the rest of the app
g_=(base@np.array([.3,.59,.11]))[...,None]; base=(g_+(base-g_)*.74)*.86; base*=(1-.10*np.clip(noise(80),0,2))[...,None]
# coast shade
dl=nd.distance_transform_edt(land); base*=(1-.22*np.exp(-dl/6))[...,None]
ds=nd.distance_transform_edt(~land); t=np.exp(-ds/70)[...,None]; s=rgb('#16242f')*(1-t)+rgb('#3b6076')*t
seal=np.clip(nd.gaussian_filter(L,1)-nd.gaussian_filter(L,14),0,.1); seal[1610:1935,80:330]=0; seal[1840:1935,1290:1480]=0; seal[nd.binary_dilation(small,iterations=9)]*=.25
s=s*(1+(noise(45)*.06+noise(1.2)*.02)[...,None])+seal[...,None]*.9
lm=nd.gaussian_filter(land.astype(float),.6)[...,None]; out=base*lm+s*(1-lm)
# ink: dark on land; compass and scale turn pale so they read on dark water
a=np.clip(ink*1.45,0,1); inkc=rgb('#14171a')
onsea=(~land)&(ds>5); pale=np.zeros((H,W)); 
for x0,y0,x1,y1 in [(90,1625,320,1920),(1300,1860,1470,1920)]: pale[y0:y1,x0:x1]=1
seaink=np.where(pale>0,1,np.where(onsea,0,1)); a=a*seaink
out=out*(1-a[...,None])+a[...,None]*np.where(pale[...,None]>0,rgb('#c3ced4'),inkc)
Image.fromarray((np.clip(out,0,1)*255).astype('uint8')).save('map.png')
json.dump({'area':A},open('area.json','w'))
