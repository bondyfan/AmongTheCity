// Axial sections in metres. The intake curls continuously into a real dark
// duct, with a second outlet and a hot core behind the bypass flow.
import * as THREE from 'three';
import { AIRLINER as A } from './airliner-layout.js';
import { PAINT, boxAt } from './airliner-geom.js';
import { COAT } from './airliner-finish.js';

const FRONT = A.engineZ - A.nacelleLength / 2;

function lathe(profile, n = 40) {
  return new THREE.LatheGeometry(profile.map(([z,r]) => new THREE.Vector2(r,z)),n)
    .rotateX(Math.PI/2);
}

export function addEngine(body, side) {
  const x = side*A.engineX, y = A.engineY, r = A.nacelleDiameter/2;
  const ring = (profile, color, coat) =>
    body.part(lathe(profile).translate(x,y,FRONT),color,coat);

  ring([[.25,1.08],[.45,r-.016],[.72,r],[1.35,r],[2.43,r-.04],
    [2.91,r-.117],[3.32,.90],[3.54,.797]], PAINT.white, COAT.cowling);
  ring([[.18,.949],[.078,.962],[.015,.989],[0,1.012],[.015,1.04],[.053,1.063],
    [.122,1.076],[.25,1.08]], 0x9ba5ae, COAT.metal);
  ring([[.92,.856],[.57,.856],[.38,.895],[.18,.949]],0x303743,COAT.matte);
  body.part(new THREE.CircleGeometry(.857,40).rotateY(Math.PI).translate(x,y,FRONT+.92),0x06090f,COAT.matte);
  ring([[3.54,.797],[3.60,.765],[3.60,.72]],0x75808f,COAT.metal);
  ring([[3.60,.72],[3.27,.68],[3.27,.0]],0x101722,COAT.matte);
  ring([[3.27,.56],[3.61,.53],[3.94,.436],[4.02,.405]],0x535360,COAT.metal);
  ring([[4.02,.405],[4.02,.324],[3.72,.27],[3.72,0]],0x10131e,COAT.matte);
  ring([[3.72,.21],[4.14,.18],[4.42,.066],[4.45,0]],0x434149,COAT.metal);
}

// Swept blades twist from root to tip. Preserve the 856 mm clearance radius.
export function fanGeometry(bag) {
  const blades = 22;
  for (let i=0; i<blades; i++) {
    const pos = [], angle = i*2*Math.PI/blades;
    for (let j=0; j<=4; j++) for (const edge of [0,1]) {
      const t = j/4, a = angle + .42*t*t + edge*(.34-.066*t);
      const r = .165+.684*t;
      pos.push(r*Math.cos(a),r*Math.sin(a),.12*t*t - edge*(.105-.06*t));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    const indices = [];
    for (let j=0; j<8; j+=2) indices.push(j,j+1,j+2,j+2,j+1,j+3);
    g.setIndex(indices);
    g.computeVertexNormals();
    bag.add(g,0x444955);
  }
  bag.add(lathe([[-.40,0],[-.385,.057],[-.32,.115],[-.18,.167],[-.06,.185],[.15,.187]],24),0x141920);
  // A broken white spiral lets a passenger see the fan spin at idle.
  const path=[];
  for(let i=0;i<20;i++) {
    const t=i/19, a=t*7.6, r=.025+t*.119;
    path.push(new THREE.Vector3(Math.cos(a)*r,Math.sin(a)*r,-.406+6.6*r*r));
  }
  bag.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path),24,.014,5),PAINT.white);
  return bag;
}

export function fanPosition(side) {
  return {x:side*A.engineX, y:A.engineY, z:FRONT+.61};
}

