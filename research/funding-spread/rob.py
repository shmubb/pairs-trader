from tri2 import *
import sys
from concurrent.futures import ProcessPoolExecutor
F,P=panel()
def j(a): return a[0],run(F,P,**a[1])
J=[]
for reb,lk in ((24,72),(24,168),(72,168),(168,168),(168,336)): J.append((f"all reb{reb}h look{lk}h",dict(look=lk,k=10,reb=reb)))
for reb,lk in ((24,72),(24,168),(168,336)): J.append((f"HL+LT stocks reb{reb}h look{lk}h",dict(look=lk,k=5,reb=reb,venues=("HL","LT"))))
for m in (.5,2.,3.): J.append((f"base cost x{m}",dict(look=336,k=10,cmul=m)))
for ph in (24,72,120): J.append((f"base phase {ph}h",dict(look=336,k=10,phase=ph)))
J.append(("base lag 6h",dict(look=336,k=10,lag=6)))
for h in (0.,.1,.2): J.append((f"base hyst {h}",dict(look=336,k=10,hyst=h)))
def st(c): return c[:4]=="xyz:"
for n,a in J:
    if "stocks" in n: a["sel"]=st
if __name__=="__main__":
    with ProcessPoolExecutor(4) as ex:
        for n,o in ex.map(j,J): show(o,n)
    o,h=run(F,P,336,10,ret=True)
    # contribution by asset (gross funding+basis)
    f=F.fillna(0);d=P.diff().fillna(0); con={}
    for i,(t,c) in enumerate(h):
        e=h[i+1][0] if i+1<len(h) else F.index[-1]
        for a,(lo,hi) in c.items():
            m=(f.index>t)&(f.index<=e); con.setdefault(a,[0,0,0]); con[a][0]+=(f[(a,hi)][m].sum()-f[(a,lo)][m].sum())*1000; con[a][1]+=(d[(a,lo)][m].sum()-d[(a,hi)][m].sum())*1000; con[a][2]+=1
    print("contribution bp of leg-notional book (fund,basis,weeks):",sorted([(a,*(round(x,1) for x in v)) for a,v in con.items()],key=lambda x:-x[1]))
    print("latest book:",h[-1])
