# full test sessions: a still face, head sway, blinks, fidgets, camera noise and
# (in responding sessions) real facial movements scaled down after each command
import sys,os,glob,json,subprocess,numpy as np,cv2
cv2.setNumThreads(1)
FPS=10; G=4
LIPS=[61,146,91,181,84,17,314,405,321,375,291,409,270,269,267,0,37,39,40,185]
BROW=[46,53,52,65,55,70,63,105,66,107,276,283,282,295,285,300,293,334,296,336]
EYEL=[33,133,159,145];EYER=[263,362,386,374]
class Clip:
    def __init__(s,f):
        d=np.load(f); s.n=d['neutral'];s.F=d['flow'].astype(np.float32)/2  # px at 160 wide
        s.lm=d['lm'];s.hull=d['hull'];s.f=f
def ou(r,n,tau):
    a=np.exp(-1/(tau*FPS)); x=np.zeros(n); e=r.normal(size=n)*np.sqrt(1-a*a); x[0]=r.normal()
    for i in range(1,n): x[i]=a*x[i-1]+e[i]
    return np.convolve(np.pad(x,2,'edge'),[.1,.2,.4,.2,.1],'valid')
def region(c,cmd):
    P=c.lm[LIPS if cmd=='mouth' else BROW]/G; h=P.max(0)-P.min(0); a=P.min(0)-.3*h; b=P.max(0)+.5*h
    gh,gw=c.F.shape[1:3]
    return slice(max(0,int(a[1])),min(gh,int(b[1])+1)),slice(max(0,int(a[0])),min(gw,int(b[0])+1))
def segment(r,c,cmd,dur):
    """a piece of real movement, relative to its own first frame, peak 1 px in the region"""
    n=len(c.F); L=int(round(dur*15)); best=None
    for _ in range(4):
        s=int(r.integers(0,max(1,n-L))); D=c.F[s:s+L]-c.F[s]
        ry,rx=region(c,cmd); m=np.hypot(D[...,0],D[...,1])[:,ry,rx]
        pk=np.sort(cv2.blur(m[m.mean((1,2)).argmax()],(4,4)).ravel())[-8:].mean()
        tot=np.hypot(D[...,0],D[...,1]).max()+1e-6
        sc=pk/ (tot+1) if cmd=='brows' else pk
        if best is None or sc>best[0]: best=(sc,s,pk)
    _,s,pk=best
    return s,L,max(pk,.15)
def play(c,s,L,pk,T,t0,speed,amp,out,M):
    dur=L/15/speed; i0=int(np.ceil(t0*FPS)); i1=int((t0+dur)*FPS)
    for i in range(max(0,i0),min(T,i1+1)):
        u=i/FPS-t0; k=u*speed*15; j=min(int(k),L-2); a=min(k-j,1)
        D=(1-a)*c.F[min(s+j,len(c.F)-1)]+a*c.F[min(s+j+1,len(c.F)-1)]-c.F[s]
        e=min(1,u/.2)*min(1,(dur-u)/.35); e=.5-.5*np.cos(np.pi*np.clip(e,0,1))
        D=D*(amp*e/pk)
        out[i]+= D if M is None else cv2.warpAffine(D,M,(out.shape[2],out.shape[1]))
