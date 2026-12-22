import strat,tri2
from strat import *
from concurrent.futures import ProcessPoolExecutor
seen={l.strip() for l in open("seen.txt")}
bk={r["a"]:r for r in json.load(open("books.json"))}
base=tri2.cost
def real(c,v,mk=False):   # fee + max(modelled slippage, slippage measured in the live book for $2k); unlisted -> 6bp
    r=bk.get(c,{})
    if v=="HL": fee=.9 if c[:4]=="xyz:" and c!="xyz:GOLD" else 9 if c=="xyz:GOLD" else 4.5; s=r.get("hyperliquid"); return fee+max(1.,s if s is not None else 6.)
    if v=="LT": s=r.get("lighter"); return max(1.5,s if s is not None else 15.)
    return 5+2.
F,P=panel()
vol={}
for c in dict.fromkeys(F.columns.get_level_values(0)):
    d=c1h(c); vol[(c,"HL")]=(d.v*d.c).mean()*24
    l=TM.get(c) or ("1000"+c[1:] if c[0]=="k" else c)
    if (c,"LT") in F: vol[(c,"LT")]=lt(l)[0].V.mean()*24
    if (c,"BN") in F: vol[(c,"BN")]=1e9
new={c for c,_ in vol if ":" not in c and c not in seen}
def filt(mn): k=[x for x in F.columns if vol[x]>=mn]; return F[k],P[k]
J=[("OOS frozen",0,0,new,VEN,{}),("OOS real costs",1,0,new,VEN,{}),("OOS real costs, vol>$0.5M/d",1,5e5,new,VEN,{}),("OOS real, vol>.5M, HL+LT",1,5e5,new,("HL","LT"),{}),("OOS real, vol>.5M, HL+BN",1,5e5,new,("HL","BN"),{}),
("ALL real, vol>.5M, 3 venues",1,5e5,None,VEN,{}),("ALL real, vol>.5M, HL+LT",1,5e5,None,("HL","LT"),{}),("ALL real, vol>.5M, HL+BN",1,5e5,None,("HL","BN"),{}),("ALL real, vol>.5M, HL+LT 20 slots",1,5e5,None,("HL","LT"),dict(k=20)),("ALL real, vol>.5M, 3v lag 12h",1,5e5,None,VEN,dict(lag=12)),("ALL real x2, vol>.5M, 3v",1,5e5,None,VEN,dict(cmul=2.))]
def go(j):
    n,rc,mn,s,ve,kw=j; strat.cost=real if rc else base; f,p=filt(mn); o,T,con,cur,u=sim(f,p,sel=(lambda c:c in s) if s else None,venues=ve,ret=True,**kw); return n,o,len(T),u,con
if __name__=="__main__":
    with ProcessPoolExecutor(4) as ex:
        for n,o,t,u,con in ex.map(go,J): show(o,n); print(f"      trades {t} slots used {u:.2f} assets +{sum(sum(v)>0 for v in con.values())}/{len(con)}")
