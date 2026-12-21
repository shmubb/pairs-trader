import urllib.request,io,zipfile,json,datetime as D,os
from concurrent.futures import ThreadPoolExecutor
B="https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um/"
C=json.load(open("bn/coins.json"))
T=[("xyz:"+a,b+"USDT") for a,b in [(x,x) for x in "NVDA TSLA GOOGL AAPL META AMZN MSFT MU AMD INTC PLTR COIN MSTR CRCL HOOD SNDK DRAM EWY SOXL ORCL".split()]+[("GOLD","XAU"),("SILVER","XAG"),("CL","CL"),("BRENTOIL","BZ"),("NATGAS","NATGAS"),("SKHX","SKHYNIX"),("SMSN","SAMSUNG")]]
end=D.date(2026,12,20); st=D.date(2026,5,1)
def g(u):
    for i in range(4):
        try: return zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(u,timeout=40).read()))
        except urllib.error.HTTPError as e:
            if e.code==404: return None
        except Exception: pass
def rows(z): return [l.split(",") for l in z.read(z.namelist()[0]).decode().split("\n") if l[:1].isdigit()] if z else []
def one(x):
    c,s=x; k=[];f=[]
    ms=[(2026,m) for m in range(5,12)]
    for y,m in ms:
        k+=[[int(r[0]),float(r[1]),float(r[4]),float(r[7])] for r in rows(g(f"{B}monthly/klines/{s}/1h/{s}-1h-{y}-{m:02d}.zip"))]
        f+=[[int(r[0]),float(r[2]),int(r[1])] for r in rows(g(f"{B}monthly/fundingRate/{s}/{s}-fundingRate-{y}-{m:02d}.zip"))]
    d=D.date(2026,12,1)
    while d<=end: k+=[[int(r[0]),float(r[1]),float(r[4]),float(r[7])] for r in rows(g(f"{B}daily/klines/{s}/1h/{s}-1h-{d}.zip"))]; d+=D.timedelta(1)
    json.dump(dict(k=k,f=f),open(f"bn/k/{c.replace(':','_')}.json","w")); return s,len(k),len(f)
with ThreadPoolExecutor(24) as ex:
    for r in ex.map(one,C+T):
        if r[1]<4000: print(r,flush=True)
print("BDONE")