def session(r,clips,amp,cmd):
    base=clips[r.integers(len(clips))]; H,W=base.n.shape; gh,gw=base.F.shape[1:3]
    ends=[];t=10+r.random()*2
    for _ in range(6): ends.append(t+1.5); t+=7+r.random()*4
    T=int((ends[-1]+5.5)*FPS); D=np.zeros((T,gh,gw,2),np.float32)
    def M(c):
        m,_=cv2.estimateAffinePartial2D(c.lm/G,base.lm/G); return m.astype(np.float32)
    anyc=lambda: clips[r.integers(len(clips))]
    onsets=[]
    if amp>0:
        c=anyc(); dur=r.uniform(.6,1.8); s,L,pk=segment(r,c,cmd,dur); m=M(c)
        twin=[x for x in clips if x.f.split('-')[2:5]==c.f.split('-')[2:5]]
        lat=r.uniform(.2,1.);rate=r.uniform(.7,1); sp=r.uniform(.7,1.2)
        for e in ends:
            if r.random()>rate: continue
            cc=twin[r.integers(len(twin))]; s2=min(s,max(0,len(cc.F)-L))
            q=segment(r,cc,cmd,dur)[2] if cc is not c else pk
            t0=e+lat+r.normal()*.15; onsets.append(t0)
            play(cc,s2,L,pk if cc is c else max(q,pk*.7),T,t0,sp*np.exp(r.normal()*.1),amp*np.exp(r.normal()*.25),D,M(cc))
    fr=np.exp(r.uniform(np.log(1),np.log(10)))/60; t=r.exponential(1/fr)
    while t<T/FPS:                                          # fidgets
        c=anyc(); cm='mouth' if r.random()<.6 else 'brows'; s,L,pk=segment(r,c,cm,r.uniform(.4,2))
        play(c,s,L,pk,T,t,r.uniform(.6,1.2),np.exp(r.uniform(np.log(.1),np.log(2))),D,M(c)); t+=r.exponential(1/fr)
    yy,xx=np.mgrid[0:gh,0:gw]; lid=np.zeros((gh,gw),np.float32)
    for E in (EYEL,EYER):
        p=base.lm[E]/G; cx,cy=p.mean(0); w=np.ptp(p[:,0])/2+1
        lid+=np.exp(-((xx-cx)/w)**2-((yy-cy+1)/2.2)**2)
    br=r.uniform(4,20)/60; t=r.exponential(1/br)
    if r.random()<.8:
        while t<T/FPS:                                      # blinks
            for i in range(int(t*FPS),min(T,int(t*FPS)+4)):
                u=i/FPS-t; k=max(0,1-abs(u-.12)/.16); D[i,...,1]+=lid*k*r.uniform(1.,2.)
            t+=r.exponential(1/br)
    c=anyc(); s,L,pk=segment(r,c,'mouth',1.); f=cv2.warpAffine((c.F[min(s+L//2,len(c.F)-1)]-c.F[s])/pk,M(c),(gw,gh))
    D+=(ou(r,T,r.uniform(2,8))*r.uniform(0,.25))[:,None,None,None].astype(np.float32)*f   # slow change of expression
    st=np.exp(r.uniform(np.log(.05),np.log(1.2)))                                          # head sway, breathing
    q=np.stack([ou(r,T,r.uniform(1,5))*st*k for k in (1,1,.8,.8,.8,.8)],1)
    ph=2*np.pi*r.uniform(.2,.35)*np.arange(T)/FPS+r.random()*6; q[:,1]+=np.sin(ph)*r.uniform(0,.3)
    head=cv2.GaussianBlur(cv2.dilate(base.hull,np.ones((41,41),np.uint8)).astype(np.float32),(0,0),9)
    U,V=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32)); nu,nv=U/W-.5,V/H-.5
    img=base.n.astype(np.float32); g=r.uniform(.6,1.15);bias=r.uniform(-10,25)
    if r.random()<.5: img=cv2.GaussianBlur(img,(0,0),r.uniform(.5,2.2))
    img=np.clip((img-110)*g+110+bias,0,255)
    h2=2*round(H/2/2); nz=np.exp(r.uniform(np.log(.4),np.log(3)));cn=r.uniform(0,.8)*nz; low=np.zeros((h2//4,40),np.float32)
    fl=ou(r,T,r.uniform(.5,5))*r.uniform(0,.01)
    rng32=np.random.default_rng(r.integers(1<<30)); out=np.empty((T,h2,160),np.uint8)
    for i in range(T):
        d=2*cv2.resize(D[i],(W,H),interpolation=cv2.INTER_LINEAR)
        hx=(q[i,0]+q[i,2]*nu+q[i,3]*nv)*2; hy=(q[i,1]+q[i,4]*nu+q[i,5]*nv)*2
        w=cv2.remap(img,(U-d[...,0]-head*hx).astype(np.float32),(V-d[...,1]-head*hy).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
        w=cv2.resize(w,(160,h2),interpolation=cv2.INTER_AREA)*np.float32(1+fl[i])
        low=.7*low+.7*rng32.standard_normal(low.shape,np.float32)
        w=w+nz*rng32.standard_normal(w.shape,np.float32)+cn*cv2.resize(low,(160,h2))
        out[i]=np.clip(w+.5,0,255)
    return out,ends,(base.lm/[W,H]).tolist(),onsets,dict(noise=nz,sway=st,fidget=fr*60)
class Node:
    def __init__(s): s.p=subprocess.Popen(['node',os.path.join(os.path.dirname(os.path.abspath(__file__)),'field.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
    def __call__(s,o,ends,pts,cmd):
        T,H,W=o.shape
        s.p.stdin.write((json.dumps(dict(W=W,H=H,T=T,fps=FPS,ends=ends,pts=pts,cmd=cmd))+'\n').encode()+o.tobytes()); s.p.stdin.flush()
        h=json.loads(s.p.stdout.readline()); nb=h['gx']*h['gy']
        v=np.frombuffer(s.p.stdout.read(h['n']*nb*8),np.float32).reshape(h['n'],2,h['gy'],h['gx']); return h,v
if __name__=='__main__':
    actor,n,out=sys.argv[1],int(sys.argv[2]),sys.argv[3]; seed=int(sys.argv[4]) if len(sys.argv)>4 else 0
    os.makedirs(out,exist_ok=True); clips=[Clip(f) for f in sorted(glob.glob(f'data/feat/{actor}/*.npz'))]; node=Node()
    AM=[float(x) for x in os.environ['AMPS'].split(',')]
    for k in range(n):
        o=f'{out}/{actor}_{seed}_{k}.npz'
        if os.path.exists(o): continue
        r=np.random.default_rng([int(actor),seed,k]); amp=AM[k%len(AM)]; cmd='mouth' if r.random()<.65 else 'brows'
        fr,ends,pts,on,meta=session(r,clips,amp,cmd); h,v=node(fr,ends,pts,cmd)
        np.savez(o,v=v.astype(np.float16),mask=np.array(h['mask'],np.uint8).reshape(h['gy'],h['gx']),ends=ends,on=on,amp=amp,cmd=cmd,t0=h['t0'],p=h['p'],meta=json.dumps(meta))
