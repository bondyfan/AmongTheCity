import * as T from 'three';
import { decal } from '../airframes/parts.js';
import { glazing } from '../glass-fragments.js';

export const red=0xff291c, white=0xf5f6f1, lime=0xe0ff08, black=0x141920;
export const rubber=0x202228, steel=0x87929b, alloy=0xd3dbdf, dark=0x343e47, amber=0xff870c;

// Round the corners in plan. Section rows give height, half-width, front,
// rear and radius. Varying the rows also forms the rolled edges of the roof.
export function shell(p,c,rows) {
  function edge(i,j) {
    const [y,w,f,b,r]=rows[j], k=Math.floor(i%20/5);
    const a=(k+(i%5)/4)*Math.PI/2;
    return [(k===0||k===3?w-r:r-w)+r*Math.cos(a),y,(k<2?b-r:f+r)+r*Math.sin(a)];
  }
  p.patch(c,20,rows.length-1,(_,v,i,j)=>edge(i,j),true);
  for (const j of [0,rows.length-1]) {
    const [y,,f,b]=rows[j];
    p.patch(c,20,1,(_,v,i)=>v?edge(i,j):[0,y,(f+b)/2],!j);
  }
}

// Front fascia swept through horizontal left/right limits and depth.
export function panel(p,c,rows,side=1) {
  p.patch(c,1,rows.length-1,(u,v,i,j)=>{
    const [y,l,r,z]=rows[j];
    return [side*(i?r:l),y,z];
  },side>0);
}

export function mount(parent,p,name,finish='body') {
  const mesh=p.mesh(name), g=mesh.geometry;
  if (finish==='glass') {
    mesh.material=glazing.clone();
    mesh.castShadow=false;
  } else if (finish==='lit') {
    mesh.material=new T.MeshBasicMaterial({vertexColors:true});
    mesh.castShadow=false;
  } else {
    mesh.material=new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.1});
    if (finish==='body') {
      // Fixed finish channel in the same WebGPU vehicle pass as road traffic.
      const col=g.attributes.color, pbr=new Float32Array(4*col.count);
      for (let i=0;i<col.count;i++) {
        const r=col.getX(i), b=col.getZ(i), paint=r>.73 && b<.06, metal=b>.21 && r<.78;
        pbr[4*i]=paint ? .24 : metal ? .3 : r<.04 ? .74 : .39;
        pbr[4*i+1]=metal ? .61 : .04;
        pbr[4*i+2]=paint ? 1.26 : metal ? 1.35 : r<.04 ? .34 : .95;
      }
      g.setAttribute('cpbr',new T.BufferAttribute(pbr,4));
      g.setAttribute('cfx',new T.BufferAttribute(new Float32Array(4*col.count),4));
    }
  }
  parent.add(mesh);
  return mesh;
}

export function label(parent,x,y,z,angle,w,h,draw,res=512) {
  const plate=decal(w,h,(ctx,W,H)=>{
    const text=(s,c,size,at=.53,mid=.5,span=.97)=>{
      ctx.fillStyle=c;
      ctx.font='900 '+Math.round(H*size)+'px Arial, sans-serif';
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      ctx.fillText(s,mid*W,at*H,W*span);
    };
    draw(text,ctx,W,H);
  },false,res);
  plate.position.set(x,y,z);
  plate.rotation.y=angle;
  parent.add(plate);
  return plate;
}

export function registration(parent,x,y,z,angle) {
  label(parent,x,y,z,angle,.52,.112,(text,c,W,H)=>{
    c.fillStyle='#f9faf3';
    c.fillRect(0,0,W,H);
    c.fillStyle='#084095';
    c.fillRect(0,0,W*.096,H);
    text('CZ','white',.23,.73,.048,.083);
    for(let i=0;i<10;i++) {
      const t=i*Math.PI/5;
      c.fillStyle='#ffdc36';
      c.fillRect(.048*W+Math.sin(t)*.13*H,.28*H+Math.cos(t)*.13*H,3,3);
    }
    text('2E5  0150','#101317',.88,.55,.548,.87);
    for (const y of [.36,.68]) {
      c.beginPath(); c.arc(.49*W,y*H,H*.083,0,Math.PI*2);
      c.fillStyle=y<.5?'#b82f26':'#56816a'; c.fill();
    }
  });
}
