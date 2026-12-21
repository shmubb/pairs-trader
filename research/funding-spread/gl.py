from tri2 import *
F,P=panel()
for c in dict.fromkeys(P.columns.get_level_values(0)):
    v=[q for q in VEN if (c,q) in P]
    for i in range(len(v)):
        for j in range(i):
            x=(P[(c,v[i])]-P[(c,v[j])]).dropna(); y=(x-x.rolling(48,min_periods=1).median()).abs(); 
            if y.max()>.03:
                t=y[y>.03]; print(c,v[i],v[j],"n>3%:",len(t),"first",t.index[0],"last",t.index[-1],"max",round(y.max()*100,1),"%")
c="xyz:SOXL"
x=pd.DataFrame({q:F[(c,q)]*876000 for q in VEN if (c,q) in F}); x["d"]=0
print(x.resample("7D").mean().round(0).T.to_string())
c=("xyz:SOXL","HL"); print((F[c]*876000).abs().nlargest(4),(F[("xyz:SOXL","LT")]*876000).abs().nlargest(4))
