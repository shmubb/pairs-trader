from strat import *
F,P=panel(end="2026-12-23"); S=daily_signal(F,14,"median"); c=list(F.columns)
js=json.load(open("/home/user/pairs-trader/state/spread/funding.json"))
T=F.index[-3]; i=len(F)-3; print("compare at",T)
import statistics as st
d=[]
for (a,v) in c:
    n={"HL":"hyperliquid","LT":"lighter"}.get(v)
    r=js.get(f"{n}|{a}") if n else None
    if not r: continue
    now=T.value//10**6; b={}
    for x in r:
        x["t"]=x["t"]//3600000*3600000; k=(now-x["t"])//86400000
        if 0<=k<14 and x["t"]<=now: b.setdefault(k,[]).append(x["rate"])
    m=[sum(y)/len(y)*8760 for y in b.values() if len(y)>=19]
    if len(m)>=12 and np.isfinite(S[i,c.index((a,v))]): d.append((abs(st.median(m)-S[i,c.index((a,v))])*100,a,v))
d.sort(reverse=True); print("compared",len(d),"max diff (% pts/yr)",[(round(x,3),a,v) for x,a,v in d[:4]])
