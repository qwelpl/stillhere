# Unseen actors (19-24), run once on frozen weights.
# Decided before running: keep the network if, at 0.4 px and up, the gain in
# sessions detected over the app's current method has a 95% interval above
# zero (resampling actors, then sessions) and false alarms stay near 5%.
# usage: evaluate.py network.pt width layers kernel-only.pt
import sys,math; from net import *
torch.set_num_threads(2)
M=Tiny(int(sys.argv[2]),4,int(sys.argv[3])); M.load_state_dict(torch.load(sys.argv[1]))
L=Tiny(net=False); L.load_state_dict(torch.load(sys.argv[4]))
rng=np.random.default_rng(0); R=[]; N=[]
# the network's p is multiplied by 1.25, set on the tuning actors so that it
# stays at 5% on people who don't respond
CAL=1.25
with torch.no_grad():
    for f in sorted(glob.glob('data/sess/test/*.npz')+glob.glob('data/sess/testnull/*.npz')):
        d=load(f); T=len(d['v']); actor=f.split('/')[-1][:2]
        if len(d['idx'])<3: continue
        Z=M.feats(d['v'],d['m']); P=L.feats(d['v'],d['m'])
        R.append([d['amp'],d['cmd'],actor,d['p'],pval(L.stat(P,d['m'],d['idx']),T),CAL*pval(M.stat(Z,d['m'],d['idx']),T)])
        if d['amp']==0:                       # same still session, 10 other random command schedules
            B=Tiny(net=False)
            for _ in range(10):
                t=100+rng.random()*20; ix=[]
                for _ in range(6): ix.append(int(t)); t+=70+rng.random()*40
                ix=[i for i in ix if i+30<=T]
                N.append([actor,pval(B.stat(P,d['m'],ix),T),pval(L.stat(P,d['m'],ix),T),CAL*pval(M.stat(Z,d['m'],ix),T)])
json.dump(dict(rows=R,null=N),open('data/test.json','w'))
names=['app now','kernel only','network']
def show(t,q):
    print(f'{t:26s} n={len(q):4d}  '+'  '.join(f'{n} {100*np.mean([r[3+i]<.05 for r in q]):5.1f}%' for i,n in enumerate(names)))
for A in sorted({r[0] for r in R}): show(f'{A} px',[r for r in R if r[0]==A])
Q=[r for r in R if r[0]>=.4]; show('0.4 px and up',Q)
for c in ('mouth','brows'): show('  '+c,[r for r in Q if r[1]==c])
for a in sorted({r[2] for r in Q}): show('  actor '+a,[r for r in Q if r[2]==a])
print('still, random schedules    n=%4d  '%len(N)+'  '.join(f'{n} {100*np.mean([r[1+i]<.05 for r in N]):5.1f}%' for i,n in enumerate(names)))
def boot(i,j,q):
    by={a:np.array([(r[3+j]<.05)*1.-(r[3+i]<.05) for r in q if r[2]==a]) for a in {r[2] for r in q}}; k=sorted(by); o=[]
    for _ in range(10000):
        o.append(np.concatenate([rng.choice(by[a],len(by[a])) for a in rng.choice(k,len(k))]).mean())
    return 100*np.mean([ (r[3+j]<.05)*1.-(r[3+i]<.05) for r in q]),*np.percentile(o,[2.5,97.5])*100
for i,j in ((0,2),(0,1),(1,2)): print('gain %s -> %s: %+.1f points (95%% interval %+.1f to %+.1f)'%(names[i],names[j],*boot(i,j,Q)))
for i in range(3):
    q=[r for r in R if r[0]==0]; k=sum(r[3+i]<.05 for r in q); n=len(q); p=k/n; z=1.96
    c=(p+z*z/2/n)/(1+z*z/n); h=z*math.sqrt(p*(1-p)/n+z*z/4/n/n)/(1+z*z/n); print(f'false alarms {names[i]}: {k}/{n} = {100*p:.1f}% ({100*(c-h):.1f} to {100*(c+h):.1f})')
sess={}
for r in N: sess.setdefault(r[0],[]).append([x<.05 for x in r[1:]])
S=[np.array(v,float).reshape(-1,10,3).mean(1) for v in sess.values()]; B=[np.concatenate([s[rng.integers(len(s),size=len(s))] for s in (S[i] for i in rng.integers(len(S),size=len(S)))]).mean(0) for _ in range(4000)]
for i in range(3): print('still sessions, random schedules, %s: %.1f%% (95%% interval %.1f to %.1f)'%(names[i],100*np.concatenate(S).mean(0)[i],*np.percentile(np.array(B)[:,i],[2.5,97.5])*100))
