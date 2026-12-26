import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial } from '../libs/three.module.js';
import { hash32, rng } from './seeded.js';
import { drawing, projector } from './pane-projection.js';

// WebGPU material 29. Only the broken pieces have a positive finish and
// distances to two cut edges. A whole pane has neither attribute.
export const glazing = new MeshStandardMaterial({
  name:'Cabin glazing', transparent:true, depthWrite:false, side:DoubleSide, color:0x182028, roughness:.09
});

// Lay clusters along the actual gasket. The edge can run in either direction
// on a raked door or windscreen. Leave gaps between runs of smaller chips.
function wedges(poly,seed,spacing,emit) {
  const pick=rng(hash32(seed));
  const x=poly.map(q=>q[0]), y=poly.map(q=>q[1]);
  const depth=Math.min(Math.max(...x)-Math.min(...x),Math.max(...y)-Math.min(...y));
  if(!(depth>0)) return;
  const sign=Math.sign(poly.reduce((s,[u,v],i)=>{
    const [a,b]=poly[(i+1)%poly.length];
    return s+u*b-v*a;
  },0));
  for(let i=0;i<poly.length;i++) {
    const [x,y]=poly[i], [u,v]=poly[(i+1)%poly.length];
    const length=Math.hypot(u-x,v-y);
    if(length<.01) continue;
    const dx=(u-x)/length, dy=(v-y)/length;
    const step=Math.max(length/32,Math.min(spacing,depth*.23));
    const point=(s,t,a,b)=>[x+dx*s-sign*dy*t,y+dy*s+sign*dx*t,a,b];
    let s=0;
    while(s<length-.002) {
      const span=Math.min(length-s,step*(.38+pick()*1.14));
      const height=Math.min(.215*depth,step*(.15+1.18*pick()**2));
      const n=1+Math.floor(pick()*3);
      let a=s;
      for(let j=0;j<n;j++) {
        const b=s+span*(j+1)/n;
        const tip=a+(.06+.88*pick())*(b-a);
        const h=height*(j===0 ? 1 : .15+.87*pick());
        const facet=1+pick();
        // One sloping shoulder, a broken tip and a clear cut down to
        // the seal. The short inner fracture catches less light.
        const lean=pick()>.5 ? a : b, other=lean===a?b:a;
        const shoulder=lean+(tip-lean)*(.05+.58*pick());
        const rise=h*(.34+.5*pick());
        const d=Math.abs((tip-other)*rise-(shoulder-other)*h);
        if(h>.014 && span>.028 && rise/h>(shoulder-lean)/(tip-lean)) {
          emit([point(lean,0,0,.1),point(shoulder,rise,0,.1),
            point(other,0,Math.abs(lean-other)*rise/Math.hypot(shoulder-lean,rise),.1)],facet);
          emit([point(shoulder,rise,0,d/Math.hypot(tip-other,h)),
            point(tip,h,0,0),point(other,0,d/Math.hypot(tip-shoulder,h-rise),0)],1+.8*(facet-1)+.2*pick());
        } else {
          const d=(b-a)*h;
          emit([point(a,0,0,d/Math.hypot(b-tip,h)),point(b,0,d/Math.hypot(tip-a,h),0),point(tip,h,0,0)],facet);
        }
        a=b;
      }
      s+=span+step*(pick()<.72 ? .016 : .18+pick()*.82);
    }
  }
}

export function fragments(width,height,seed,grid) {
  const out={pos:[],normal:[],edges:[],finish:[],indices:[]};
  const {pos,normal,edges,finish,indices}=out;
  const poly=grid?.poly??[[-width/2,-height/2],[width/2,-height/2],[width/2,height/2],[-width/2,height/2]];
  const drape=grid && projector(grid,drawing(grid));
  // A shop window has a wider frame and is usually seen from farther away.
  wedges(poly,seed,grid ? .091 : .17,(points,facet)=>{
    if(drape) return drape(points,out,facet);
    const start=finish.length;
    for(const [x,y,a,b] of points) {
      pos.push(x,y,0);
      normal.push(0,0,1);
      edges.push(a,b);
      finish.push(facet);
    }
    indices.push(start,start+1,start+2);
  });
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new Float32BufferAttribute(normal,3));
  g.setAttribute('uv',new Float32BufferAttribute(edges,2));
  g.setAttribute('finish',new Float32BufferAttribute(finish,1));
  g.setIndex(indices);
  const mesh=new Mesh(g,glazing);
  mesh.name='Broken glass';
  mesh.renderOrder=7;
  mesh.receiveShadow=true;
  mesh.raycast=()=>{};
  return mesh;
}
