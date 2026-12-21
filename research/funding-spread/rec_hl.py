# live recorder: HL bbo+trades and Lighter ticker/trades -> csv
import asyncio,json,time,sys,websockets,ssl,os
top=[r["coin"] for r in sorted(json.load(open("hl/mk.json")),key=lambda r:-r["vol"]) if r["dex"]=="xyz"][:45]
HL=top+["io:NVDA","io:SNDK","io:ANTH","io:GOOGL","io:SOXL","io:MU","io:DRAM","io:MSFT","io:NBIS","para:ANTH","para:UNITREE","io:SKHX","BTC","ETH","SOL","HYPE","ZEC","xyz:SOXS","xyz:SNXX","xyz:MUU"]
HL=json.load(open("hl/reclist.json"))
f=open("hl/hl_bbo.csv","a",buffering=1<<13); g=open("hl/hl_trd.csv","a",buffering=1<<13); q=open("hl/lt_bbo.csv","a",buffering=1<<13)
ld={x["symbol"]:x["market_id"] for x in json.load(open("hl/lighter.json"))["order_book_details"] if x["status"]=="active"}
LT=["ANT","US100","XAU","NVDA","SPY","QQQ","GOOGL","SOXL","XAG","MU","AAPL","SNDK","SPCX","META","TSLA","WTI","SKHYNIXUSD","US500","AMZN","SKHY","SAMSUNGUSD","AMD","IREN","BRENTOIL","CRCL","NBIS","MSFT","DRAM","INTC","HOOD","COIN","NATGAS","MSTR","SOXS","PLTR"]
mid={ld[s]:s for s in LT if s in ld}
async def hl():
    while True:
        try:
            async with websockets.connect("wss://api.hyperliquid.xyz/ws",ping_interval=None,max_size=None) as ws:
                for c in HL:
                    for t in("bbo","trades"): await ws.send(json.dumps({"method":"subscribe","subscription":{"type":t,"coin":c}}))
                async def ping():
                    while True: await asyncio.sleep(40); await ws.send('{"method":"ping"}')
                p=asyncio.create_task(ping())
                async for m in ws:
                    now=int(time.time()*1000); m=json.loads(m); d=m.get("data")
                    if m["channel"]=="bbo":
                        b,a=d["bbo"]
                        if b and a: f.write(f'{now},{d["time"]},{d["coin"]},{b["px"]},{b["sz"]},{a["px"]},{a["sz"]}\n')
                    elif m["channel"]=="trades":
                        for t in d: g.write(f'{now},{t["time"]},{t["coin"]},{t["side"]},{t["px"]},{t["sz"]}\n')
                p.cancel()
        except Exception as e: print("hl",repr(e)[:200],flush=True); await asyncio.sleep(3)
async def lt():
    while True:
        try:
            async with websockets.connect("wss://mainnet.zklighter.elliot.ai/stream",ping_interval=20,max_size=None) as ws:
                for i in mid: await ws.send(json.dumps({"type":"subscribe","channel":f"ticker/{i}"}))
                n=0
                async for m in ws:
                    now=int(time.time()*1000); m=json.loads(m)
                    if m.get("type")=="ping": await ws.send('{"type":"pong"}'); continue
                    n+=1
                    if n<4: print("lt",str(m)[:300],flush=True)
                    t=m.get("ticker")
                    if t:
                        i=int(m["channel"].split(":")[-1].split("/")[-1]); b=t.get("b"); a=t.get("a")
                        if b and a: q.write(f'{now},{m.get("timestamp",0)},{mid[i]},{b["price"]},{b["size"]},{a["price"]},{a["size"]}\n')
        except Exception as e: print("lt",repr(e)[:200],flush=True); await asyncio.sleep(5)
async def main(): await hl()
asyncio.run(main())
