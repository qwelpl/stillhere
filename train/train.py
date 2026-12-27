import sys,time,random,torch,glob,os,math; from net import *
import argparse; a=argparse.ArgumentParser(); a.add_argument('--name');a.add_argument('--c',type=int,default=16);a.add_argument('--layers',type=int,default=3);a.add_argument('--net',type=int,default=1)
a.add_argument('--mins',type=float,default=10);a.add_argument('--lr',type=float,default=3e-3);a.add_argument('--th',type=int,default=1);a.add_argument('--init');a.add_argument('--clip',type=float,default=3);a=a.parse_args()
torch.set_num_threads(a.th); torch.manual_seed(0); random.seed(0)
M=Tiny(a.c,4,a.layers,net=bool(a.net)); M.clip.data.fill_(a.clip)
if a.init: M.load_state_dict(torch.load(a.init))
lt=nn.Parameter(torch.tensor(1.)); cache={}
def get(f):
    if f not in cache: cache[f]=load(f)
    return cache[f]
val=sorted(glob.glob('data/sess/val/*.npz'))
def evaluate(files):
    R=[]
    with torch.no_grad():
        for f in files:
            d=get(f); 
            if len(d['idx'])>=3: R.append((d['amp'],d['p'],pval(M(d),len(d['v']))))
    s=[]
    for A in sorted({r[0] for r in R}):
        q=[r for r in R if r[0]==A]; s.append(f"{A}:{100*sum(r[1]<.05 for r in q)/len(q):.0f}>{100*sum(r[2]<.05 for r in q)/len(q):.0f}({len(q)})")
    q=[r for r in R if r[0]>0]
    lp=[sum(math.log(r[j]) for r in q)/len(q) for j in(1,2)]
    return ' '.join(s)+f' | mean log p {lp[0]:.2f} > {lp[1]:.2f}',lp[1]
opt=torch.optim.AdamW([{'params':[p for n,p in M.named_parameters() if n!='w' and p.requires_grad]+[lt]},{'params':[M.w],'lr':a.lr*3}],lr=a.lr,weight_decay=1e-3)
t0=time.time(); step=0; run=[]; best=9; last=t0
print(sum(p.numel() for p in M.parameters()),'params',flush=True)
while True:
    fr=(time.time()-t0)/60/a.mins
    if fr>=1: break
    for g in opt.param_groups: g['lr']=(a.lr*(3 if g is opt.param_groups[-1] else 1))*min(1,step/30+.05)*(.5+.5*math.cos(math.pi*fr))
    fs=glob.glob('data/sess/train/*.npz'); opt.zero_grad(); 
    for f in random.sample(fs,8):
        try: d=get(f)
        except Exception: continue
        if len(d['idx'])<3: continue
        v,m=d['v'],d['m']
        if random.random()<.5: v=v.flip(3)*torch.tensor([-1.,1.])[None,:,None,None]; m=m.flip(1)
        if random.random()<.3: v=v+random.random()*.15*torch.randn_like(v)
        T=len(v); k=random.randrange(T); v=v.roll(k,0)      # commands land anywhere, as likely across the seam as not
        S=M.stat(M.feats(v,m),m,[(i+k)%T for i in d['idx']])
        L=torch.logsumexp(lt.exp()*S,1); L=torch.cat([L[:1],L[45:T-44]])
        l=torch.logsumexp(L,0)-L[0]; (l/8).backward(); run.append(l.item()-math.log(len(L)))
    nn.utils.clip_grad_norm_(M.parameters(),1.); opt.step(); step+=1
    if time.time()-last>max(60,a.mins*6) :
        last=time.time(); s,lp=evaluate(val); print(f"{(last-t0)/60:.1f}m step {step} n{len(fs)} loss {sum(run)/len(run):.3f} tau {lt.exp().item():.2f} {s}",flush=True); run=[]
        if lp<best: best=lp; torch.save(M.state_dict(),f'data/{a.name}.pt')
s,lp=evaluate(val); print('END',step,s); 
if lp<best: torch.save(M.state_dict(),f'data/{a.name}.pt')
