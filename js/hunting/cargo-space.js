import { Box3, Euler, Quaternion, Vector3 } from 'three';
import { fold } from './carry-pose.js';
import { carShape } from '../vehicles.js';
import { RANGER_AERIAL_Z } from '../ranger.js';
import { RANGER_BED, RANGER_GATE_END, RANGER_TUB_HALF_GAP } from '../ranger-bed.js';

export const units = a => a.species === 'stag' || a.species === 'bear' ? 2 : 1;
export const rig = a => a.root.children.find(n => n.isSkinnedMesh);
export const pose = a => rig(a).skeleton.bones.map(b => b.quaternion.clone());
const measured = new WeakMap();

// On the right flank. The muzzle follows the windscreen, with the crown
// turned clear of the shoulder instead of folding the chin into the chest.
function recliningStag(bones) {
  const [body,neck,head,tail]=bones;
  body.rotation.set(-.042,0,-Math.PI/2);
  neck.rotation.set(-1.31,.14,0);
  head.quaternion.multiplyQuaternions(body.quaternion,neck.quaternion).invert()
    .multiply(new Quaternion().setFromEuler(new Euler(-.09,-.09,-1.24,'YXZ')));
  tail.rotation.x=-.22;
  // Stagger the pairs. The lower legs bear weight, the upper knees
  // fold forward and the hooves lie along the belly.
  function leg(i,hip,knee,foot,roll,tuck=0) {
    bones[i].rotation.set(hip,0,roll);
    bones[i+1].rotation.set(knee,0,tuck);
    bones[i+2].rotation.set(foot,0,0);
  }
  leg(6,.04,.74,-1.94,.26);
  leg(9,.38,.48,-1.96,.16);
  leg(12,.35,-.82,1.26,.26);
  leg(15,.21,-.74,1.25,.055,.23);
}

// Measure the actual deformed vertices in the rig's own frame once. Restore
// the carrier exactly, even when the offer is declined or no space is left.
function measure(a, roof) {
  const cache=measured.get(a) ?? {};
  const cached=cache[roof];
  if (cached?.scale === a.scale) return cached;
  const skin = rig(a), bones = skin.skeleton.bones;
  const before = pose(a), origin = bones[0].position.clone();
  try {
    fold(a);
    const [body,neck,head,tail] = bones;
    tail.rotation.x = -.65;
    if (a.species === 'stag' && !roof) {
      // Knees tucked, chin beside the forelegs, crown turned lengthwise.
      body.rotation.set(.12,0,0);
      neck.rotation.set(-1.86,.19,.245);
      head.rotation.set(1.70,-1.167,-1.184);
    } else if (a.species === 'stag') {
      recliningStag(bones);
    } else {
      body.rotation.set(0,0,-Math.PI/2);
      neck.rotation.set(a.species==='roe' ? -1.78 : -.95,0,0);
      if (a.species==='roe') head.rotation.set(1.16,0,1.51);
      else head.rotation.set(-.35,0,0);
    }
    a.root.updateMatrixWorld(true);
    const box = new Box3(), v = new Vector3(), underside=new Map();
    const support=roof && a.species==='stag' ? new Box3() : null;
    for(let i=0;i<skin.geometry.attributes.position.count;i++) {
      box.expandByPoint(skin.getVertexPosition(i,v).multiplyScalar(a.scale));
      if(support) {
        // Centre the weight between the rails independently of the rack.
        const id=skin.geometry.attributes.skinIndex.getX(i);
        if(id===0 || id>=6) support.expandByPoint(v);
      }
      if(roof && v.y<body.position.y*a.scale) {
        const key=Math.round(v.z*24)*1000+Math.round(v.x*24);
        if(!underside.has(key) || underside.get(key).y>v.y) underside.set(key,v.clone());
      }
    }
    const size = box.getSize(new Vector3());
    const shape = { underside:[...underside.values()], scale:a.scale, size, center:box.getCenter(new Vector3()), angles:pose(a) };
    if(support) {
      shape.center.x=(support.min.x+support.max.x)*.5;
      shape.supportWidth=support.max.x-support.min.x;
    }
    cache[roof]=shape;
    measured.set(a,cache);
    return shape;
  } finally {
    bones[0].position.copy(origin);
    bones.forEach((b,i)=>b.quaternion.copy(before[i]));
    a.root.updateMatrixWorld(true);
  }
}

