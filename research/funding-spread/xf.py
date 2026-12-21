# cross-venue funding dispersion HL vs Binance. $1 per leg. hourly.
from lib import *
import warnings; warnings.filterwarnings("ignore")
C=[c for c,_ in json.load(open("bn/coins.json"))]
def load(c):
    p=f"bn/k/{c.replace(':','_')}.json"
    if not os.path.exists(p) or not has(c) or fund(c) is None: return None
    b=json.load(open(p))
    if len(b["k"])<1000: return None
    k=pd.DataFrame(b["k"],columns=["t","o","c","v"]).drop_duplicates("t").set_index("t"); k.index=pd.to_datetime(k.index,unit="ms")
    # settlement at hour H is paid by positions held through H. candle [H-1,H) closes at H -> book to bar starting H-1
    f=pd.DataFrame(b["f"],columns=["t","r","iv"]); f.index=pd.to_datetime(f.t//3600000*3600000,unit="ms"); f=f[~f.index.duplicated()]
    h=c1h(c); g=fund(c)
    d=pd.DataFrame({"ph":h.c,"pb":k.c,"vh":h.v*h.c,"vb":k.v}); 
    d["fh"]=g.reindex(d.index+pd.Timedelta("1h")).values; d["fb"]=f.r.reindex(d.index+pd.Timedelta("1h")).fillna(0).values
    iv=f.iv.reindex(d.index+pd.Timedelta("1h")).bfill(); d["ab"]=(f.r/f.iv).reindex(d.index+pd.Timedelta("1h")).ffill().values   # last settled binance rate per hour
    d["ah"]=d.fh
    d=d[(d.index<"2026-12-01")].dropna(subset=["ph","pb","fh"])
    return d if len(d)>500 else None
def coinpnl(d,look,en,ex,cost,delay=1,cap=None):
    # signal per hour rate diff (HL - BN), known at bar close
    s=(d.ah.rolling(look).mean()-d.ab.rolling(look).mean()).values*8760
    lp=np.log(d.ph/d.pb).values; fd=(d.fh-d.fb).values; n=len(d); P=np.zeros(n);pos=np.zeros(n);tr=0;cur=0.;Fp=0.
    tgt=np.zeros(n); c=0.
    for i in range(n):
        if np.isfinite(s[i]):
            if c==0 and abs(s[i])>en: c=-np.sign(s[i])
            elif c!=0 and -c*s[i]<ex: c=0.
        tgt[i]=c
    for i in range(delay+1,n):
        want=tgt[i-1-delay+0] if delay else tgt[i-1]      # decided at close of bar i-1-delay, executed at close of bar i-1
        if want!=cur: P[i]-=abs(want-cur)*cost/1e4; tr+=abs(want-cur); cur=want
        P[i]+=cur*(lp[i]-lp[i-1])-cur*fd[i]; Fp-=cur*fd[i]; pos[i]=cur
    return pd.Series(P,index=d.index),pd.Series(pos,index=d.index),tr/2,Fp
if __name__=="__main__":
    D={c:load(c) for c in C}; D={c:d for c,d in D.items() if d is not None}; print("coins",len(D))
    for c in list(D)[:12]:
        d=D[c]; x=d.ah-d.ab; print(f"{c:9} HL {d.fh.mean()*876000:7.1f}% BN {d.fb.sum()/len(d)*876000:7.1f}%  |24h diff| p50 {x.rolling(24).mean().abs().median()*876000:6.1f}% p95 {x.rolling(24).mean().abs().quantile(.95)*876000:7.1f}% persistence {x.rolling(24).mean().corr(x.rolling(24).mean().shift(-24)):.2f} basis sd {np.log(d.ph/d.pb).std()*1e4:.0f}bp")
    cost=10+5   # per unit change of position: HL taker 4.5+slip, BN taker 4+slip  => both legs one side ~ 15bp
    for look in (4,24,72):
        for en,ex in ((.25,.05),(.5,.1),(1.,.2),(2.,.3)):
            R=[];n=0;F=0;PS=[]
            for c,d in D.items():
                p,q,t,f=coinpnl(d,look,en,ex,cost); R.append(p.rename(c)); PS.append(q.abs()); n+=t; F+=f
            R=pd.concat(R,axis=1); Q=pd.concat(PS,axis=1); dly=R.resample("1D").sum().sum(axis=1); u=Q.sum(axis=1).mean(); h=len(dly)//2; tot=dly.sum()
            y=len(dly)/365; print(f"look{look:3} in{en*100:4.0f}% out{ex*100:3.0f}%: trades {n:5.0f} avg open {u:5.1f} | per trade {tot/max(n,1)*1e4:7.1f}bp (funding {F/max(n,1)*1e4:7.1f}) | APR on leg notional in use {tot/y/max(u,.01)*100:7.1f}% halves {dly[:h].sum()*100:6.0f}/{dly[h:].sum()*100:6.0f} Sharpe {dly.mean()/dly.std()*365**.5:5.2f}")
