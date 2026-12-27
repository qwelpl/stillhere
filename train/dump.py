# a few sessions with the training code's p value, for check.mjs
import sys,json,base64; from net import *
M=Tiny(int(sys.argv[2]),4,int(sys.argv[3])); M.load_state_dict(torch.load(sys.argv[1])); o=[]
for f in sorted(glob.glob('data/sess/val/*.npz'))[:12]:
    d=np.load(f); L=load(f); v=d['v'].astype(np.float32)
    with torch.no_grad(): p=pval(M(L),len(v))
    o.append(dict(v=base64.b64encode(v.tobytes()).decode(),n=len(v),gy=v.shape[2],gx=v.shape[3],t0=float(d['t0']),ends=d['ends'].tolist(),mask=d['mask'].ravel().tolist(),p=p,amp=float(d['amp'])))
json.dump(o,open('data/dump.json','w'))
