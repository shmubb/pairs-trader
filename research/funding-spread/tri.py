# average funding by venue, same hours
from lib import *
import warnings,glob; warnings.filterwarnings("ignore")
from arb import M as TM
def bnf(c):
    p=f"bn/k/{c.replace(':','_')}.json"
    if not os.path.exists(p): return None,None
    b=json.load(open(p)); 
    if len(b["k"])<800: return None,None
    k=pd.DataFrame(b["k"],columns=["t","o","c","v"]).drop_duplicates("t").set_index("t"); k.index=pd.to_datetime(k.index,unit="ms")
    f=pd.Series([x[1] for x in b["f"]],index=pd.to_datetime([x[0]//3600000*3600000 for x in b["f"]],unit="ms")); return k,f[~f.index.duplicated()]
def table():
    rows=[]
    cs=[c for c,_ in json.load(open("bn/coins.json"))]+list(TM)
    for c in dict.fromkeys(cs):
        g=fund(c)
        if g is None or not has(c): continue
        l=TM.get(c) or ("1000"+c[1:] if c[0]=="k" else c)
        if not os.path.exists(f"hl/lt/{l}.json"): l=None
        k,b=bnf(c); s=g.index[0]; e=min(g.index[-1],pd.Timestamp("2026-11-30 23:00"))
        n=(e-s).total_seconds()/3600; hl=g[s:e].sum()/n*876000; bn=b[s:e].sum()/n*876000 if b is not None and len(b) else np.nan
        lf=np.nan;vb=np.nan;bs=np.nan;nl=0
        if l:
            kk,ff=lt(l); s2=max(s,ff.index[0]) if len(ff) else e; nl=(e-s2).total_seconds()/3600
            if nl>500: lf=ff[s2:e].mean()*876000; hl2=g[s2:e].mean()*876000; vb=(kk.V[s2:e].mean()*24/1e6); x=np.log(c1h(c).c/kk.c)[s2:e]; bs=x.std()*1e4
        rows.append((c,round(hl,1),round(bn,1),round(lf,1),round(vb,2),round(bs,1)))
    return pd.DataFrame(rows,columns="coin HL BN LT ltvolM/d basis_sd".split())
if __name__=="__main__":
    t=table(); print(t.to_string()); print("means where all three:",t.dropna(subset=["HL","BN","LT"])[["HL","BN","LT"]].mean().round(1).to_dict(),len(t.dropna()))
