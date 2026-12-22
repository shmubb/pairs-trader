from hl import *
import numpy as np,pandas as pd
now=int(time.time()*1000); G={}
for c in "BTC ETH SOL XRP DOGE AVAX LINK ARB OP LTC BNB kPEPE AAVE SUI".split():
    r=post({"type":"candleSnapshot","req":{"coin":c,"interval":"4h","startTime":now-4990*14400000,"endTime":now}},103)
    h=pd.Series({x["t"]+14400000:float(x["c"]) for x in r}); b=pd.Series({x[0]+3600000:x[1] for x in json.load(open(f"bn/l/{c}.json"))["k"]})
    d=(np.log(h)-np.log(b.reindex(h.index))).dropna()*1e4; d.index=pd.to_datetime(d.index,unit="ms"); G[c]=d
G=pd.DataFrame(G); print("from",G.index[0],"HL minus Binance, bp. sd by year:",G.groupby(G.index.year).std().mean(axis=1).round(1).to_dict())
print("worst |gap| per coin",{c:round(G[c].abs().max()) for c in G},"when",G.abs().max(axis=1).nlargest(5).round(0).to_dict())
print(G["2025-10-10 12:00":"2025-10-11 12:00"].round(0).to_string())
