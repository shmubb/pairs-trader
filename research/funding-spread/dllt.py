from hl import *
from concurrent.futures import ThreadPoolExecutor
B="https://mainnet.zklighter.elliot.ai/api/v1/"
now=int(time.time())//3600*3600
ids={x["symbol"]:x["market_id"] for x in json.load(open("hl/lighter.json"))["order_book_details"] if x["status"]=="active"}
S=["ANT","US100","XAU","NVDA","SPY","QQQ","GOOGL","SOXL","XAG","MU","AAPL","SNDK","SPCX","META","TSLA","WTI","SKHYNIXUSD","US500","AMZN","SKHY","SAMSUNGUSD","AMD","IREN","BRENTOIL","CRCL","NBIS","MSFT","DRAM","INTC","HOOD","COIN","NATGAS","MSTR","SOXS","PLTR","USDKRW","USDJPY","BTC","ETH","SOL","HYPE","ZEC","NEAR","XRP"]
def go(s):
    c=[];f=[]
    for k in range(10):
        e=now-k*500*3600
        try:
            r=get(B+"candles",market_id=ids[s],resolution="1h",start_timestamp=(e-500*3600)*1000,end_timestamp=e*1000,count_back=500)["c"]; c+=[[x["t"],x["o"],x["h"],x["l"],x["c"],x.get("V",0)] for x in r]
            r=get(B+"fundings",market_id=ids[s],resolution="1h",start_timestamp=e-500*3600,end_timestamp=e,count_back=500)["fundings"]; f+=[[x["timestamp"]*1000,float(x["rate"])/100*(1 if x["direction"]=="long" else -1)] for x in r]
        except Exception as x: print(s,k,str(x)[:100],flush=True); break
        if len(c)<(k+1)*490: break
    json.dump(dict(c=sorted({x[0]:x for x in c}.values()),f=sorted({x[0]:x for x in f}.values())),open(f"hl/lt/{s}.json","w")); print(s,len(c),len(f),flush=True)
with ThreadPoolExecutor(3) as ex: list(ex.map(go,[s for s in S if s in ids]))
print("DONE")
