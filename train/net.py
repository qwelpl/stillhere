import numpy as np,torch,torch.nn as nn,torch.nn.functional as F,glob,json
K0=json.load(open('../src/kernel.json'))['kernel']
def load(f):
    d=np.load(f); m=d['mask']>0; ys,xs=np.where(m); gy,gx=m.shape
    y0,y1,x0,x1=max(0,ys.min()-3),min(gy,ys.max()+4),max(0,xs.min()-3),min(gx,xs.max()+4)
    v=torch.from_numpy(d['v'][:,:,y0:y1,x0:x1].astype(np.float32)); T=len(v)
    i=[int(np.ceil((e-d['t0'])*10-1e-6)) for e in d['ends']]; i=[j for j in i if j-15>=0 and j+30<=T]
    return dict(v=v,m=torch.from_numpy(m[y0:y1,x0:x1]),idx=i,amp=float(d['amp']),cmd=str(d['cmd']),p=float(d['p']),f=f)
def pool3(v):
    o=torch.ones_like(v[:1,:1]); return F.avg_pool2d(v,3,1,1,divisor_override=1)/F.avg_pool2d(o,3,1,1,divisor_override=1)
class Tiny(nn.Module):
    def __init__(s,c=16,k=4,layers=3,kt=7,net=True):
        super().__init__(); s.net=net
        s.w=nn.Parameter(torch.tensor(K0)); s.clip=nn.Parameter(torch.tensor(3.),requires_grad=False)
        if net:
            s.inp=nn.Conv2d(8,c,1); s.b=nn.ModuleList()
            for l in range(layers):
                s.b.append(nn.ModuleList([nn.Conv2d(c,c,(kt,1),groups=c),nn.Conv2d(c,c,3,padding=1,groups=c),nn.Conv2d(c,c,1)]))
            s.out=nn.Conv2d(c,2*k,1); s.k=k
            nn.init.normal_(s.out.weight,std=.02); nn.init.zeros_(s.out.bias)
    def feats(s,v,m):
        P=pool3(v)
        if not s.net: return P
        rm=lambda x:(x**2).sum(1,keepdim=True).mean(0,keepdim=True).sqrt()+1e-3
        rb=rm(P); g=rb.mean(); r=rm(v)
        u=v/r; up=P/rb; a=up.norm(dim=1,keepdim=True)
        T=len(v); X=torch.cat([u/(1+u.abs()*.3),up/(1+a*.5),a/(1+a),torch.log(rb/g).expand(T,-1,-1,-1),m[None,None].float().expand(T,-1,-1,-1),torch.log(g).expand(T,1,*v.shape[2:])],1)
        h=s.inp(X); T,C,ny,nx=h.shape
        for t,sp,pt in s.b:
            q=h.permute(1,0,2,3).reshape(1,C,T,-1); k=t.weight.shape[2]//2     # time wraps, so no frame knows it is near an end
            q=t(torch.cat([q[:,:,-k:],q,q[:,:,:k]],2)).reshape(C,T,ny,nx).permute(1,0,2,3).contiguous()
            h=h+pt(F.gelu(sp(q),approximate='tanh'))
        o=s.out(h)                                 # T,2k,y,x
        base=up/(1+a/s.clip)
        return torch.cat([base+o[:,:2],o[:,2:]],1)
    def stat(s,Z,m,idx):
        """max-ready score of every block (cols) at every circular shift (rows)"""
        z=Z.flatten(2)[:,:,m.flatten()]; T=len(z)  # T,C,B
        A=sum(torch.roll(z,-i,0) for i in idx)/len(idx)
        e=(A**2).sum(1)/((z**2).sum(1).mean(0)+1e-9)       # lag f -> energy
        w=s.w; q=torch.arange(-15,30)
        ee=torch.cat([e[-15:],e,e[:30]])                    # T+45
        return F.conv1d(ee.T[:,None],w[None,None])[:,0,:T].T     # shift k uses lags k-15..k+29
    def forward(s,d,v=None,idx=None):
        return s.stat(s.feats(d['v'] if v is None else v,d['m']),d['m'],d['idx'] if idx is None else idx)
def pval(S,T):
    g=45; M=S.max(1).values; n=M[g:T-g+1]; return (1+(n>=M[0]).sum().item())/(len(n)+1)

def pcal(S,T):
    """how unusual is the real schedule's rank, among the ranks every shifted schedule gets the same way"""
    g=45; M=S.max(1).values; k=torch.arange(T); D=(k[None]-k[:,None]).abs(); D=torch.minimum(D,T-D)
    c=((M[None]>=M[:,None])&(D>=g)).sum(1)       # shifts at least 4.5 s away that score as high
    return (c<=c[0]).float().mean().item()
