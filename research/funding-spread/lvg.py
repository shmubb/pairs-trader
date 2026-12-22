from stress import *
strat.cost=real; f,p=filt(5e5)
us={c for c,_ in vol if c[:4]=="xyz:" and c.replace(":","_") not in seen and c+"" and (c,"LT") in f and (c,"HL") in f}
print("unseen stocks/commodities",len(us),sorted(x[4:] for x in us))
for n,ve in (("unseen stocks HL+LT",("HL","LT")),("unseen stocks 3 venues",VEN)):
    for k in (5,10):
        o,T,con,cur,u=sim(f,p,sel=lambda c:c in us,venues=ve,k=k,ret=True); show(o,f"{n} k{k}"); print("    trades",len(T),"used",round(u,2),sorted([(c[4:],round(sum(v)*1e4,1)) for c,v in con.items()],key=lambda x:-x[1]))
allu=us|new
o=sim(f,p,sel=lambda c:c in allu,venues=("HL","LT")); show(o,"ALL unseen (stocks+crypto) HL+LT")
o=sim(f,p,sel=lambda c:c in allu); show(o,"ALL unseen 3 venues")
# --- margin accounts: HL+LT, equal capital per venue, leg book = lev * capital_per_venue (rescaled at daily decision)
def acct(ve,lev,alert=.5,hours=1):
    k=10; o,T,con,cur,u=sim(f,p,venues=ve,ret=True)
    # rebuild positions
    S=None
    import types
    fv=f.fillna(0.); dv=p.diff().fillna(0.).where(p.diff().abs()<.5,0.).fillna(0.)
    # replay trade log -> per-hour positions
    cols={x:i for i,x in enumerate(f.columns)}; pos=np.zeros((len(f),len(cols)))
    return o
def replay(ve,lev,alert=.5):
    k=10; days=14
    S=daily_signal(f,days,"median"); cols=list(f.columns); col={x:i for i,x in enumerate(cols)}
    fv=f.fillna(0.).values; dv=p.diff().values; dv=np.where(np.isfinite(dv),dv,0.); dv=np.where(np.abs(dv)>.5,0.,dv); ok=p.notna().values
    co=list(dict.fromkeys(c for c,_ in cols)); eq={v:.5 for v in ve}; cur={}; tr=0; mn=1.; E=[]
    for i in range(days*24+1,len(f)):
        if i%24==0:
            j=i-1; tot=sum(eq.values()); sz=tot/2*lev/k
            for c in list(cur):
                a,b,q=cur[c]; g=S[j,col[(c,b)]]-S[j,col[(c,a)]]
                if not np.isfinite(g) or g<.02:
                    eq[a]-=q*real(c,a)/1e4; eq[b]-=q*real(c,b)/1e4; del cur[c]
            L=[]
            for c in co:
                if c in cur: continue
                v=[(S[j,col[(c,q)]],q) for q in ve if (c,q) in col and np.isfinite(S[j,col[(c,q)]]) and ok[i,col[(c,q)]] and ok[j,col[(c,q)]]]
                if len(v)<2: continue
                lo,hi=min(v),max(v); g=hi[0]-lo[0]-(real(c,lo[1])+real(c,hi[1]))/1e4*365/14
                if g>.06: L.append((g,c,lo[1],hi[1]))
            L.sort(reverse=True)
            for g,c,a,b in L[:k-len(cur)]: eq[a]-=sz*real(c,a)/1e4; eq[b]-=sz*real(c,b)/1e4; cur[c]=(a,b,sz)
        for c,(a,b,q) in cur.items():
            eq[a]+=q*(np.expm1(dv[i,col[(c,a)]])-fv[i,col[(c,a)]]); eq[b]+=-q*(np.expm1(dv[i,col[(c,b)]])-fv[i,col[(c,b)]])
        tot=sum(eq.values()); mn=min(mn,min(eq.values())/(tot/len(ve))); E.append(tot)
        if min(eq.values())<alert*tot/len(ve): tr+=1; eq={v:tot/len(ve) for v in ve}
    E=pd.Series(E); y=len(E)/8760; return (E.iloc[-1]-1)/y*100,(1-E/E.cummax()).max()*100,tr,mn
for lev in (2,3,5): r=replay(("HL","LT"),lev); print(f"HL+LT account at {lev}x per venue: {r[0]:.1f}%/yr on total cash, max DD {r[1]:.2f}%, collateral moves {r[2]}, lowest venue equity {r[3]*100:.0f}% of even split")
