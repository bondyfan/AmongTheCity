import { BoxGeometry, Color, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { Soup } from '../carbody.js';
import { carShape } from '../vehicles.js';
import { changeTie, recoverKits } from './cargo-kits.js';
import { rig } from './cargo-space.js';
import { RANGER_HOOKS } from '../ranger-bed.js';
import { RANGER_RAIL } from '../ranger.js';

const material=new MeshStandardMaterial({vertexColors:true,roughness:.7});
const paint=hex=>({c:new Color(hex).toArray(),r:.7,m:0});
const orange=paint(0xff6008), seam=paint(0xffb629), metal=paint(0xd7d9de), dark=paint(0x262b31);
const beltWidth=.054;

function box(s,mat,x,y,z,w,h,d,angle=0) {
  s.add(new BoxGeometry(w,h,d).rotateZ(angle).translate(x,y,z),mat);
}

function strap(s,a,b,z) {
  const x=(a.x+b.x)*.5, y=(a.y+b.y)*.5;
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),angle=Math.atan2(dy,dx);
  if (len<.0001) return;
  box(s,orange,x,y,z,len+.007,.012,beltWidth,angle);
  for(const side of [-1,1]) box(s,seam,x,y,z+side*.021,len+.007,.014,.003,angle);
}

// Include both edges of the webbing and any intervening peaks. A single
// section through the middle clips sloping shoulders and folded knees.
function path(mesh,points,z,hooks,halfWidth) {
  const chain=[...hooks], indices=mesh.geometry.index;
  const vertex=i=>points[indices?indices.getX(i):i];
  const count=indices?.count ?? points.length;
  const edges=halfWidth ? [z-halfWidth,z+halfWidth] : [z];
  function include(x,y) {
    // At steep tangencies the thickness of the webbing lies across X.
    const pad=halfWidth ? .01 : 0;
    if(x-pad<=hooks[0].x || x+pad>=hooks[1].x) return;
    chain.push({x:x-pad,y:y+.012});
    if(pad) chain.push({x:x+pad,y:y+.012});
  }
  if(halfWidth) for(const p of points) if(Math.abs(p.z-z)<halfWidth) include(p.x,p.y);
  for(let i=0;i<count;i+=3) for(let j=0;j<3;j++) {
    const a=vertex(i+j),b=vertex(i+(j+1)%3);
    for(const edge of edges) {
      if ((a.z<edge)===(b.z<edge)) continue;
      const t=(edge-a.z)/(b.z-a.z);
      include(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
    }
  }
  chain.sort((a,b)=>a.x-b.x);
  const hull=[];
  for(const p of chain) {
    while(hull.length>=2) {
      const a=hull.at(-2),b=hull.at(-1);
      if ((b.x-a.x)*(p.y-a.y)<(b.y-a.y)*(p.x-a.x)) break;
      hull.pop();
    }
    hull.push(p);
  }
  return hull;
}

function belts(car,e) {
  const {root}=e.animal, skin=rig(e.animal), s=new Soup(true);
  root.updateMatrixWorld(true);
  const points=Array.from({length:skin.geometry.attributes.position.count},(_,i)=>
    skin.getVertexPosition(i,new Vector3()).applyMatrix4(root.matrix));
  const {S}=carShape(car.kind);
  const rib=root.children[0].position.clone().applyMatrix4(root.matrix);
  const stag=e.space.zone==='roof' && e.animal.species==='stag';
  const dz=Math.min((stag ? .20 : .325)*e.animal.scale,e.d*.19,(e.space.back-e.space.front)*.26);
  const anchors=e.overGate ? RANGER_HOOKS : [-1,1].map(n=>({
    z:Math.max(e.space.front+.045,Math.min(e.space.back-.045,rib.z+n*dz)),
  }));
  for(const anchor of anchors) {
    const {z}=anchor;
    const hooks=[-1,1].map(side=>{
      if(e.overGate) return {x:side*anchor.x,y:anchor.y};
      const rail=car.kind==='ranger' ? RANGER_RAIL : null;
      const x=side*(rail ? rail.x : S.edgeAt(z,9)[0]-.024);
      const y=rail ? rail.y+rail.height/2 : S.topAt(z,x);
      if(rail) {
        // A saddle clamped around the rail, clear of the panel below.
        box(s,dark,x,y+.012,z,rail.width+.024,.024,.105);
        box(s,dark,x,y-rail.height-.005,z,rail.width+.024,.01,.105);
        for(const n of [-1,1]) box(s,metal,x+n*(rail.width/2+.005),rail.y,z,.01,rail.height+.012,.082);
      } else {
        box(s,dark,x,y+.012,z,.088,.037,.139);
        box(s,metal,x+side*.035,y-.023,z,.023,.091,.092,side*.18);
      }
      for(const i of [-1,1]) box(s,metal,x,y+.042,z+.036*i,.014,.037,.014);
      box(s,metal,x,y+.064,z,.016,.014,.084);
      return {x,y:y+.055};
    });
    const line=path(skin,points,z,hooks,stag ? beltWidth/2 : 0);
    for(let i=1;i<line.length;i++) strap(s,line[i-1],line[i],z);
    for(const side of [-1,1]) {
      const a=side<0?line[0]:line.at(-1), b=side<0?line[1]:line.at(-2);
      const angle=Math.atan2(b.y-a.y,b.x-a.x);
      const x=a.x+.081*Math.cos(angle), y=a.y+.081*Math.sin(angle);
      box(s,dark,x,y,z,.097,.022,.079,angle);
      box(s,metal,x,y,z,.059,.03,.067,angle);
      box(s,orange,x,y,z,.028,.032,.048,angle);
    }
  }
  const mesh=new Mesh(s.build(),material);
  mesh.name='cargo-tie-downs';
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}

export function secure(e,car,bag) {
  if(e.bag || !bag) return false;
  const mesh=belts(car,e);
  if (!changeTie(bag,true)) {
    mesh.geometry.dispose();
    return false;
  }
  recoverKits(bag);
  e.bag=bag;
  e.key=bag.key;
  e.store=bag.store;
  e.belts=mesh;
  e.slide=null;
  car.mesh.userData.body.add(mesh);
  return true;
}

export function releaseKit(e) {
  if(!e.bag || e.key!==e.bag.key || e.store!==e.bag.store || !changeTie(e.bag,false)) return false;
  removeBelts(e);
  return true;
}

export function removeBelts(e) {
  e.belts.removeFromParent();
  e.belts.geometry.dispose();
  e.belts=e.bag=e.store=null;
}
