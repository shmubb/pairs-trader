import pandas as pd,numpy as np,json,sys
from numba import njit
def load():
    N="rx ex c b bs a as_".split(); dt={k:"float64" for k in N if k!="c"}
    h=pd.read_csv("hl/hl_bbo.csv",names=N,on_bad_lines="skip",dtype=str); t=pd.read_csv("hl/hl_trd.csv",names="rx ex c side p s".split(),on_bad_lines="skip",dtype=str)
    for d,cs in((h,["rx","ex","b","bs","a","as_"]),(t,["rx","ex","p","s"])):
        for c in cs: d[c]=pd.to_numeric(d[c],errors="coerce")
    h=h.dropna(); t=t.dropna(); t=t.drop_duplicates(["ex","c","side","p","s","rx"]) if False else t
    return h.sort_values("ex",kind="stable"),t.sort_values("ex",kind="stable")
# all in exchange time. We learn of a book state DL ms after ex time; our order lands OL ms after decision.
@njit
def sim(xt,xb,xa,qt,qb,qa,tt,ts,tp,tz,DX,DQ,OL,OLH,delta,skew,maxinv,clip,hl_ms,feeM,feeT,tick,rq,step):
    # returns pnl arrays
    n0=max(xt[0],qt[0])+120000; n1=min(xt[-1],qt[-1],tt[-1] if len(tt) else 0)
    ix=iq=it=0; basis=0.0; init=False
    inv=0.0 # hedged inventory in $ (long Q, short X)
    cash=0.0; qpos=0.0; xpos=0.0
    bid=ask=0.0; pbid=pask=0.0; peff=0; acts=0; fills=0; vol=0.0; edge=0.0
    ph=np.zeros(4000); pht=np.zeros(4000); nh=0  # pending hedges
    T=[]; P=[]; 
    t=n0; hx=0
    bidsz=asksz=0.0
    while t<n1:
        # state known at t (arrived by t-DL)
        while ix+1<len(xt) and xt[ix+1]<=t-DX: ix+=1
        while iq+1<len(qt) and qt[iq+1]<=t-DQ: iq+=1
        mx=(xb[ix]+xa[ix])/2; mq=(qb[iq]+qa[iq])/2; r=np.log(mq/mx)
        if not init: basis=r; init=True
        else: basis+= (r-basis)*(1-0.5**(step/hl_ms))
        fair=mx*np.exp(basis - skew*1e-4*inv/maxinv)
        # orders decided one latency ago become live
        if peff>0 and t>=peff: bid,ask=pbid,pask; peff=0; bidsz=clip/mq; asksz=clip/mq
        nb=np.floor(fair*(1-delta*1e-4)/tick)*tick; na=np.ceil(fair*(1+delta*1e-4)/tick)*tick
        nb=min(nb,qb[iq]+tick if qb[iq]+tick<qa[iq] else qb[iq]); na=max(na,qa[iq]-tick if qa[iq]-tick>qb[iq] else qa[iq])
        if inv>=maxinv: nb=0.0
        if inv<=-maxinv: na=0.0
        if peff==0:
            ch=0
            if (nb==0)!=(bid==0) or (bid>0 and abs(nb/bid-1)*1e4>rq): ch+=1
            if (na==0)!=(ask==0) or (ask>0 and abs(na/ask-1)*1e4>rq): ch+=1
            if bidsz<=0 or asksz<=0: ch=2
            if ch: pbid,pask=nb,na; peff=t+OL; acts+=ch
        # trades in (t, t+step]
        while it<len(tt) and tt[it]<=t+step:
            if tt[it]>t:
                # book at trade time for priority test
                j=iq
                while j+1<len(qt) and qt[j+1]<tt[it]: j+=1
                f=0.0
                if ts[it]<0 and bid>0 and bidsz>0 and (tp[it]<bid-1e-12 or (abs(tp[it]-bid)<1e-12 and bid>qb[j]+1e-12)): 
                    z=min(tz[it],bidsz); f=z; px=bid; bidsz-=z
                elif ts[it]>0 and ask>0 and asksz>0 and (tp[it]>ask+1e-12 or (abs(tp[it]-ask)<1e-12 and ask<qa[j]-1e-12)):
                    z=min(tz[it],asksz); f=-z; px=ask; asksz-=z
                if f!=0:
                    cash-=f*px+abs(f)*px*feeM*1e-4; qpos+=f; inv=qpos*px; fills+=1; vol+=abs(f)*px
                    if nh<4000: ph[nh]=-f*px; pht[nh]=tt[it]+DQ+OLH; nh+=1
            it+=1
        # execute hedges
        k=0
        while hx+1<len(xt) and xt[hx+1]<=t+step: hx+=1
        for i in range(nh):
            if pht[i]<=t+step:
                px=xa[hx] if ph[i]>0 else xb[hx]; z=ph[i]/px
                cash-=z*px+abs(z)*px*feeT*1e-4; xpos+=z; vol+=abs(z)*px
            else: ph[k]=ph[i]; pht[k]=pht[i]; k+=1
        nh=k
        if (t-n0)%60000<step:
            # mark: liquidation value (cross both spreads)
            T.append(t); P.append(cash+qpos*(qb[iq] if qpos>0 else qa[iq])+xpos*(xb[ix] if xpos>0 else xa[ix]))
        t+=step
    return np.array(T),np.array(P),fills,acts,vol,inv
