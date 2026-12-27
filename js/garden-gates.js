// A pair of tracked, folding leaves. The ends stay on the property line.
// Each intermediate hinge folds into the yard, clear of the pavement.
import { Mesh } from 'three';
import { Batch, paint, pos } from './brozanska-ultra/gardens/geometry.js';
import { distance } from './garden-parcel.js';

const iron=paint(0x282e30), zinc=paint(0x8c9391), brass=paint(0xc5a16b);
const pitch=.054;

function leaf(batch,gate,side,style,origin) {
  const {a,b,count,length,bottom}=gate;
  const post=side===1?a:b;
  const first=batch.indices.length, panels=[];
  const enamel=paint(style.infill,.91);
  for (let i=0;i<count;i++) {
    const start=batch.positions.length/3, end=i===count-1;
    const at=(u,h,v=0)=>pos(u,h,v);
    function rail(y,w,h,color) {
      batch.beam(at(.002,y),at(length-.002,y),w,h,color);
    }
    const high=style.high-.03;
    rail(high-.035,.043,.066,enamel);
    rail(bottom+.052,.042,.104,enamel);
    const n=Math.max(2,Math.ceil(length/.135));
    for (let j=0;j<=n;j++) {
      const w=j===0||j===n ? .022 : .018;
      const u=.012+(length-.024)*j/n;
      batch.box(at(u,(bottom+high)*.5),w,high-bottom,.026,j===0||j===n?iron:enamel);
    }
    if (style.detail) {
      for (const h of [bottom+.155,high-.12])
        batch.rod(at(0,h-.039),at(0,h+.039),.019,.019,zinc,6,true);
      if (end) {
        batch.box(at(length-.051,.82),.098,.177,.045,iron);
        if (side===1) batch.beam(at(length-.18,.853),at(length-.048,.853),.105,.024,brass);
        else batch.box(at(length-.05,.811,-.026),.019,.032,.009,zinc);
      }
    }
    // Keep rest coordinates for rigid rotations. No cumulative transforms,
    // new geometries or resampling the terrain per animation frame.
    panels.push({start,xyz:new Float32Array(batch.positions.slice(start*3)),norm:new Float32Array(batch.normals.slice(start*3)),
      a:{},b:{},kind:'gate'});
  }
  return {a:post,b:panels.at(-1).b,kind:'gate',side,panels,origin,
    spans:[{start:first,end:batch.indices.length}]};
}

export function gateMesh(plan,style,material) {
  const batch=new Batch(),gates=[];
  for (const opening of plan.openings) {
    const {a,b}=opening, span=distance(a,b);
    const ux=(b.x-a.x)/span,uz=(b.z-a.z)/span;
    const count=Math.max(2,2*Math.ceil((span/2-.116)/.99));
    const gate={a,b,ux,uz,span,kind:opening.kind,count,length:(span/2-.116)/count,
      bottom:opening.front && plan.path.length && opening.kind!=='drive' ? .125 : .074,
      x:(a.x+b.x)*.5,z:(a.z+b.z)*.5,y:(a.y+b.y)*.5,travel:0,hold:0};
    gate.leaves=[1,-1].map(side=>leaf(batch,gate,side,style,plan.door));
    gates.push(gate);
  }
  const geometry=batch.finish();
  geometry.deleteAttribute('uv');
  const mesh=new Mesh(geometry,material);
  mesh.name='garden:gates';
  mesh.castShadow=style.detail;
  mesh.receiveShadow=true;
  mesh.matrixAutoUpdate=false;
  for (const gate of gates) {
    for (const part of gate.leaves) part.spans[0].mesh=mesh;
    foldGate(gate,0);
  }
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius+=.55;
  return {mesh,gates};
}

export function foldGate(gate,travel) {
  const {ux,uz,span,length,count}=gate;
  gate.travel=travel;
  // Ease the hinges at both stops. Alternating links retain their length.
  const angle=Math.acos(pitch/length)*travel*(2-travel);
  const c=Math.cos(angle),s=Math.sin(angle);
  for (const part of gate.leaves) {
    const {a,side,origin}=part;
    const {position,normal}=part.spans[0].mesh.geometry.attributes;
    const grade=(gate.b.y-gate.a.y)/span;
    for (let i=0;i<count;i++) {
      const {start,xyz,norm,a:p,b:q}=part.panels[i];
      const sin=i%2?-s:s;
      const dx=ux*side*c+uz*sin,dz=uz*side*c-ux*sin;
      const u=side*(.11+i*c*length),v=i%2?s*length:0;
      p.x=a.x+ux*u+uz*v; p.z=a.z+uz*u-ux*v; p.y=a.y+u*grade;
      q.x=p.x+length*dx; q.z=p.z+length*dz; q.y=p.y+length*c*side*grade;
      for (let j=0,k=start;j<xyz.length;j+=3,k++) {
        position.setXYZ(k,p.x-origin.x+xyz[j]*dx-xyz[j+2]*dz,
          p.y+xyz[j+1]+xyz[j]*c*side*grade,p.z-origin.z+xyz[j]*dz+xyz[j+2]*dx);
        normal.setXYZ(k,norm[j]*dx-norm[j+2]*dz,norm[j+1],norm[j]*dz+norm[j+2]*dx);
      }
    }
    position.needsUpdate=normal.needsUpdate=true;
  }
}
