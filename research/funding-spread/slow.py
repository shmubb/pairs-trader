from lib import *
import itertools,sys
# --- 1. slow pairs, economically linked. ratio hedge by rolling beta; z vs rolling median/std; trade next bar close (1h delay); cost 1.7bp/leg side
def bt(a,b,W,zi,zo,cost=1.7,zs=99,beta=1.0,delay=1,maxh=1e9):
    A=np.log(c1h(a).c);B=np.log(c1h(b).c); d=pd.concat([A,B],axis=1).dropna(); x=d.iloc[:,0]-beta*d.iloc[:,1]
    m=x.rolling(W).mean(); s=x.rolling(W).std(); z=((x-m)/s).values; v=x.values; pos=0;P=np.zeros(len(x));n=0;pend=0;h=0
    g=1+abs(beta); sig=np.zeros(len(x))
    for i in range(W,len(x)):
        P[i]+=pos*(v[i]-v[i-1])/g; t=sig[i-delay]
        if t!=pos: P[i]-=abs(t-pos)*cost/1e4; n+=abs(t-pos); pos=t
        c=sig[i-1]; zz=z[i]
        if c==0: c=-np.sign(zz) if abs(zz)>zi and abs(zz)<zs else 0
        elif -c*zz<zo or -c*zz>zs: c=0
        sig[i]=c
    P=pd.Series(P,index=x.index); return P,n/2
PR=[("xyz:SKHX","xyz:SKHY",1),("xyz:SKHX","xyz:SMSN",1),("xyz:KR200","xyz:EWY",1),("xyz:XYZ100","xyz:SP500",1.4),("xyz:DRAM","xyz:MU",.8),("xyz:DRAM","xyz:SKHX",.8),("xyz:DRAM","xyz:SNDK",.6),("xyz:CL","xyz:BRENTOIL",1),("xyz:SOXL","xyz:NVDA",1.8),("xyz:MU","xyz:SNDK",.8),("xyz:MUU","xyz:MU",2),("xyz:SNXX","xyz:SNDK",2),("xyz:KORU","xyz:EWY",3),("xyz:GOLD","xyz:SILVER",.55),("xyz:GOOGL","xyz:XYZ100",1),("xyz:NVDA","xyz:XYZ100",1.4),("xyz:EWY","xyz:SMSN",.7),("xyz:ANT","io:ANTH",1)]
PR=[p for p in PR if has(p[0]) and has(p[1])]
print("pairs",len(PR))
for W in (24,72,168):
    for zi,zo in ((1.5,0),(2,0),(2.5,.5)):
        r=[];nt=0;per=[]
        for a,b,be in PR:
            P,n=bt(a,b,W,zi,zo,beta=be); r.append(P); nt+=n; per.append((round(P.sum()*100,1),a[4:]+"/"+b[4:]))
        D=pd.concat(r,axis=1).resample("1D").sum(min_count=1).mean(axis=1).dropna(); h=len(D)//2; per.sort()
        print(f"W{W} z{zi}/{zo}: avg {D.sum()*100:6.2f}% of gross over {len(D)}d, halves {D[:h].sum()*100:5.2f}/{D[h:].sum()*100:5.2f} Sharpe {D.mean()/D.std()*365**.5:5.2f} trades {nt:.0f} | worst {per[:2]} best {per[-3:]}")
# --- 2. overnight vs intraday
import zoneinfo
et=zoneinfo.ZoneInfo("America/New_York")
S=[c for c in ("xyz:XYZ100","xyz:SP500","xyz:NVDA","xyz:GOOGL","xyz:MU","xyz:AAPL","xyz:META","xyz:TSLA","xyz:AMZN","xyz:AMD","xyz:SNDK","xyz:MSFT","xyz:PLTR","xyz:INTC","xyz:CRCL","xyz:NBIS","xyz:IREN","xyz:SOXL","xyz:DRAM","xyz:MSTR") if has(c)]
X=pd.DataFrame({c:np.log(c1h(c).c).diff() for c in S}); t=X.index.tz_localize("UTC").tz_convert(et); hr=t.hour; wd=t.dayofweek
m=X.mean(axis=1)*1e4; idx=X["xyz:XYZ100"]*1e4
seg=np.where(wd>=5,"weekend",np.where((hr>=10)&(hr<16),"cash 10-16",np.where(hr==9,"open 9-10",np.where((hr>=16)&(hr<20),"post 16-20",np.where((hr>=4)&(hr<9),"pre 4-9","night 20-4")))))
for nm,s in (("XYZ100",idx),("avg stock",m)):
    print(nm)
    for k in ("open 9-10","cash 10-16","post 16-20","night 20-4","pre 4-9","weekend"):
        y=s[seg==k]; dd=y.groupby(t[seg==k].date).sum(); h=len(dd)//2
        print(f"  {k:11} {dd.mean():7.1f}bp/day t={dd.mean()/dd.std()*len(dd)**.5:5.2f}  halves {dd[:h].mean():6.1f}/{dd[h:].mean():6.1f} n{len(dd)}")
