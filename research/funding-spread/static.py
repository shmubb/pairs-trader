from xf import *
D={c:load(c) for c in C}; D={c:d for c,d in D.items() if d is not None}
W=pd.DataFrame({c:(d.fh-d.fb) for c,d in D.items()}); L=pd.DataFrame({c:np.log(d.ph/d.pb) for c,d in D.items()})
print("coins",W.shape[1],"mean HL-BN APR%:",round(W.mean().mean()*876000,1),"median coin",round(W.mean().median()*876000,1),"share of coins >0:",(W.mean()>0).mean().round(2))
def port(look,k,reb,cost,minapr=0.0,both=True,hyst=.0):
    s=W.rolling(look,min_periods=look//2).mean()*8760; pos=pd.Series(0.,index=W.columns); P=[];tn=0;F=0;U=[]
    R=(-(W)+0) ; dl=L.diff().fillna(0)
    for i in range(look,len(W)):
        # pnl over bar i with pos decided at bar i-1 or earlier
        f=-(pos*W.iloc[i].fillna(0)).sum(); p=(pos*dl.iloc[i].fillna(0)).sum(); c=0
        if (i-look)%reb==0:
            z=s.iloc[i-1]; z=z.where(L.iloc[i].notna()); sc=z.abs() if both else z
            sc=sc+hyst*(pos!=0)
            top=sc[sc>minapr].nlargest(k).index; new=pd.Series(0.,index=W.columns); new[top]=-np.sign(z[top])/k
            c=(new-pos).abs().sum()*cost/1e4; tn+=(new-pos).abs().sum(); pos=new
        P.append((f,p,-c)); U.append(pos.abs().sum())
    P=pd.DataFrame(P,index=W.index[look:],columns=["fund","basis","cost"]); d=P.sum(axis=1).resample("1D").sum(); y=len(P)/8760; eq=d.cumsum(); h=len(d)//2
    return f"APR per $1 leg: fund {P.fund.sum()/y*100:5.1f} basis {P.basis.sum()/y*100:5.1f} cost {P.cost.sum()/y*100:5.1f} = net {P.sum().sum()/y*100:5.1f}%  halves {d[:h].sum()/y*200:5.1f}/{d[h:].sum()/y*200:5.1f} Sharpe {d.mean()/d.std()*365**.5:5.1f} maxDD {(eq.cummax()-eq).max()*100:.2f}% used {np.mean(U):.2f}"
if __name__=="__main__":
    for look in (168,336,720):
        for k in (5,10,20):
            for both in (True,False): print(look,k,"both" if both else "shortHL",port(look,k,168,11,.03,both,.05))
