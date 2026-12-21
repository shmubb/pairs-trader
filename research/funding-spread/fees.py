from hl import *
import collections
R=collections.defaultdict(list)
for c in ["xyz:NVDA","xyz:SKHX","xyz:GOLD","io:NVDA","BTC"]:
    us=[]
    for t in post({"type":"recentTrades","coin":c}): us+=t.get("users",[])
    for u in list(dict.fromkeys(us))[:14]:
        for f in post({"type":"userFills","user":u}):
            n=float(f["px"])*float(f["sz"])
            if f["coin"]==c and n>50: R[(c,"taker" if f["crossed"] else "maker")].append(round(1e4*(float(f["fee"])-float(f.get("builderFee") or 0))/n,2))
for k,v in sorted(R.items()): print(k,len(v),collections.Counter(v).most_common(7))
B="https://mainnet.zklighter.elliot.ai/api/v1/"
ob=get(B+"orderBookDetails"); print(list(ob.keys()))
d=ob.get("order_book_details",[]); print(len(d)); print(json.dumps(d[0])[:1500])
json.dump(ob,open("hl/lighter.json","w"))
d=[x for x in d if x.get("status")=="active"]
d.sort(key=lambda x:-float(x.get("daily_quote_token_volume",0)))
print([(x["symbol"],round(float(x["daily_quote_token_volume"])/1e6,1),x.get("taker_fee"),x.get("maker_fee")) for x in d[:70]])
