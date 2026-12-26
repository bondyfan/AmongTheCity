// Orthographic clipping in the pane plane. Keep the two edge distances
// through every split, so no diagonal of the body mesh becomes a crack.
function clip(poly,distance) {
  const out=[];
  if(!poly.length) return out;
  let a=poly.at(-1), da=distance(a);
  for(const b of poly) {
    const db=distance(b);
    if(da*db<0) out.push(a.map((x,k)=>x+(b[k]-x)*da/(da-db)));
    if(db>=0) out.push(b);
    a=b; da=db;
  }
  return out;
}

const area=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);

// Recover the drawing coordinates used by carbody.drape before bending the
// hull. The top of side glass often narrows down to a single vertex. Equal
// UV steps along that row would squeeze the entire top edge into one point.
export function drawing({poly,rows,stride,first}) {
  const ys=poly.map(p=>p[1]), lo=Math.min(...ys), hi=Math.max(...ys);
  const extents=rows.map(t=>{
    const y=lo+t*(hi-lo);
    let left=Infinity, right=-Infinity;
    for(let i=0;i<poly.length;i++) {
      const [x0,y0]=poly[i], [x1,y1]=poly[(i+1)%poly.length];
      if(y<Math.min(y0,y1)-2e-5 || y>Math.max(y0,y1)+2e-5) continue;
      const x=Math.abs(y1-y0)<2e-5 ? x0 : x0+(x1-x0)*Math.max(0,Math.min(1,(y-y0)/(y1-y0)));
      left=Math.min(left,x);
      right=Math.max(right,x);
    }
    return [left,right,y];
  });
  return i=>{
    const [l,r,y]=extents[Math.floor((i-first)/stride)];
    return [l+(r-l)*((i-first)%stride)/(stride-1),y];
  };
}

// A patch has a fixed diagonal per cell, including after a cut has removed
// its original indices. Project a fracture onto just these triangles.
export function projector({first,stride,rows,position,normal},project) {
  const corners=Array.from({length:rows.length*stride},(_,i)=>project(i+first));
  const triangles=[];
  function add(i,j,k) {
    const a=corners[i], b=corners[j], c=corners[k], d=area(a,b,c);
    if(Math.abs(d)<1e-10) return;
    triangles.push({
      left:Math.min(a[0],b[0],c[0]),right:Math.max(a[0],b[0],c[0]),
      low:Math.min(a[1],b[1],c[1]),high:Math.max(a[1],b[1],c[1]),
      u:p=>area(b,c,p)/d,v:p=>area(c,a,p)/d,w:p=>area(a,b,p)/d,
      i:first+i,j:first+j,k:first+k,
    });
  }
  for(let i=0;i<corners.length-stride;i++) if((i+1)%stride) {
    add(i,i+1,i+stride+1);
    add(i,i+stride+1,i+stride);
  }
  return (poly,out,facet)=>{
    const [a,b,c]=poly;
    const left=Math.min(a[0],b[0],c[0]),right=Math.max(a[0],b[0],c[0]);
    const low=Math.min(a[1],b[1],c[1]),high=Math.max(a[1],b[1],c[1]);
    for(const t of triangles) {
      if(t.right<=left || t.left>=right || t.high<=low || t.low>=high) continue;
      const part=clip(clip(clip(poly,t.u),t.v),t.w);
      if(part.length<3) continue;
      const start=out.pos.length/3;
      for(const q of part) {
        const a=t.u(q), b=t.v(q), c=t.w(q);
        for(let l=0;l<3;l++) {
          const n=a*normal.getComponent(t.i,l)+b*normal.getComponent(t.j,l)+c*normal.getComponent(t.k,l);
          const p=a*position.getComponent(t.i,l)+b*position.getComponent(t.j,l)+c*position.getComponent(t.k,l);
          out.pos.push(facet?p:p+.0015*n);
          if(facet) out.normal.push(n);
        }
        if(facet) {
          out.edges.push(q[2],q[3]);
          out.finish.push(facet);
        }
      }
      for(let j=2;j<part.length;j++) out.indices.push(start,start+j-1,start+j);
    }
  };
}