export function luggageSpace(kind,spec) {
  if (kind==='ranger') return {
    zone:'bed', capacity:2, half:Math.min(RANGER_BED.halfWidth,RANGER_TUB_HALF_GAP)-.012,
    front:RANGER_BED.front+.015, back:RANGER_BED.back-.015, floor:RANGER_BED.floor+.006,
    ceiling:Infinity, sill:RANGER_BED.floor, rim:RANGER_BED.top,
    gateEnd:RANGER_GATE_END,
  };
  if (kind==='van') return {
    zone:'van', capacity:4, half:spec.width-.014, front:spec.front+.02,
    back:spec.tail-.082, floor:spec.floor+.01, ceiling:spec.hingeY-.05, sill:spec.sill,
  };
  const {width,front,tail,floor,belt,hatch,sill} = spec;
  return {zone:'boot', capacity:['octavia','octaviaCombi','picasso','compactSUV'].includes(kind)?2:1,
    half:width-.025, front:front+.068, back:tail-.16, floor:floor+.011,
    ceiling:belt+(hatch?.063:-.036), sill};
}

export function roofSpace(car) {
  if (['roadster','van'].includes(car.kind)) return null;
  const shape=carShape(car.kind);
  if (!shape?.S.green || shape.K.green.capEnd) return null;
  const {S}=shape, {hdrZ,cZ}=S.green;
  const front=hdrZ+.045, back=cZ-.055;
  const half=Math.min(S.edgeAt(front,9)[0],S.edgeAt(back,9)[0])-.038;
  if (half<.45 || back-front<.88) return null;
  return {zone:'roof',capacity:2,half,front,back,nose:S.z0,topAt:S.topAt,
    aerial:car.kind==='ranger' ? RANGER_AERIAL_Z : null};
}

// Antlers can hang below the roofline above the bonnet. Find the first
// real contact under the load, including the curvature of the roof.
export function roofHeight(e) {
  const {center,underside}=e.shape;
  let height=-Infinity;
  for(const p of underside) height=Math.max(height,
    e.space.topAt(e.z+p.z-center.z,e.x+p.x-center.x)-p.y);
  return height+.004;
}

export const used = list => list.reduce((n,e)=>n+units(e.animal),0);
export const overlaps = (a,b) => Math.abs(a.x-b.x)<(a.w+b.w)*.5+.009 &&
  Math.abs(a.z-b.z)<(a.d+b.d)*.5+.009;

// Rectangles are conservative: no credit for air between hooves or tines.
// Try both orientations and every free edge, including holes after unloading.
export function placement(animal,space,list) {
  if (!space || units(animal)+used(list)>space.capacity) return null;
  const {zone,half,front,back,floor,ceiling}=space;
  if (zone==='boot' && animal.species==='stag') return null;
  const roof=zone==='roof';
  const shape=measure(animal,roof);
  const {x:width,y:h,z:length}=shape.size;
  if (roof) {
    // The torso is supported between the pillars. The nose and antlers
    // can overhang the glass, but not the car or the opening hatch.
    const rib=animal.root.children[0].position;
    // On the Double Cab keep the lower haunch in front of the aerial.
    const mid=space.aerial && animal.species==='stag' ? space.aerial-.61*animal.scale : (front+back)*.5;
    const z=mid+shape.center.z-rib.z*animal.scale;
    if (list.length || (shape.supportWidth??width)>half*2+.16 || z+length/2>back+.33 || z-length/2 < space.nose) return null;
    return {animal,space,shape,w:width,d:length,h,x:0,z,tieZ:z,yaw:0};
  }
  if (floor+h>ceiling) return null;
  if(zone==='bed' && animal.species==='stag' && length>back-front) {
    // Haunches against the bulkhead, head and antlers towards the lowered
    // panel. Only the tips can project past it. Keep the torso in the box.
    const z=front+length/2;
    const rib=z+shape.center.z-animal.root.children[0].position.z*animal.scale;
    if(list.length || width>half*2 || front+length>space.gateEnd+.22 ||
       rib<front+.28 || rib>back-.28) return null;
    return {animal,space,shape,w:width,d:length,h,x:0,z,tieZ:z,yaw:Math.PI,overGate:true};
  }
  for (const yaw of [0,Math.PI/2]) {
    const w=yaw?length:width, d=yaw?width:length;
    if (w>2*half || d>back-front) continue;
    const xs=[-half+w/2,half-w/2], zs=[front+d/2,back-d/2];
    for(const e of list) {
      xs.push(e.x+(e.w+w)*.5+.018,e.x-(e.w+w)*.5-.018);
      zs.push(e.z+(e.d+d)*.5+.018,e.z-(e.d+d)*.5-.018);
    }
    // Leave the second lane of a van free. Centre a single full-width load.
    if (w>half || space.capacity===1) xs.unshift(0);
    for(const z of zs) for(const x of xs) {
      if (Math.abs(x)+w/2>half+1e-6 || z-d/2<front-1e-6 || z+d/2>back+1e-6) continue;
      const e={animal,space,shape,w,d,h,x,z,yaw};
      if (!list.some(other=>overlaps(e,other))) return e;
    }
  }
  return null;
}
