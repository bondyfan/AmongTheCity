// Octavia IV trims share the dashboard's single pass for roughness, grain
// and backlighting. Dimensions of switchgear and profiles below are in mm.
import * as THREE from 'three';
import { finish, BACKLIT } from './dashboard-finish.js';

export const hide = finish(0x343338,.73);
export const soft = finish(0x424348,.78);
export const recess = finish(0x111217,.81);
export const piano = finish(0x0b0c11,.17);
export const button = finish(0x28282d,.47);
export const satin = finish(0xb9babd,.39,.61);
export const chrome = finish(0xe4e4e6,.24,.68);
export const icon = finish(0xe4ecf1,.44,0,BACKLIT);
export const ice = finish(0x7ad4fc,.32,0,BACKLIT);

// Rounded asymmetric mouldings. Keep the wide faces planar and give the
// perimeter its own indexed vertices for a continuous, rolled highlight.
function mould(points, thickness, corner, bevel) {
  const shape = new THREE.Shape();
  const v = points.map(([x,y])=>new THREE.Vector2(x,y));
  for (let i=0;i<v.length;i++) {
    const p=v[i];
    const end=q=>p.clone().lerp(q,Math.min(.49,corner/p.distanceTo(q)));
    const a=end(v[(i+v.length-1)%v.length]), b=end(v[(i+1)%v.length]);
    if (i===0) shape.moveTo(a.x,a.y);
    else shape.lineTo(a.x,a.y);
    shape.quadraticCurveTo(p.x,p.y,b.x,b.y);
  }
  const contour=shape.getPoints(corner>12 ? 6 : 3);
  if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
  const faces=THREE.ShapeUtils.triangulateShape(contour,[]);
  const n=contour.length, pos=[], ix=[];
  const h=thickness/2, r=Math.min(bevel,h*.94);
  const inward=contour.map((p,i)=>{
    const a=p.clone().sub(contour[(i+n-1)%n]).normalize();
    const b=contour[(i+1)%n].clone().sub(p).normalize();
    return new THREE.Vector2(-a.y-b.y,a.x+b.x).divideScalar(Math.max(.4,1+a.dot(b)));
  });
  const ring=(inset,z)=>{
    const start=pos.length/3;
    for(let i=0;i<n;i++) {
      const p=contour[i], normal=inward[i];
      pos.push(p.x+normal.x*inset,p.y+normal.y*inset,z);
    }
    return start;
  };
  const bottom=ring(0,-h), top=ring(r,h);
  for (const [a,b,c] of faces) ix.push(top+a,top+b,top+c,bottom+c,bottom+b,bottom+a);
  let edge=ring(0,-h);
  for (const [indent,z] of [[0,h-r],[.293*r,h-.293*r],[r,h]]) {
    const next=ring(indent,z);
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      ix.push(edge+i,edge+j,next+i,next+i,edge+j,next+j);
    }
    edge=next;
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setIndex(ix);
  return g;
}

export function fittings(parts) {
  const put=(geo,mat,x=0,y=0,z=0)=>parts.put(geo.scale(.001,.001,.001),mat,x*.001,y*.001,z*.001);
  const plate=(mat,profile,front,depth,corner=4,bevel=1,x=0,y=0)=>
    put(mould(profile,depth,corner,bevel),mat,x,y,front-depth/2);
  const block=(mat,w,h,d,x,y,z,r=0)=>parts.block(mat,w*.001,h*.001,d*.001,x*.001,y*.001,z*.001,r*.001);
  const line=(mat,x,y,x2,y2,z,width=1.5,depth=1.4)=>{
    const g=new THREE.BoxGeometry(Math.hypot(x2-x,y2-y),width,depth);
    put(g.rotateZ(Math.atan2(y2-y,x2-x)),mat,(x+x2)/2,(y+y2)/2,z);
  };
  const disc=(mat,x,y,z,r,d,segments=32)=>
    put(new THREE.CylinderGeometry(r,r,d,segments).rotateX(Math.PI/2),mat,x,y,z);
  const ring=(mat,x,y,z,r,tube,segments=32)=>put(new THREE.TorusGeometry(r,tube,7,segments),mat,x,y,z);
  return {put,block,plate,line,disc,ring};
}

export function frame(parts,x,y,z,tilt=0) {
  return parts.inFrame(new THREE.Matrix4().makeRotationX(-tilt).setPosition(x,y,z));
}
