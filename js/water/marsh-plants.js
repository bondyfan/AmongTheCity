import * as T from 'three';
import { ease, jitter } from './brook.js';
import { BLOCK } from './marsh-mask.js';
import { mottling } from './marsh-ground.js';

// Sample in metres, not per ring or displayed LOD. Reed stands have
// windward gaps, lower sedges occupy the band just above the waterline.
export function* marshSites(sites,marsh,blocks,cx,cz,preset,grass,winter) {
  const density=({ultra:1,high:.67,medium:.36,low:.18})[preset]??.36;
  const radius=20+27*density;
  for(const block of blocks) {
    for(let j=block.z;j<block.z+BLOCK;j++) {
      if(j%3===0) yield;
      for(let i=block.x;i<block.x+BLOCK;i++) {
        const rand=s=>jitter(i,j,s);
        if(rand(1)>density) continue;
        const x=i+.12+.76*rand(2),z=j+.12+.76*rand(3);
        if((x-cx)**2+(z-cz)**2>radius*radius) continue;
        const q=block.at(x,z);
        if(!q || q.growth<.08) continue;
        const stand=mottling(x*.13,z*.16,156), clump=mottling(x*.56,z*.45,157);
        const cover=ease((stand*.69+clump*.31-.38)*4.6);
        if(grass && rand(5)<q.growth*(.14+.77*cover)*(1-ease((q.depth-.08)*6))) {
          const tall=q.mud && rand(6)<cover*.92;
          const kind=tall?(mottling(x*.16,z*.14,164)+.21*rand(7)>.61?'cattail':'reed'):
            !q.mud && rand(9)<.09?'herb':rand(10)<.12?'straw':'sedge';
          sites.push({kind,x,y:q.y,z,h:(.5+.47*rand(12))*(.8+.35*cover),
            yaw:rand(13)*6.283,tone:rand(14)});
        }
        if(winter || q.depth<.034 || (x-cx)**2+(z-cz)**2>31**2) continue;
        // A broad slick fragments into little groups of daughter plants.
        // Match the local water plane and check the whole footprint.
        const slick=mottling(x*.245,z*.187,183)*.66+.22*clump+.12*cover;
        if(slick<.425 || rand(16)>ease((slick-.39)*4.9)) continue;
        const leaf=rand(17)<.115 && q.depth>.068;
        const h=leaf?.64+.43*rand(20):.61+.84*rand(20);
        const r=h*(leaf?.29:.48);
        let clear=true;
        for(const [u,v] of [[r,0],[-r,0],[0,r],[0,-r]]) {
          const p=marsh.at(x+u,z+v);
          if(!p || p.depth<.009 || Math.abs(q.water+q.sx*u+q.sz*v-p.water)>.026) {clear=false;break;}
        }
        if(clear) sites.push({kind:leaf?'pad':'duckweed',x,y:q.water,z,h,
          yaw:rand(22)*6.283,tone:rand(23),sx:q.sx,sz:q.sz});
      }
    }
  }
}

export const floatingLeaf=kind=>kind==='duckweed'||kind==='pad';

// A small group of notched pads. Slightly upturned rims and pale radial
// ribs take a separate highlight from the still water between the leaves.
export function padGeometry() {
  const p=[],color=[],ix=[];
  for(const [x,z,r,a] of [[.06,-.045,.125,.4],[-.12,.08,.102,2.4],[.12,.15,.065,4.1]]) {
    const mid=p.length/3;
    p.push(x,0,z);color.push(.178,.255,.039);
    for(let i=0;i<=24;i++) {
      const t=a+.244*i,c=Math.cos(t),s=Math.sin(t);
      const rib=i%3===0,green=.75+.21*jitter(i,3);
      for(const f of [.71,1]) {
        p.push(x+f*r*c,(rib?.002:0)+f*f*(.005+.004*s),z+f*r*s*.91);
        const k=(rib?1.32:1)*green;
        color.push(.119*k,.27*k,.035*k);
      }
      const k=p.length/3-2;
      if(i) ix.push(mid,k,k-2,k-2,k,k+1,k-2,k+1,k-1);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(color,3));
  g.setIndex(ix);g.computeVertexNormals();
  return g;
}
