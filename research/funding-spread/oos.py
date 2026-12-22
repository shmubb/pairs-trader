from strat import *
seen={l.strip() for l in open("seen.txt")}
F,P=panel(); A=list(dict.fromkeys(F.columns.get_level_values(0)))
new=[a for a in A if a.replace(":","_") not in seen]; cr=[a for a in new if ":" not in a]
print("total",len(A),"unseen",len(new),"unseen crypto",len(cr)); s=set(cr)
print("=== FROZEN RULES, UNSEEN CRYPTO ===")
o,T,con,cur,u=sim(F,P,sel=lambda c:c in s,ret=True); show(o,"FROZEN out-of-sample")
print("trades",len(T),"median hold days",round(float(np.median([t[3] for t in T])),1),"slots used",round(u,2))
r=sorted([(c,round(v[0]*1e4,1),round(v[1]*1e4,1),round(v[2]*1e4,1),round(sum(v)*1e4,1)) for c,v in con.items()],key=lambda x:-x[4]); print("asset,fund,basis,cost,net bp of book; best",r[:8],"\nworst",r[-10:]); print("assets traded",len(r),"positive",sum(x[4]>0 for x in r))
from collections import Counter; print(Counter((a,b) for _,a,b,_ in T))
o.to_pickle("oos.pkl")
