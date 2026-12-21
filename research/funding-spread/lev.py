from lib import *
import sys
def bt(legs,cost=1.7,reb=24,lab=""):
    # legs: {coin: weight} $ per $1 gross ; rebalance to target every reb hours at close; funding hourly
    P=pd.DataFrame({c:c1h(c).c for c in legs}).dropna(); F=pd.DataFrame({c:fund(c) for c in legs}).reindex(P.index).fillna(0)
    w=pd.Series(legs); w=w/w.abs().sum(); q=w/P.iloc[0]; pr=fu=co=0; E=[]
    for i in range(1,len(P)):
        pr+=float((q*(P.iloc[i]-P.iloc[i-1])).sum()); fu-=float((q*P.iloc[i]*F.iloc[i]).sum())
        if i%reb==0: n=w/P.iloc[i]; co+=float(((n-q).abs()*P.iloc[i]).sum())*cost/1e4; q=n
        E.append(pr+fu-co)
    E=pd.Series(E,index=P.index[1:]); d=E.resample("1D").last().diff().dropna(); y=len(P)/8760; dd=(E.cummax()-E).max()
    print(f"{lab:34} {len(P):5}h | APR on gross: price {pr/y*100:7.1f}% funding {fu/y*100:6.1f}% cost {co/y*100:5.1f}% net {E.iloc[-1]/y*100:6.1f}% | Sharpe {d.mean()/d.std()*365**.5:5.2f} maxDD {dd*100:5.2f}%  halves {E.iloc[len(E)//2]*100:.2f}/{(E.iloc[-1]-E.iloc[len(E)//2])*100:.2f}%")
    return d
if __name__=="__main__":
    for r in (24,168): bt({"xyz:SOXL":-1,"xyz:SOXS":-1},reb=r,lab=f"short SOXL+SOXS reb {r}h")