// One retractable batch. The tyres have radiused shoulders, dark brake
// stacks, alloy wheel faces and deep axle caps. Each oleo reaches its bay.
export function addGear(bag, legs) {
  function ram(from, to, radius, color=PAINT.strut) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const mid = a.clone().lerp(b,.5);
    const g = new THREE.CylinderGeometry(radius,radius,a.distanceTo(b),10);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0,1,0),b.sub(a).normalize()));
    bag.part(g.translate(mid.x,mid.y,mid.z),color,COAT.metal);
  }
  for(const leg of [-1,0,1]) {
    const start = bag.vertexCount;
    const x = leg*A.mainGearX, z = leg ? 0 : A.noseGearZ;
    const r = leg ? A.wheelRadius : .397, w = leg ? .36 : .263, top = leg ? 3.09 : 1.52;
    ram([x,r,z],[x,top,z],.086);
    ram([x,r+.49,z],[x,top,z],.126,0x767e89);
    ram([x-.36,r,z],[x+.36,r,z],.094);
    ram([x,r+.12,z],[x,r+.33,z+.24],.042);
    ram([x,r+.33,z+.24],[x,r+.6,z],.041);
    if(leg) {
      ram([x,r+.75,z],[x-leg*1.98,2.38,z+.3],.082);
      ram([x,r+.74,z],[x,2.73,z+1.1],.071);
      bag.add(boxAt(x+leg*.19,2.35,z+.14,.056,1.18,.63),0xbfc6d1);
    } else {
      ram([x,.88,z],[x,1.51,z+.85],.053);
      for(const sign of [-1,1]) {
        bag.add(boxAt(sign*.31,1.32,z+.02,.05,.38,.97),PAINT.white);
        bag.part(new THREE.CylinderGeometry(.098,.112,.13,12).rotateX(-Math.PI/2)
          .translate(sign*.123,.946,z-.137),0xbfc4c9,COAT.metal);
      }
    }
    for (const side of [-1,1]) {
      const cx=x+side*(w*.5+.082);
      const wheel = (profile,col,coat) => {
        const g=lathe(profile.map(([a,b])=>[a*w,b*r]),24)
          .rotateY(side*Math.PI/2).translate(cx,r,z);
        bag.part(g,col,coat);
      };
      wheel([[-.42,0],[-.51,.59],[-.5,.80],[-.39,.947],[-.24,1],[.24,1],[.39,.947],
        [.5,.8],[.51,.58],[.45,.52]],0x252731,COAT.matte);
      wheel([[.45,.52],[.465,.485],[.34,.42],[.34,0]],0x949eab,COAT.enamel);
      wheel([[.35,.375],[.35,0]],0x272c36,COAT.matte);
      for(let i=0;i<8;i++) {
        const a=i*Math.PI/4;
        bag.add(new THREE.CylinderGeometry(.019,.019,.04,6).rotateZ(Math.PI/2)
          .translate(cx+side*w*.356,r+Math.cos(a)*r*.31,z+Math.sin(a)*r*.31),0x9ca5b1);
      }
      wheel([[.35,.245],[.485,.197],[.485,0]],0x656b74,COAT.enamel);
    }
    legs.push({leg,start,end:bag.vertexCount,x,z,top});
  }
  return bag;
}

// The main legs fold inboard, the nose leg forward. Only rewrite the
// existing draw's vertices while gear is actually in transit.
export function foldGear(geometry, legs) {
  const {position, normal} = geometry.attributes;
  const rest = position.array.slice(), dirs = normal.array.slice();
  return k => {
    const a = k*Math.PI*.5, c = Math.cos(a), s = Math.sin(a);
    for (const {leg,start,end,x,z,top} of legs) {
      for (let i=start; i<end; i++) {
        const j=3*i;
        const dx=rest[j]-x, dy=rest[j+1]-top, dz=rest[j+2]-z;
        const u=dirs[j], v=dirs[j+1], w=dirs[j+2];
        if(leg) {
          position.setXYZ(i,x+dx*c+leg*dy*s,top+dy*c-leg*dx*s,z+dz);
          normal.setXYZ(i,u*c+leg*v*s,v*c-leg*u*s,w);
        } else {
          position.setXYZ(i,dx,top+dy*c-dz*s+.29*k,z+dz*c+dy*s);
          normal.setXYZ(i,u,v*c-w*s,w*c+v*s);
        }
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  };
}
