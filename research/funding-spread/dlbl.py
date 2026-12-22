import json
from concurrent.futures import ThreadPoolExecutor
src=open("dlb.py").read(); exec(src[:src.index("with ThreadPoolExecutor")])
def one(c):
    s=("1000PEPE" if c=="kPEPE" else c)+"USDT"; k=[];f=[]
    for y in range(2023,2027):
        for m in range(1,13):
            if (y,m)<(2023,7) or (y,m)>(2026,11): continue
            k+=[[int(r[0]),float(r[4])] for r in rows(g(f"{B}monthly/klines/{s}/1h/{s}-1h-{y}-{m:02d}.zip"))]
            f+=[[int(r[0]),float(r[2])] for r in rows(g(f"{B}monthly/fundingRate/{s}/{s}-fundingRate-{y}-{m:02d}.zip"))]
    json.dump(dict(k=k,f=f),open(f"bn/l/{c}.json","w")); return c,len(k),len(f)
with ThreadPoolExecutor(20) as ex:
    for r in ex.map(one,"BTC ETH SOL XRP DOGE AVAX LINK ARB OP LTC BNB kPEPE AAVE SUI NEAR WLD CRV LDO APT INJ".split()): print(r)
