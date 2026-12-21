import pandas as pd,numpy as np,sys
from numba import njit
N="rx ex c b bs a as_".split()
def rd(p):
    d=pd.read_csv(p,names=N,on_bad_lines="skip",dtype=str)
    for c in N:
        if c!="c": d[c]=pd.to_numeric(d[c],errors="coerce")
    d=d.dropna(); 
    return {k:v.sort_values("ex",kind="stable") for k,v in d.groupby("c")}
@njit
def sim(t1,r1,b1,a1,z1b,z1a,t2,r2,b2,a2,z2b,z2a,D1,D2,thr,exitthr,hl_ms,fee,step,maxhold,clip):
    # venue1 = HL (fee bp/side), venue2 = Lighter (0). decisions use quotes received (rx) by t; fills at exchange-time book t+D
    t=max(t1[0],t2[0])+300000; end=min(t1[-1],t2[-1])-5000
    i=j=0; e1=e2=0; basis=0.; init=False; pos=0; te=0.; pe=0.; out=[]; hold=[]; ts=[]
    while t<end:
        while i+1<len(r1) and r1[i+1]<=t: i+=1
        while j+1<len(r2) and r2[j+1]<=t: j+=1
        m1=(b1[i]+a1[i])/2; m2=(b2[j]+a2[j])/2; r=(m1/m2-1)*1e4
        if not init: basis=r; init=True
        s12=(b1[i]/m2-a2[j]/m2)*1e4; s21=(b2[j]/m2-a1[i]/m2)*1e4   # sell1/buy2 , sell2/buy1
        act=0
        if pos==0:
            if s12-basis>thr: act=-1
            elif s21+basis>thr: act=1
        else:
            if pos==-1 and s21+basis>exitthr or pos==1 and s12-basis>exitthr or t-te>maxhold: act=9
        basis+=(r-basis)*(1-0.5**(step/hl_ms))
        if act!=0:
            if t+D1<t1[e1]: e1=0
            while e1+1<len(t1) and t1[e1+1]<=t+D1: e1+=1
            while e2+1<len(t2) and t2[e2+1]<=t+D2: e2+=1
            if act==9:
                p1=a1[e1] if pos==-1 else b1[e1]; p2=b2[e2] if pos==-1 else a2[e2]
                x=(p1-p2)/m2*1e4*(1 if pos==1 else -1)
                out.append(pe+x-2*fee); hold.append(t-te); ts.append(te); pos=0
            else:
                p1=b1[e1] if act==-1 else a1[e1]; p2=a2[e2] if act==-1 else b2[e2]
                pe=(p2-p1)/m2*1e4*(1 if act==1 else -1); pos=act; te=t
            t+=max(D1,D2)
        t+=step
    return np.array(out),np.array(hold),np.array(ts),(end-max(t1[0],t2[0]))
M={"xyz:NVDA":"NVDA","xyz:ANT":"ANT","xyz:XYZ100":"US100","xyz:SP500":"US500","xyz:SOXL":"SOXL","xyz:SKHX":"SKHYNIXUSD","xyz:SKHY":"SKHY","xyz:SMSN":"SAMSUNGUSD","xyz:MU":"MU","xyz:SNDK":"SNDK","xyz:DRAM":"DRAM","xyz:CL":"WTI","xyz:BRENTOIL":"BRENTOIL","xyz:GOOGL":"GOOGL","xyz:SPCX":"SPCX","xyz:GOLD":"XAU","xyz:SILVER":"XAG","xyz:TSLA":"TSLA","xyz:CRCL":"CRCL","xyz:META":"META","xyz:AAPL":"AAPL","xyz:AMZN":"AMZN","xyz:AMD":"AMD","xyz:IREN":"IREN","xyz:NBIS":"NBIS","xyz:MSFT":"MSFT","xyz:PLTR":"PLTR","xyz:INTC":"INTC","xyz:HOOD":"HOOD","xyz:COIN":"COIN","xyz:MSTR":"MSTR","xyz:SOXS":"SOXS","xyz:NATGAS":"NATGAS"}
def go(H,L,a,D1,D2,thr,ex,hl=600e3,mh=3600e3):
    x=H.get(a); y=L.get(M[a]); 
    if x is None or y is None or len(x)<200 or len(y)<200: return None
    f=9. if a=="xyz:GOLD" else .9
    A=lambda d:[d[c].values.astype("float64") for c in ("ex","rx","b","a","bs","as_")]
    return sim(*A(x),*A(y),D1,D2,thr,ex,hl,f,100.,mh,0.)
if __name__=="__main__":
    H=rd("hl/hl_bbo.csv"); L=rd("hl/lt_bbo.csv")
    for D1,D2 in ((0,0),(400,450)):
        for thr,ex in ((0.5,-1.),(1.,-.5),(2.,-.5),(3.,0.),(4.,0.)):
            al=[];per={}
            for a in M:
                r=go(H,L,a,D1,D2,thr,ex)
                if r is None: continue
                al+=list(r[0]); T=r[3]/3.6e6
                if len(r[0]): per[a[4:]]=(len(r[0]),round(float(r[0].sum()),1))
            al=np.array(al); 
            if len(al): print(f"delay {D1}/{D2} thr {thr} exit {ex}: {T:.2f}h trades {len(al)} mean {al.mean():6.2f}bp total {al.sum():7.1f}bp win {np.mean(al>0)*100:.0f}% | top",sorted(per.items(),key=lambda x:-x[1][1])[:4],"bot",sorted(per.items(),key=lambda x:x[1][1])[:3])
