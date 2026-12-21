import urllib.request,re,json
B="https://s3-ap-northeast-1.amazonaws.com/data.binance.vision"
def ls(p,m=""):
    o=[]
    while True:
        x=urllib.request.urlopen(f"{B}?prefix={p}&delimiter=/&marker={m}",timeout=30).read().decode()
        o+=re.findall(r"<Prefix>([^<]+)</Prefix>",x)[1:]
        n=re.search(r"<NextMarker>([^<]+)",x)
        if not n: return o
        m=n.group(1)
s={x.split("/")[-2] for x in ls("data/futures/um/daily/klines/")}
mk=[r for r in json.load(open("hl/mk.json")) if r["dex"]==""]
out=[]
for r in sorted(mk,key=lambda r:-r["vol"]):
    n=r["coin"]; c="1000"+n[1:] if n[0]=="k" else n
    if c+"USDT" in s: out.append((n,c+"USDT"))
json.dump(out,open("bn/coins.json","w")); print(len(mk),len(out),len(s)); print([a for a,_ in out][:170])
