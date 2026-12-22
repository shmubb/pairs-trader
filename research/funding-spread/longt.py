# HL vs Binance, 2023-07 -> 2026-11, frozen signal; price gap between venues from HL's own premium series
import json,os,numpy as np,pandas as pd
import strat,tri2
from strat import sim,show
F={};P={}
for f in sorted(os.listdir("hl/fl")):
    c=f[:-5]; a=json.load(open("hl/fl/"+f)); b=json.load(open(f"bn/l/{c}.json"))
    ix=pd.to_datetime([x[0]//3600000*3600000 for x in a],unit="ms"); g=pd.DataFrame({"r":[x[1] for x in a],"p":[x[2] for x in a]},index=ix); g=g[~g.index.duplicated()]
    k=pd.Series([x[1] for x in b["k"]],index=pd.to_datetime([x[0]+3600000 for x in b["k"]],unit="ms")); k=np.log(k[~k.index.duplicated()])
    fb=pd.Series([x[1] for x in b["f"]],index=pd.to_datetime([x[0]//3600000*3600000 for x in b["f"]],unit="ms")); fb=fb[~fb.index.duplicated()]
    P[(c,"BN")]=k; F[(c,"BN")]=fb.reindex(k.index).fillna(0); F[(c,"HL")]=g.r; P[(c,"HL")]=(k+g.p.reindex(k.index))
F=pd.DataFrame(F);P=pd.DataFrame(P);F=F.reindex(P.index); print("coins",len(P.columns)//2,P.index[0],P.index[-1])
d=pd.DataFrame({c:F[(c,"HL")]-F[(c,"BN")] for c in {x for x,_ in F.columns}}); print("mean HL-BN gap %/yr by year",(d.mean(axis=1).groupby(d.index.year).mean()*876000).round(1).to_dict())
for k in (5,10):
    o,T,con,cur,u=sim(F,P,venues=("HL","BN"),k=k,ret=True); show(o,f"HL+BN 2023-26 k{k}"); s=o.sum(axis=1); print("  by year % per $1 leg:",(s.groupby(s.index.year).sum()*100).round(1).to_dict(),"used",round(u,2),"trades",len(T)); e=s.cumsum(); w=s.resample("1D").sum(); print("  worst days",{str(i.date()):round(v*100,2) for i,v in w.nsmallest(4).items()},"Oct 8-14 2025:",(s["2025-10-08":"2025-10-14"].resample("1D").sum()*100).round(2).to_dict().values())
