from lib import *
M={"xyz:XYZ100":"US100","xyz:NVDA":"NVDA","xyz:GOOGL":"GOOGL","xyz:MU":"MU","xyz:AAPL":"AAPL","xyz:SPCX":"SPCX","xyz:META":"META","xyz:TSLA":"TSLA","xyz:AMZN":"AMZN","xyz:AMD":"AMD","xyz:IREN":"IREN","xyz:CRCL":"CRCL","xyz:NBIS":"NBIS","xyz:MSFT":"MSFT","xyz:DRAM":"DRAM","xyz:INTC":"INTC","xyz:HOOD":"HOOD","xyz:COIN":"COIN","xyz:MSTR":"MSTR","xyz:PLTR":"PLTR","xyz:SKHX":"SKHYNIXUSD","xyz:SMSN":"SAMSUNGUSD","xyz:SOXL":"SOXL","xyz:SNDK":"SNDK","xyz:SKHY":"SKHY","xyz:SP500":"US500"}
M={a:b for a,b in M.items() if has(a) and os.path.exists(f"hl/lt/{b}.json")}
A=pd.DataFrame({a:np.log(c1h(a).c) for a in M}); B=pd.DataFrame({a:np.log(lt(b)[0].c) for a,b in M.items()})
ix=A.index.intersection(B.index); A=A.loc[ix]; B=B.loc[ix]; print(A.shape,ix[0],ix[-1],list(M))
S=[c for c in A if c not in("xyz:XYZ100","xyz:SP500","xyz:SOXL")]
def z(X,L):
    r=X.diff(L); vol=X.diff().rolling(168,min_periods=80).std()*np.sqrt(L); return r,vol
def test(L,H,px,mode,hours=None):
    r,vol=z(A[S],L); u=(r/vol).clip(-4,4); u=u.sub(u.mean(axis=1),axis=0)
    w=-u; w=w.div(w.abs().sum(axis=1),axis=0)
    if hours is not None: w=w[w.index.hour.isin(hours)]
    f=px[S].shift(-H)-px[S]; f=f.reindex(w.index)
    p=(w*f).sum(axis=1,min_count=5).dropna()*1e4     # bp per $ gross, held H
    return p
print("gross bp per $1 gross position per trade (needs ~3.5bp: 2 crossings of 0.9 fee + ~0.8 half spread)")
for L in (1,2,4,8,24):
    out=[]
    for H in (1,2,4,8,24):
        a=test(L,H,A,0); b=test(L,H,B,0); h=len(b)//2
        out.append(f"H{H}: HL {a.mean():5.2f} LT {b.mean():5.2f} (1st {b.iloc[:h].mean():5.2f} 2nd {b.iloc[h:].mean():5.2f} t={b.mean()/b.std()*np.sqrt(len(b)/H):4.1f})")
    print("L",L," | ".join(out))
print("by hour block (UTC), L4 H4 on Lighter px:")
for n,hh in (("US 14-20",range(14,20)),("post 20-24",range(20,24)),("asia 0-7",range(0,8)),("eu 8-13",range(8,14))): b=test(4,4,B,0,list(hh)); print(n,round(b.mean(),2),"t",round(b.mean()/b.std()*np.sqrt(len(b)/4),1))
