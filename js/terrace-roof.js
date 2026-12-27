// Deep, attached townhouses share the long walls. Place the ridge across
// the plot, keeping the roof itself within the actual stepped footprint.
import { PIN_U, PIN_V } from './typologycells.js';
import { polygonArea } from './geo.js';

export function planTerrace(f, S, roof) {
  if (!f._pw || f.r !== 'gabled' || roof.shape !== 'gable' || f.rd != null || f.ro ||
      f.i?.length || f.rh || f.rl != null || f._sq || f._lm || f.mappedRoof ||
      f.o.length > 24 || S.fill < .8 || S.short < 5 || S.long > 19) return;
  // Only infer a direction where one family of aligned party walls
  // dominates. Corners and small shared returns give no reliable axis.
  let u = 0, v = 0;
  for (let i=0; i<f.o.length; i++) {
    if (!(f._pw[i]>0)) continue;
    const [x,z]=f.o[i], [a,b]=f.o[(i+1)%f.o.length];
    const len=Math.hypot(a-x,b-z);
    const along=Math.abs((a-x)*S.ux+(b-z)*S.uz);
    if (along>.98*len) u+=len;
    else if (along<.2*len) v+=len;
  }
  if (Math.max(u/S.L,v/S.W)<.68 || Math.min(u/S.L,v/S.W)>.4) return;
  roof.terrace=true;
  roof.swap=(u>v)===(S.L>=S.W);
  roof.ov=0;
  // A low, single attic over the deeper plots. Never infer a second
  // storey of roof from the plot depth.
  roof.rise=Math.min(2.6,(u>v ? S.L : S.W)*.22);
}

// Clip each footprint triangle at the ridge before lifting it. In
// particular a concave façade cannot leave a gable hanging in the air.
export function terraceRoof(sink, f, S, roof, top, tile, wall, tri) {
  if (!tri) return null;
  const faces=tri(f.o,[]);
  const area=faces.reduce((sum,ids)=>sum+Math.abs(polygonArea(ids.map(i=>f.o[i]))),0);
  if (Math.abs(area-S.area)>.001) return null;
  const along=(S.L>=S.W)!==roof.swap;
  const ax=along ? S.ux : S.vx, az=along ? S.uz : S.vz;
  const bx=along ? S.vx : S.ux, bz=along ? S.vz : S.uz;
  const cx=S.cu*S.ux+S.cv*S.vx, cz=S.cu*S.uz+S.cv*S.vz;
  const hw=(along ? S.W : S.L)/2, rise=roof.rise, tan=rise/hw;
  const points=f.o.map(([x,z])=>[x,z,(x-cx)*bx+(z-cz)*bz]);
  const lift=([x,z,d])=>[x,top+Math.max(0,rise-tan*Math.abs(d)),z];
  const split=(a,b)=>{
    const k=a[2]/(a[2]-b[2]);
    return [a[0]+k*(b[0]-a[0]),a[1]+k*(b[1]-a[1]),0];
  };
  for (const ids of faces) for (const sign of [-1,1]) {
    let a=points[ids[2]];
    const poly=[];
    for (const i of ids) {
      const b=points[i];
      if (a[2]*b[2]<0) poly.push(lift(split(a,b)));
      if (sign*b[2]>=0) poly.push(lift(b));
      a=b;
    }
    for (let j=2;j<poly.length;j++)
      sink.triFacing(...poly[0],...poly[j-1],...poly[j],sign*bx*tan,1,sign*bz*tan,...tile);
  }

  // Seal each setback with plaster up to its own line of tiles. The
  // solid party gables remain closed when the neighbour is destroyed.
  sink.pinTo?.(PIN_U,PIN_V);
  const winding=Math.sign(polygonArea(f.o));
  function close(a,b) {
    const p=lift(a), q=lift(b);
    const n=[winding*(b[1]-a[1]),0,winding*(a[0]-b[0])];
    if (q[1]-top>1e-6)
      sink.triFacing(a[0],top,a[1],b[0],top,b[1],...q,...n,...wall);
    if (p[1]-top>1e-6)
      sink.triFacing(a[0],top,a[1],...q,...p,...n,...wall);
  }
  for (let i=0;i<points.length;i++) {
    const a=points[i], b=points[(i+1)%points.length];
    if (a[2]*b[2]<0) {
      const mid=split(a,b);
      close(a,mid);
      close(mid,b);
    } else close(a,b);
  }
  return {ax,az,bx,bz,cx,cz,hw,W2:hw,rise,R2:rise,yE:top,tan};
}
