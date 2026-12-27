# weights -> src/tiny.json for the browser.  usage: export.py data/x.pt
import sys,json,torch; from net import *
sd=torch.load(sys.argv[1]); r=lambda t:[float(f'{x:.5g}') for x in t.flatten().tolist()]
c=sd['inp.weight'].shape[0]; n=sum(k.endswith('0.weight') and k[0]=='b' for k in sd)
p=lambda k:dict(w=r(sd[k+'.weight']),b=r(sd[k+'.bias']))
json.dump(dict(about='Trained on RAVDESS (Livingstone & Russo 2018, https://zenodo.org/records/1188976), real facial movement scaled down. These weights are CC BY-NC-SA 4.0, non-commercial.',
  cal=1.25,clip=float(sd['clip']),kernel=r(sd['w']),inp=p('inp'),layers=[dict(t=p(f'b.{l}.0'),s=p(f'b.{l}.1'),p=p(f'b.{l}.2')) for l in range(n)],out=p('out')),open(sys.argv[2] if len(sys.argv)>2 else '../src/tiny.json','w'))
