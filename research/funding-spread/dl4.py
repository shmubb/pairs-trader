import sys
from hl import *
import os
src=open("dl.py").read(); exec(src[:src.index("h3=[")])
C=json.load(open("bn/coins.json"))
T="xyz:GOLD xyz:SILVER xyz:CL xyz:SPCX xyz:GOOGL xyz:SP500 xyz:TSLA xyz:CRCL xyz:META xyz:AAPL xyz:AMD xyz:BRENTOIL xyz:MSFT xyz:PLTR xyz:INTC xyz:HOOD xyz:COIN xyz:MSTR xyz:NATGAS xyz:AMZN xyz:IREN xyz:NBIS".split()
i=0
for c,_ in C:
    if os.path.exists(f"hl/f/{key(c)}.json"): continue
    if i<len(T):
        try: cand(T[i]); fund(T[i]); print("t",T[i],flush=True)
        except Exception as e: print("ERR",T[i],e,flush=True)
        i+=1
    try: cand(c); fund(c); print("m",c,flush=True)
    except Exception as e: print("ERR",c,e,flush=True)
s3=open("dl3.py").read(); exec(s3[s3.index("CR="):].replace("exec(src[i:])","").replace("CR=\"BTC","CR=\"BTC"))
print("DONE",flush=True)
