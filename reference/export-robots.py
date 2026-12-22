import numpy as np,re,glob,json,hashlib,base64,struct,os
def stl(p):
    b=open(p,'rb').read()
    if b[:5]==b'solid' and b'facet' in b[:400]:
        v=np.array(re.findall(rb'vertex\s+(\S+)\s+(\S+)\s+(\S+)',b),dtype=float).reshape(-1,3,3); return v
    n=struct.unpack('<I',b[80:84])[0]
    a=np.frombuffer(b[84:84+50*n],dtype=np.dtype([('n','<3f4'),('v','<9f4'),('a','<u2')])); return a['v'].reshape(-1,3,3).astype(float)
F=lambda s:np.array(json.loads(s),float)
def places(p):
    o={}
    for l in open(p):
        m=re.match(r'main\.asm#(\S+) \((?:.*/ )?([^/]*)\): origin (\[.*?\]) mm, x (\[.*?\]), y (\[.*?\]), z (\[.*?\])',l)
        R=np.stack([F(m[4]),F(m[5]),F(m[6])],1); u,_,v=np.linalg.svd(R); M=np.eye(4); M[:3,:3]=u@v; M[:3,3]=F(m[3]); o[m[1]]=(m[2],M)
    return o
def robot(name,proj):
    col={}
    for f in glob.glob(proj+'/*.part.txt'):
        s=open(f).read(); t=re.search(r'part "([^"]*)"',s)[1]
        col[t]=(re.search(r'^\s*color "(#\w+)"',s,re.M)[1], 'sheet.sides' in s)
    z=places(name+'/zero.txt'); J={}
    main=open(proj+'/main.asm.txt').read()
    for f in sorted(glob.glob(name+'/j_*.txt')):
        j=os.path.basename(f)[2:-4]; q=places(f); mv=[b for b in z if np.abs(q[b][1]-z[b][1]).max()>1e-3]
        b=max(mv,key=lambda b:np.linalg.norm(z[b][1][:3,3])); D=[q[b][1]@np.linalg.inv(z[b][1]) for b in mv]
        R=np.mean([d[:3,:3] for d in D],0); u,_,v=np.linalg.svd(R); R=u@v
        ax=np.array([R[2,1]-R[1,2],R[0,2]-R[2,0],R[1,0]-R[0,1]]); ang=np.degrees(np.arctan2(np.linalg.norm(ax)/2,(np.trace(R)-1)/2)); ax/=np.linalg.norm(ax); ax=-ax if name=='wood' and j in('shoulder_out_l','hip_out_l') or (j=='knee_sway_l') else ax
        A=np.concatenate([np.eye(3)-d[:3,:3] for d in D]); t=np.concatenate([d[:3,3] for d in D]); p=np.linalg.lstsq(A,t,rcond=None)[0]
        err=np.abs(A@p-t).max(); lim=[float(x) for x in re.search(r'joint '+j+r' = .*limit: (-?[\d.]+)\.\.(-?[\d.]+)',main).groups()]
        ax=np.where(abs(ax-ax.round())<2e-3,ax.round(),ax)
        J[j]=dict(axis=ax.tolist(),at=p.round(4).tolist(),limit=lim,moves=mv); print(name,j,round(ang,2),ax.round(3),p.round(2),'err %.4f'%err,lim,len(mv))
    parts={};P=[];B=[]
    for b,(t,M) in z.items():
        v=stl(f'{name}/{b}.stl'); h=hashlib.md5((v.round(2)).tobytes()).hexdigest()+t
        if h not in parts:
            c,s=col[t]; n=np.cross(v[:,1]-v[:,0],v[:,2]-v[:,0]); n/=np.linalg.norm(n,axis=1)[:,None]+1e-12
            q=np.round(v.reshape(-1,3)*50).astype(int); uq,ix=np.unique(q,axis=0,return_inverse=True); ix=ix.reshape(-1,3)
            side=(abs(n[:,2])<.5)&s; o=np.argsort(side,kind='stable'); ix=ix[o]
            assert abs(uq).max()<32767 and len(uq)<65536
            parts[h]=len(P); P.append(dict(n=t,c=c,face=int((~side).sum()),v=base64.b64encode(uq.astype('<i2').tobytes()).decode(),i=base64.b64encode(ix.astype('<u2').tobytes()).decode()))
        js=sorted([j for j in J if b in J[j]['moves']],key=lambda j:-len(J[j]['moves']))
        B.append(dict(id=b,part=parts[h],m=M[:3].round(5).tolist(),j=js))
    tri=sum(len(base64.b64decode(P[x['part']]['i']))//6 for x in B); print(name,len(P),'parts',len(B),'bodies',tri,'tris')
    for j in J.values(): del j['moves']
    return dict(parts=P,bodies=B,joints=J)
D=dict(wood=robot('wood','../cad-e43c/project'),bolt=robot('bolt','../cad-5ee6/project'))
json.dump(D,open('robots.json','w'),separators=(',',':')); print(os.path.getsize('robots.json'))
def world(r,q=None):
    pts=[]
    for b in r['bodies']:
        p=r['parts'][b['part']]; v=np.frombuffer(base64.b64decode(p['v']),'<i2').reshape(-1,3)/50; M=np.array(b['m']); pts.append((b['id'],v@M[:,:3].T+M[:,3]))
    return pts
for n in D:
    a=world(D[n]); al=np.concatenate([p for _,p in a]); print(n,al.min(0),al.max(0))
    for k in ['stand.plate','shin_r.foot_floor','forearm_r.cap']:
        for i,p in a:
            if i==k: print(' ',k,p.min(0),p.max(0))
