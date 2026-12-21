import json,urllib.request,time,ssl
def post(b):
    r=urllib.request.Request("https://api.hyperliquid.xyz/info",json.dumps(b).encode(),{"Content-Type":"application/json"})
    for i in range(6):
        try: return json.load(urllib.request.urlopen(r,timeout=30))
        except Exception as e: err=e; time.sleep(1.5*2**i)
    raise err
dexs=post({"type":"perpDexs"}); json.dump(dexs,open("hl/dexs.json","w"))
print(json.dumps(dexs[1])[:900])
rows=[]
for d in dexs:
    n="" if d is None else d["name"]
    meta,ctx=post({"type":"metaAndAssetCtxs","dex":n})
    for u,c in zip(meta["universe"],ctx):
        if u.get("isDelisted"): continue
        rows.append(dict(dex=n,coin=u["name"],lev=u["maxLeverage"],vol=float(c["dayNtlVlm"]),oi=float(c["openInterest"])*float(c["markPx"]),mark=float(c["markPx"]),orc=float(c["oraclePx"]),f=float(c["funding"]),imp=c.get("impactPxs"),growth=u.get("growthMode"),extra={k:v for k,v in u.items() if k not in("name","maxLeverage","szDecimals")}))
    print(n or "main",len(rows),"coll",meta.get("collateralToken"))
json.dump(rows,open("hl/mk.json","w"))
rows.sort(key=lambda r:-r["vol"])
for r in rows[:75]:
    imp=r["imp"]; sp=(float(imp[1])-float(imp[0]))/r["mark"]*1e4 if imp else -1
    print(f'{r["coin"]:18} vol {r["vol"]/1e6:9.1f}M oi {r["oi"]/1e6:8.1f}M  mark-orc {(r["mark"]/r["orc"]-1)*1e4:7.1f}bp fundAPR {r["f"]*8760*100:7.1f}% impactspr {sp:6.2f}bp growth {r["growth"]}')
print(len(rows))
