import asyncio,json,time,websockets
ld={x["symbol"]:x["market_id"] for x in json.load(open("hl/lighter.json"))["order_book_details"] if x["status"]=="active"}
LT="ANT US100 XAU NVDA SPY QQQ GOOGL SOXL XAG MU AAPL SNDK SPCX META TSLA WTI SKHYNIXUSD US500 AMZN SKHY SAMSUNGUSD AMD IREN BRENTOIL CRCL NBIS MSFT DRAM INTC HOOD COIN NATGAS MSTR SOXS PLTR".split()
mid={ld[s]:s for s in LT if s in ld}; g=open("hl/lt_trd.csv","a",buffering=1<<12)
async def main():
    k=0
    while True:
        try:
            async with websockets.connect("wss://mainnet.zklighter.elliot.ai/stream?readonly=true",ping_interval=20,max_size=None) as ws:
                for i in mid: await ws.send(json.dumps({"type":"subscribe","channel":f"trade/{i}"}))
                async for m in ws:
                    now=int(time.time()*1000); m=json.loads(m); k+=1
                    if k<4: print(str(m)[:500],flush=True)
                    if m.get("type")=="ping": await ws.send('{"type":"pong"}'); continue
                    if str(m.get("type","")).startswith("subscribed"): continue
                    for t in m.get("trades") or []: g.write(f'{now},{t["timestamp"]},{mid[int(m["channel"].split(":")[-1])]},{"B" if t["is_maker_ask"] else "A"},{t["price"]},{t["size"]}\n')
        except Exception as e: print(repr(e)[:200],flush=True); await asyncio.sleep(4)
asyncio.run(main())
