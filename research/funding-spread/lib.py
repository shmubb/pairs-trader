import json,os,numpy as np,pandas as pd
def c1h(c):
    a=json.load(open(f"hl/c1h/{c.replace(':','_')}.json")); d=pd.DataFrame(a,columns="t o h l c v n".split()).drop_duplicates("t").set_index("t"); d.index=pd.to_datetime(d.index,unit="ms"); return d
def has(c): return os.path.exists(f"hl/c1h/{c.replace(':','_')}.json")
def fund(c):
    p=f"hl/f/{c.replace(':','_')}.json"
    if not os.path.exists(p): return None
    a=json.load(open(p)); s=pd.Series([x[1] for x in a],index=pd.to_datetime([x[0]//3600000*3600000 for x in a],unit="ms")); return s[~s.index.duplicated()]
def lt(s):
    d=json.load(open(f"hl/lt/{s}.json")); k=pd.DataFrame(d["c"],columns="t o h l c V".split()).set_index("t"); k.index=pd.to_datetime(k.index,unit="ms")
    f=pd.Series([x[1] for x in d["f"]],index=pd.to_datetime([x[0] for x in d["f"]],unit="ms")); return k,f
