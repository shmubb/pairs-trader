from hl import *
import os,sys
# wait for priority tradfi list first, then long crypto funding, then the rest
sys.argv=["x"]; src=open("dl.py").read(); i=src.index("for i,c in enumerate(P+["); exec(src[:i])
CR="BTC ETH SOL XRP DOGE AVAX LINK SUI ARB OP INJ TIA NEAR AAVE LTC BNB WLD ADA kPEPE WIF ENA HYPE APT SEI LDO CRV PENDLE JUP".split()
T=["xyz:ANT","io:ANTH","xyz:GOLD","xyz:SILVER","xyz:CL","xyz:SPCX","xyz:GOOGL","xyz:SP500","xyz:TSLA","xyz:CRCL","xyz:META","xyz:AAPL","xyz:AMD","xyz:BRENTOIL","xyz:NBIS","xyz:MSFT","xyz:PLTR","xyz:INTC","xyz:HOOD","xyz:COIN","xyz:MSTR","xyz:NATGAS","xyz:AMZN","xyz:IREN"]
def longf(c):
    p=f"hl/fl/{c}.json"
    if os.path.exists(p): return
    o=[]; t=1688169600000
    while True:
        r=post({"type":"fundingHistory","coin":c,"startTime":t},45); o+=[[x["time"],float(x["fundingRate"]),float(x["premium"])] for x in r]
        if len(r)<500: break
        t=r[-1]["time"]+1
    json.dump(o,open(p,"w"))
for k in range(max(len(CR),len(T))):
    if k<len(T):
        try: cand(T[k]); fund(T[k]); print("t",T[k],flush=True)
        except Exception as e: print("ERR",T[k],e,flush=True)
    if k<len(CR):
        try: longf(CR[k]); print("L",CR[k],flush=True)
        except Exception as e: print("ERR",CR[k],e,flush=True)
exec(src[i:])
