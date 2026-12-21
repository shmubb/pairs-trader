from tri import *
VEN=("HL","BN","LT")
def panel(end="2026-12-01"):
    F={};P={}
    cs=[c for c,_ in json.load(open("bn/coins.json"))]+list(TM); H=pd.Timedelta("1h")
    for c in dict.fromkeys(cs):
        g=fund(c)
        if g is None or not has(c): continue
        x=c1h(c).c; P[(c,"HL")]=pd.Series(np.log(x.values),index=x.index+H); F[(c,"HL")]=g
        k,b=bnf(c)
        if k is not None and len(b)>50: P[(c,"BN")]=pd.Series(np.log(k.c.values),index=k.index+H); F[(c,"BN")]=b.reindex(P[(c,"BN")].index).fillna(0)
        l=TM.get(c) or ("1000"+c[1:] if c[0]=="k" else c)
        if os.path.exists(f"hl/lt/{l}.json"):
            kk,ff=lt(l)
            if len(kk)>600 and kk.V.mean()*24>1e5: P[(c,"LT")]=pd.Series(np.log(kk.c.values),index=kk.index+H); F[(c,"LT")]=ff
    F=pd.DataFrame(F);P=pd.DataFrame(P); ix=P.index[(P.index<end)&(P.index>="2026-05-28")]; return F.reindex(ix),P.reindex(ix)
def cost(c,v,mk=False):
    if v=="HL": return (.9+1.0 if c[:4]=="xyz:" and c!="xyz:GOLD" else 9+.5 if c=="xyz:GOLD" else 4.5+1.)
    return 5+1. if v=="BN" else 1.5
def run(F,P,look=336,k=10,reb=168,minapr=.05,hyst=.05,venues=VEN,sel=None,lag=1,cmul=1.,ret=False,phase=0):
    co=[c for c in dict.fromkeys(F.columns.get_level_values(0)) if (sel is None or sel(c))]
    f=F.fillna(0.); S=F.rolling(look,min_periods=int(look*.8)).mean()*8760; dP=P.diff()
    # ignore single-venue glitches: cap bad prints where venues disagree >5% are left in (real risk)
    col={x:i for i,x in enumerate(F.columns)}; fv=f.values;dv=np.nan_to_num(dP.values);sv=S.values;ok=P.notna().values
    pos=np.zeros(len(col)); out=np.zeros((len(F),3)); cur={}; ntr=0; hist=[]
    for i in range(look+lag,len(F)):
        out[i,0]=-(pos*fv[i]).sum(); out[i,1]=(pos*dv[i]).sum()
        if (i-look-lag+phase)%reb==0:
            j=i-lag; cand=[]
            for c in co:
                v=[(sv[j,col[(c,q)]],q) for q in venues if (c,q) in col and np.isfinite(sv[j,col[(c,q)]]) and ok[i,col[(c,q)]] and ok[j,col[(c,q)]]]
                if len(v)<2: continue
                lo,hi=min(v),max(v); best=hi[0]-lo[0]; leg=(lo[1],hi[1])
                if c in cur:   # keep the old legs unless new ones are better by hyst
                    d=dict((q,s) for s,q in v); a,b=cur[c]
                    if a in d and b in d and d[b]-d[a]+hyst>=best: best=d[b]-d[a]+hyst; leg=(a,b)
                if best>minapr: cand.append((best,c,leg))
            cand.sort(reverse=True); new=np.zeros(len(col)); cur={}
            for b,c,(lo,hi) in cand[:k]: new[col[(c,lo)]]=1/k; new[col[(c,hi)]]=-1/k; cur[c]=(lo,hi)
            for x,q in col.items():
                d=abs(new[q]-pos[q]); 
                if d>1e-12: out[i,2]-=d*cost(*x)*cmul/1e4; ntr+=d*k
            pos=new; hist.append((F.index[i],dict(cur)))
    o=pd.DataFrame(out,index=F.index,columns=["fund","basis","cost"]).iloc[look+lag:]
    return (o,hist) if ret else o
def show(o,l):
    d=o.sum(axis=1).resample("1D").sum(); y=len(o)/8760; e=o.sum(axis=1).cumsum(); h=len(d)//2; q=[round(x.sum()/len(x)*36500,1) for x in np.array_split(d,4)]
    print(f"{l:38} fund {o.fund.sum()/y*100:5.1f} basis {o.basis.sum()/y*100:5.1f} cost {o.cost.sum()/y*100:5.1f} = net {o.sum().sum()/y*100:5.1f}%/yr per $1 leg | quarters {q} Sharpe {d.mean()/d.std()*365**.5:5.1f} DD {(e.cummax()-e).max()*100:.2f}% worst day {d.min()*100:.2f}%",flush=True)
if __name__=="__main__":
    F,P=panel(); print("assets",len(set(F.columns.get_level_values(0))),"venue-markets",F.shape[1],F.index[0],F.index[-1])
    for lk in (168,336,720):
        for k in (5,10): show(run(F,P,lk,k),f"3 venues look{lk//24}d top{k}")
    show(run(F,P,336,8,venues=("HL","LT")),"HL+LT only"); show(run(F,P,336,8,venues=("HL","BN")),"HL+BN only"); show(run(F,P,336,8,venues=("LT","BN")),"LT+BN only")
    show(run(F,P,336,5,sel=lambda c:c[:4]=="xyz:"),"stocks/commodities top5"); show(run(F,P,336,5,sel=lambda c:c[:4]!="xyz:"),"crypto top5")
