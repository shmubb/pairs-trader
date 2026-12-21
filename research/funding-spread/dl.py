from hl import *
import os,sys
os.makedirs("hl/c1h",exist_ok=True); os.makedirs("hl/f",exist_ok=True)
mk=sorted(json.load(open("hl/mk.json")),key=lambda r:-r["vol"])
now=int(time.time()*1000)//3600000*3600000
def key(c): return c.replace(":","_")
def cand(c,iv="1h",d="c1h"):
    p=f"hl/{d}/{key(c)}.json"
    if os.path.exists(p): return
    s={"1h":3600000,"5m":300000}[iv]
    r=post({"type":"candleSnapshot","req":{"coin":c,"interval":iv,"startTime":now-4999*s,"endTime":now-1}},103)
    json.dump([[x["t"],float(x["o"]),float(x["h"]),float(x["l"]),float(x["c"]),float(x["v"]),x["n"]] for x in r],open(p,"w"))
def fund(c):
    p=f"hl/f/{key(c)}.json"
    if os.path.exists(p): return
    o=[]; t=now-4999*3600000
    while True:
        r=post({"type":"fundingHistory","coin":c,"startTime":t},45)
        o+=[[x["time"],float(x["fundingRate"]),float(x["premium"])] for x in r]
        if len(r)<500: break
        t=r[-1]["time"]+1
    json.dump(o,open(p,"w"))
h3=[r["coin"] for r in mk if r["dex"] in("xyz","io","para")]
A=[c for c in h3 if c.startswith("xyz:")][:75]+["io:NVDA","io:SNDK","io:ANTH","io:GOOGL","io:SOXL","io:MU","io:DRAM","io:MSFT","io:NBIS","io:SKHX","io:OAI","para:ANTH","para:UNITREE","xyz:KR200","xyz:SMH","xyz:EWY","xyz:MUU","xyz:SOXS","xyz:SNXX","xyz:EUR","xyz:GBP"]
A=list(dict.fromkeys(A))
P=["xyz:SKHX","xyz:SKHY","xyz:SMSN","xyz:DRAM","xyz:EWY","xyz:MU","xyz:SNDK","xyz:SOXL","xyz:SOXS","xyz:SNXX","xyz:MUU","xyz:KORU","xyz:KR200","xyz:ANT","io:ANTH","para:ANTH","xyz:NVDA","io:NVDA","io:SNDK","xyz:XYZ100","xyz:SP500"]
P2=["xyz:SOXL","xyz:SOXS","xyz:SKHX","xyz:SKHY","xyz:SMSN","xyz:EWY","xyz:DRAM","xyz:SMH","xyz:TQQQ","xyz:XYZ100","xyz:MUU","xyz:MU","xyz:SNXX","xyz:SNDK","xyz:KORU","xyz:KIOXIA","xyz:HYUNDAI","xyz:MINIMAX","xyz:ZHIPU","xyz:KR200","io:NVDA","xyz:NVDA"]
for c in P2:
    try: cand(c); fund(c); print("p",c,flush=True)
    except Exception as e: print("ERR",c,e,flush=True)
for i,c in enumerate(P+[a for a in A if a not in P]):
    try: cand(c); print("c",c,flush=True)
    except Exception as e: print("ERR",c,e,flush=True)
for c in P+[a for a in A if a not in P]:
    try: fund(c); print("f",c,flush=True)
    except Exception as e: print("ERR",c,e,flush=True)
print("DONE",flush=True)
