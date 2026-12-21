import json,urllib.request,urllib.parse,time,threading
_l=threading.Lock(); _t=[0.0]
def _thr(w):
    with _l:
        now=time.time(); _t[0]=max(_t[0],now-3)+w/18.0; d=_t[0]-now   # ~1080 weight/min
    if d>0: time.sleep(d)
def post(b,w=20):
    r=urllib.request.Request("https://api.hyperliquid.xyz/info",json.dumps(b).encode(),{"Content-Type":"application/json"}); e=None
    for i in range(7):
        _thr(w)
        try: return json.load(urllib.request.urlopen(r,timeout=40))
        except Exception as x: e=x; time.sleep(2*2**i if i<5 else 60)
    raise e
def get(u,**q):
    e=None
    for i in range(5):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u+("?"+urllib.parse.urlencode(q) if q else ""),headers={"User-Agent":"Mozilla/5.0"}),timeout=40))
        except Exception as x:
            e=x
            if hasattr(x,"read"): e=(x.code,x.read()[:300])
            time.sleep(1.5*2**i)
    raise RuntimeError(e)
