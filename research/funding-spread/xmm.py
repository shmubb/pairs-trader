from xmm_core import *
from arb import M,rd
def tr(p):
    t=pd.read_csv(p,names="rx ex c side p s".split(),on_bad_lines="skip",dtype=str)
    for c in ("rx","ex","p","s"): t[c]=pd.to_numeric(t[c],errors="coerce")
    return {k:v.sort_values("ex",kind="stable") for k,v in t.dropna().groupby("c")}
def tick_emp(q):  # smallest observed price increment
    u=np.unique(np.concatenate([q.b.values[-20000:],q.a.values[-20000:]])); d=np.diff(u); d=d[d>1e-9]; return float(np.min(d)) if len(d) else 0.01
def one(Q,X,R,DX,DQ,OL,OLH,fM,fT,delta,skew=2.,maxinv=5000.,clip=1000.,hl=600e3,rq=1.0,step=100.):
    if len(Q)<100 or len(X)<100 or len(R)<3: return None
    s=np.where(R.side.values=="B",1,-1); f=lambda d,c:d[c].values.astype("float64")
    return sim(f(X,"ex"),f(X,"b"),f(X,"a"),f(Q,"ex"),f(Q,"b"),f(Q,"a"),f(R,"ex"),s,f(R,"p"),f(R,"s"),DX,DQ,OL,OLH,delta,skew,maxinv,clip,hl,fM,fT,tick_emp(Q),rq,step)
def modes(H,L,HT,LT):
    out={"A io/para->xyz":[],"B io/para->Lighter":[],"C Lighter->xyz":[],"D xyz->Lighter":[]}
    inv={a[4:]:a for a in M}
    for q in H:
        if q[:3]=="io:" or q[:5]=="para:":
            n=q.split(":")[1]; x="xyz:"+n
            if x in H and q in HT:
                out["A io/para->xyz"].append((q,H[q],H[x],HT[q],350.,350.,400.,400.,.3,.9))
                if x in M and M[x] in L: out["B io/para->Lighter"].append((q,H[q],L[M[x]],HT[q],94.,350.,400.,450.,.3,0.))
    for x,l in M.items():
        fM,fT=((3.,9.) if x=="xyz:GOLD" else (.3,.9))
        if x in H and l in L:
            if l in LT: out["C Lighter->xyz"].append(("lt:"+l,L[l],H[x],LT[l],350.,94.,150.,400.,0.,fT))
            if x in HT: out["D xyz->Lighter"].append((x,H[x],L[l],HT[x],94.,350.,400.,450.,fM,0.))
    return out
if __name__=="__main__":
    H=rd("hl/hl_bbo.csv"); L=rd("hl/lt_bbo.csv"); HT=tr("hl/hl_trd.csv"); LT=tr("hl/lt_trd.csv")
    ds=[float(x) for x in sys.argv[1].split(",")] if len(sys.argv)>1 else [1,2,3,5]
    for m,lst in modes(H,L,HT,LT).items():
        for d in ds:
            rows=[];hr=0
            for z in lst:
                r=one(*z[1:],d)
                if r is None or len(r[0])<2: continue
                T,P,f,a,v,i=r; hr=max(hr,(T[-1]-T[0])/3.6e6); rows.append((round(float(P[-1])-(a*.0005 if m[0]!="C" else 0),2),z[0],f,a,round(v)))
            if not rows: print(m,d,"none"); continue
            rows.sort(); V=sum(r[4] for r in rows); tot=sum(r[0] for r in rows)
            print(f"{m:20} d{d:3}: ${tot:8.2f} in {hr:.2f}h fills {sum(r[2] for r in rows):5} vol ${V/1e3:7.0f}k {tot/max(V,1)*1e4:6.2f}bp/vol acts {sum(r[3] for r in rows)} worst {rows[:2]} best {rows[-3:]}")
