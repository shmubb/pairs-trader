# FROZEN-CANDIDATE strategy: robust signal, daily check, hysteresis via cost-aware hurdle
from tri2 import *
import sys
def daily_signal(F,days,mode):
    f=F*8760; d=f.rolling(24,min_periods=20).mean()          # trailing daily mean at every hour
    a=np.stack([d.shift(24*i).values for i in range(days)])
    with np.errstate(all="ignore"): m=np.nanmedian(a,axis=0) if mode=="median" else np.nanmean(a,axis=0)
    n=np.isfinite(a).sum(axis=0); m[n<days*.8]=np.nan; return m
def sim(F,P,days=14,mode="median",k=10,enter=.06,exit_=.02,sel=None,venues=VEN,lag=1,cmul=1.,step=24,hold_cost_days=14,ret=False,maxw=None):
    """slots: up to k assets, 1/k $ per leg. Every `step` h: close positions whose signal gap < exit_ ; fill free slots with best gap net of round-trip cost amortised over hold_cost_days."""
    S=daily_signal(F,days,mode); cols=list(F.columns); col={x:i for i,x in enumerate(cols)}
    co=[c for c in dict.fromkeys(c for c,_ in cols) if sel is None or sel(c)]
    fv=F.fillna(0.).values; dv=P.diff().values; dv=np.where(np.isfinite(dv),dv,0.); dv=np.where(np.abs(dv)>.5,0.,dv)  # >50% one-hour print = split
    ok=P.notna().values; out=np.zeros((len(F),3)); pos=np.zeros(len(cols)); cur={}; T=[]; con={}; opn=np.zeros(len(F))
    for i in range(days*24+lag,len(F)):
        out[i,0]=-(pos*fv[i]).sum(); out[i,1]=(pos*dv[i]).sum(); opn[i]=len(cur)
        for c,(a,b,t0) in cur.items(): x=con.setdefault(c,[0.,0.,0.]); x[0]+=(fv[i,col[(c,b)]]-fv[i,col[(c,a)]])/k; x[1]+=(dv[i,col[(c,a)]]-dv[i,col[(c,b)]])/k
        if i%step==0:
            j=i-lag
            for c in list(cur):
                a,b,t0=cur[c]; g=S[j,col[(c,b)]]-S[j,col[(c,a)]]
                if not np.isfinite(g) or g<exit_:
                    q=(cost(c,a)+cost(c,b))*cmul/1e4/k; out[i,2]-=q; con[c][2]-=q; pos[col[(c,a)]]=0; pos[col[(c,b)]]=0; T.append((c,a,b,(i-t0)/24)); del cur[c]
            if len(cur)<k:
                L=[]
                for c in co:
                    if c in cur: continue
                    v=[(S[j,col[(c,q)]],q) for q in venues if (c,q) in col and np.isfinite(S[j,col[(c,q)]]) and ok[i,col[(c,q)]] and ok[j,col[(c,q)]]]
                    if len(v)<2: continue
                    lo,hi=min(v),max(v); g=hi[0]-lo[0]-2*(cost(c,lo[1])+cost(c,hi[1]))*cmul/1e4*365/hold_cost_days*0.5
                    if g>enter: L.append((g,c,lo[1],hi[1]))
                L.sort(reverse=True)
                for g,c,a,b in L[:k-len(cur)]:
                    q=(cost(c,a)+cost(c,b))*cmul/1e4/k; out[i,2]-=q; con.setdefault(c,[0.,0.,0.])[2]-=q; pos[col[(c,a)]]=1/k; pos[col[(c,b)]]=-1/k; cur[c]=(a,b,i)
    o=pd.DataFrame(out,index=F.index,columns=["fund","basis","cost"]).iloc[days*24+lag:]
    if ret: return o,T,con,cur,opn[days*24+lag:].mean()/k
    return o
if __name__=="__main__":
    F,P=panel(); print("assets",len(set(F.columns.get_level_values(0))))
    for mode in ("mean","median"):
        for dy in (7,14,21): show(sim(F,P,dy,mode),f"{mode} {dy}d k10")
    for en,ex in ((.03,0.),(.06,0.),(.1,.03)): show(sim(F,P,14,"median",enter=en,exit_=ex),f"median14 enter{en} exit{ex}")
    for k in (5,15): show(sim(F,P,14,"median",k=k),f"median14 k{k}")
    o,T,con,cur,u=sim(F,P,ret=True); print("trades",len(T),"median hold d",np.median([t[3] for t in T]) if T else None,"slots used",round(u,2)); print(sorted([(c,round(sum(v)*1e4,1)) for c,v in con.items()],key=lambda x:-x[1]))
