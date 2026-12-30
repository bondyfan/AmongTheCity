// Clip the fitted surface twice in unposed metres. The hem and waist share
// positions with the inside facing. All parts move on the original bones.
export function tailor(g,index,fit,subdivide) {
  const {position:p,normal:n,feature:f,skinIndex:ids,skinWeight:ws}=g.attributes
  const sm=(a,b,t)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u)}
  const mix=(a,b,t)=>a+(b-a)*t
  const bell=x=>Math.exp(-x*x)
  const unit=v=>{const l=Math.hypot(...v);if(!(l>1e-8))throw Error('Missing normal');return v.map(q=>q/l)}
  const at=(p,i)=>[p.getX(i),p.getY(i),p.getZ(i)]
  const add=(a,b,k)=>a.map((v,j)=>v+k*b[j])
  const sub=(a,b)=>a.map((v,j)=>v-b[j])
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
  const span=fit[1]-fit[0]
  function pattern([x,y,z]){
    x=Math.abs(x)
    const side=sm(.066,.177,x),rear=sm(-.046,.078,z)
    const round=1-Math.pow(Math.max(0,Math.min(1,1-(Math.hypot(x,.012)-.012)/.133)),2)
    const bottom=fit[0]+span*mix(-.288+.111*sm(.042,.195,x),-.17+.151*round-.021*side,rear)
    const belt=.27-.035*(1-sm(.096,.168,x))*(1-sm(-.044,.045,z))
    return [y-bottom,fit[0]+span*belt+.001-y]
  }
  const none=new Map(),vertices=new Map(),splits=new Map()
  function point(a,b,w) {
    const key=a.map(v=>Math.round(v*1e7)).join('/')
    if(!vertices.has(key))vertices.set(key,{a,b:unit(b),w,key,d:pattern(a)})
    return vertices.get(key)
  }
  function start(i){
    if(!none.has(i)){
      const w=new Map()
      for(let j=0;j<4;j++){const v=ws.array[4*i+j];if(v){const id=ids.array[4*i+j];w.set(id,(w.get(id)||0)+v)}}
      const q=point(at(p,i),at(n,i),w)
      q.ref??=new Map([[i,1]])
      none.set(i,q)
    }
    return none.get(i)
  }
  function split(a,b,k=-1){
    if(a.key>b.key)[a,b]=[b,a]
    const id=a.key+'|'+b.key+'|'+k
    if(splits.has(id))return splits.get(id)
    let t=.5
    if(k!==-1){
      let l=0,h=1
      for(let j=0;j<19;j++){
        const mid=(l+h)*.5
        if((pattern(a.a.map((v,i)=>mix(v,b.a[i],mid)))[k]>=0)===(a.d[k]>=0))l=mid;else h=mid
      }
      t=(l+h)*.5
    }
    const w=new Map()
    for(const [id,value] of a.w)w.set(id,(1-t)*value)
    for(const [id,value] of b.w)w.set(id,(w.get(id)||0)+t*value)
    const c=point(a.a.map((v,i)=>mix(v,b.a[i],t)),a.b.map((v,i)=>mix(v,b.b[i],t)),w)
    if(!c.ref){
      c.ref=new Map()
      for(const [id,q] of a.ref)c.ref.set(id,(1-t)*q)
      for(const [id,q] of b.ref)c.ref.set(id,(c.ref.get(id)||0)+t*q)
    }
    if(k>=0)c.d[k]=0
    splits.set(id,c);return c
  }
  function clip(poly,k){
    const result=[]
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length]
      if(a.d[k]>=0)result.push(a)
      if(a.d[k]*b.d[k]<0)result.push(split(a,b,k))
    }
    return result
  }
  const pts=[],faces=[],borders=new Map()
  function key(v){if(v.idx===undefined){v.idx=pts.length;pts.push(v)}return v.idx}
  function face(a,b,c){
    const ia=key(a),ib=key(b),ic=key(c)
    if(ia===ib||ib===ic||ic===ia)return
    faces.push([ia,ib,ic])
    for(const [i,j] of [[ia,ib],[ib,ic],[ic,ia]]){
      const rev=j+'|'+i
      if(!borders.delete(rev))borders.set(i+'|'+j,[i,j])
    }
  }
  function trim(a,b,c){
    const poly=clip(clip([a,b,c],0),1)
    for(let i=2;i<poly.length;i++)face(poly[0],poly[i-1],poly[i])
  }
  for(let j=0;j<index.length;j+=3){
    const u=index[j],v=index[j+1],w=index[j+2]
    if(f.getX(u)!==-5 || f.getX(v)!==-5 || f.getX(w)!==-5)continue
    if(Math.min(p.getY(u),p.getY(v),p.getY(w))>fit[0]+span*.28 ||
       Math.max(p.getY(u),p.getY(v),p.getY(w))<fit[0]-span*.31)continue
    if(Math.min(Math.abs(p.getX(u)),Math.abs(p.getX(v)),Math.abs(p.getX(w)))>.255)continue
    const a=start(u),b=start(v),c=start(w)
    if(!subdivide){trim(a,b,c);continue}
    const m=split(a,b),o=split(b,c),q=split(c,a)
    trim(a,m,q);trim(m,b,o);trim(q,o,c);trim(m,o,q)
  }
  const out=[],tri=[],gap=[],bands=[0,0],report={fit:fit.slice(0,2)}
  function vert(v,coord,norm,code){
    if(!v.skin){
      const weights=[...v.w.entries()].sort((a,b)=>b[1]-a[1]).slice(0,4)
      const ids=[0,0,0,0],w=[0,0,0,0],sum=weights.reduce((s,q)=>s+q[1],0)
      weights.forEach(([id,a],i)=>{ids[i]=id;w[i]=Math.round(255*a/sum)})
      w[0]+=255-w.reduce((s,q)=>s+q,0)
      if(w.some(q=>q<0||q>255))throw Error('cloth weights')
      v.skin=[...ids,...w]
    }
    out.push([...coord,...norm,code,Math.max(0,Math.min(1,v.d[0]*2)),...v.skin])
    return out.length-1
  }
  const thickness=.0026
  for(const v of pts){
    const [x,y,z]=v.a,[d,waist]=v.d,a=Math.abs(x)
    const inside=1-sm(.034,.091,a),side=sm(.11,.18,a)
    const heel=bell(d/.032),top=bell(waist/.017)
    const drape=.0011*side*Math.sin(101*z+42*y+3.4*Math.sin(y*17))*sm(.03,.065,waist)
    const lift=.0029+.0010*sm(.01,.08,waist)
    const radius=(lift+drape+heel*(.0036+side*.003))*(1-.75*inside)-.0006*top
    const inner=Math.max(.0010,radius)
    if(d<1e-5 && a>.07)gap.push(inner*1000)
    const outward=unit([v.b[0]*(1-.64*inside),v.b[1]*.92,v.b[2]])
    v.outer=vert(v,add(v.a,outward,inner+thickness),v.b,-12)
    v.inner=vert(v,add(v.a,outward,inner),v.b.map(n=>-n),-13)
    v.axis=outward
    v.gap=inner
  }
  const seam=[new Map(),new Map()]
  for(const [i,j,k] of faces){
    const a=pts[i],b=pts[j],c=pts[k]
    tri.push(a.outer,b.outer,c.outer,c.inner,b.inner,a.inner)
  }
  for(const [i,j] of borders.values()){
    const a=pts[i],b=pts[j],k=a.d[0]+b.d[0]<.006?0:1
    if(Math.abs(a.d[k])+Math.abs(b.d[k])>.0001)throw Error('Open garment '+[a.a,b.a,a.d,b.d])
    seam[k].set(i,j);bands[k]++
    const tangent=unit(sub(b.a,a.a))
    const facing=unit(cross(tangent,a.axis.map((v,h)=>v+b.axis[h])))
    function hem(v){
      const normal=k===0?facing:unit(add(facing,[0,1,0],.25))
      const at=t=>add(v.a,v.axis,v.gap+thickness*t)
      return [vert(v,at(1),normal,k===0?-14:-15),vert(v,at(0),normal,k===0?-14:-15)]
    }
    const [ai,aj]=hem(a),[bi,bj]=hem(b)
    tri.push(ai,aj,bj,ai,bj,bi)
  }
  report.rings=seam.map(edges=>{
    const paths=[]
    while(edges.size){
      let [first]=edges.keys(),i=first,count=0
      do{const j=edges.get(i);if(j==null)throw Error('Broken edge');edges.delete(i);i=j;count++}while(i!==first)
      paths.push(count)
    }
    return paths
  })
  gap.sort((a,b)=>a-b)
  report.gapMM=[0,.5,1].map(t=>+gap[Math.floor(t*(gap.length-1))].toFixed(2))
  report.points=out.length;report.triangles=tri.length/3;report.rimMM=1000*thickness
  if(!out.every(row=>row.every(Number.isFinite)))throw Error('Bad seam')
  if(report.rings[0].length!==2||report.rings[1].length!==1)throw Error('Missing leg or waist loop')
  return {out,tri,report, edge:pts.filter(q=>q.d[0]===0).map(q=>[q.inner,[...q.ref]])}
}
