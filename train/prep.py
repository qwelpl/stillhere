# RAVDESS clip -> neutral face crop + dense facial motion over time (head motion removed)
import sys,os,glob,numpy as np,cv2,mediapipe as mp
from mediapipe.tasks.python import vision,BaseOptions
cv2.setNumThreads(1)
MODEL='../vendor/models/face_landmarker.task'
W=320; G=4   # crop width, flow grid step
lm=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=MODEL),num_faces=1))
def pts(f):
    r=lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(f,cv2.COLOR_BGR2RGB)))
    return np.array([[p.x,p.y] for p in r.face_landmarks[0]],np.float32) if r.face_landmarks else None
OVAL=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
def run(path,out):
    c=cv2.VideoCapture(path); fr=[]
    while True:
        ok,f=c.read()
        if not ok: break
        fr.append(f)
    fr=fr[::2]                                   # 30 -> 15 fps
    P=pts(fr[0])
    if P is None: return False
    H0,W0=fr[0].shape[:2]
    a,b=P.min(0),P.max(0); s=b-a; a=np.clip(a-.25*s,0,1); b=np.clip(b+.25*s,0,1)
    x0,y0=int(a[0]*W0),int(a[1]*H0); cw,ch=int((b[0]-a[0])*W0),int((b[1]-a[1])*H0)
    H=8*round(W*ch/cw/8)
    g=[cv2.resize(cv2.cvtColor(f[y0:y0+ch,x0:x0+cw],cv2.COLOR_BGR2GRAY),(W,H),interpolation=cv2.INTER_AREA) for f in fr]
    L=(P*[W0,H0]-[x0,y0])*[W/cw,H/ch]
    hull=np.zeros((H,W),np.uint8); cv2.fillPoly(hull,[L[OVAL].astype(np.int32)],1)
    dis=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    ys,xs=np.mgrid[G//2:H:G,G//2:W:G]; u=np.stack([xs/W-.5,ys/H-.5,np.ones_like(xs,float)],-1).reshape(-1,3)
    ins=hull[ys,xs].ravel()>0
    F=[];A=[];init=None
    for f in g:
        # flow neutral->f, defined on neutral pixels, seeded with the previous one
        fl=dis.calc(g[0],f,None if init is None else init.copy()); init=fl
        v=cv2.blur(fl,(G,G))[ys,xs].reshape(-1,2)
        w=ins.astype(float); 
        for _ in range(4):
            sw=np.sqrt(w)[:,None]; p=np.linalg.lstsq(u*sw,v*sw,rcond=None)[0]
            r=np.linalg.norm(v-u@p,axis=1); c0=2.5*(np.median(r[ins])+1e-3)
            w=np.where(ins&(r<c0),(1-(r/c0)**2)**2,0)
        F.append((v-u@p).reshape(*ys.shape,2)); A.append(p)
    soft=cv2.GaussianBlur(cv2.dilate(hull,np.ones((9,9),np.uint8)).astype(np.float32),(0,0),6)
    F=np.array(F,np.float32)*soft[ys,xs][None,...,None]
    np.savez(out,neutral=g[0],flow=F.astype(np.float16),aff=np.array(A,np.float32),lm=L.astype(np.float32),hull=hull)
    return True
a=sys.argv[1]; os.makedirs(f'data/feat/{a}',exist_ok=True)
n=0
for i,p in enumerate(sorted(glob.glob(f'data/rav/{a}/02-*.mp4'))):
    if (i//2+i//4)%2: continue
    o=f'data/feat/{a}/'+os.path.basename(p)[:-4]+'.npz'
    if not os.path.exists(o): n+=run(p,o) or 0
print(a,n)
