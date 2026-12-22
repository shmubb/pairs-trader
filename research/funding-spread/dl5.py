from hl import *
import os
def longf(c):
    p=f"hl/fl/{c}.json"
    if os.path.exists(p): return
    o=[]; t=1688169600000
    while True:
        r=post({"type":"fundingHistory","coin":c,"startTime":t},45); o+=[[x["time"],float(x["fundingRate"]),float(x["premium"])] for x in r]
        if len(r)<500: break
        t=r[-1]["time"]+1
    json.dump(o,open(p,"w")); print("L",c,len(o),flush=True)
for c in "BTC ETH SOL XRP DOGE AVAX LINK ARB OP LTC BNB kPEPE AAVE SUI NEAR WLD CRV LDO APT INJ".split():
    try: longf(c)
    except Exception as e: print("ERR",c,e,flush=True)
print("DONE")
