import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { Soup } from '../carbody.js';
import { glazing } from '../glass-fragments.js';
import { doorsOf } from '../transitbody.js';

// Private to the nearby WebGPU crew. No change to a bus's hit shape,
// player seats, boarding controls or shared timetable.
const poses=new WeakMap();
const kits=new Map();
const paint=new MeshStandardMaterial({vertexColors:true,roughness:.62});
const finish=(r,g,b)=>({c:[r,g,b],r:.55,m:.1});
const rubber=finish(.014,.019,.023), grey=finish(.12,.15,.17);
const red=finish(.65,.018,.024), yellow=finish(.92,.56,.035);
export const OPEN_TIME=.46;

export function doorPose(car,left) {
  const ai=car.ai;
  if (!left) { poses.delete(car); return; }
  const t=Math.min(1,ai.standT/OPEN_TIME,left/.43);
  poses.set(car,t*t*(3-2*t));
}

function kit(car) {
  const city=car.mesh.userData.fleetIndex!=null;
  const key=city ? 'city' : car.kind;
  if (kits.has(key)) return kits.get(key);
  const x=car.wid/2-.038, top=city ? 2.55 : 2.45;
  const ranges=[], panels=[], frame=new Soup(true);
  for (const name of ['front','mid']) {
    const z=doorsOf(car)[name]-car.len/2;
    const w=name==='mid' ? .72 : car.kind==='bus' ? .53 : .66;
    const a=z-w+.028, b=z+w-.028;
    ranges.push({a,b,top});
    // A wide sill and the two jambs join the low floor to the kerb.
    frame.add(new BoxGeometry(1.20,.12,b-a).translate(x-.6,.416,z),grey);
    frame.add(new BoxGeometry(.06,.046,b-a).translate(x,.45,z),yellow);
    for (const sign of [-1,1]) {
      frame.add(new BoxGeometry(.16,top-.46,.041).translate(x-.065,(top+.46)/2,z+sign*(w-.027)),rubber);
    }
    const leaf=new Soup(true), width=w-.055;
    const add=(dx,y,dz,sx,sy,sz,m)=>leaf.add(new BoxGeometry(sx,sy,sz).translate(dx,y,dz),m);
    for (const sign of [-1,1]) add(0,(top+.47)/2,sign*width/2,.055,top-.47,.04,rubber);
    for (const y of [.51,1.16,top-.046]) add(0,y,0,.048,y===1.16 ? .032 : .09,width,rubber);
    add(-.067,1.48,0,.03,1.44,.032,red);
    add(-.067,1.2,0,.043,.095,.074,yellow);
    const pane=new PlaneGeometry(width,top-.61).rotateY(Math.PI/2).translate(0,(top+.47)/2,0);
    panels.push({z,w:w-.028,leaf:leaf.build(),pane});
  }
  const result={x,ranges,panels,frame:frame.build()};
  kits.set(key,result);
  return result;
}

function install(entry) {
  const {x,ranges,frame,panels}=kit(entry.car);
  const group=new Group(), leaves=[];
  group.name='Transit doors';
  group.add(new Mesh(frame,paint));
  for (const {z,w,leaf,pane} of panels) {
    for (const sign of [-1,1]) {
      const m=new Mesh(leaf,paint);
      m.add(new Mesh(pane,glazing));
      group.add(m);
      leaves.push({m,z,w,sign});
    }
  }
  entry.root.add(group);
  return {x,ranges,group,leaves};
}

// Fold the two leaves inward about their outer edges. The closed pair is
// already part of the merged vehicle, including its original glass and trim.
export function boardingDoors(entry) {
  const {car}=entry, ai=car.ai;
  const t=entry.own && ai?.fixed && ai.atStop>=0 && !ai.stolen && !ai.dead &&
    Math.abs(car.speed)<.31 && poses.get(car);
  if (!t && !entry.doors) return null;
  const {group,x,ranges,leaves}=entry.doors ??= install(entry);
  group.visible=!!t;
  const trim=entry.cabin.userData.doorCards[1];
  if (trim) trim.visible=!t;
  if (!t) return null;
  const angle=t*1.52;
  for (const {m,z,w,sign} of leaves) {
    m.rotation.y=sign*angle;
    m.position.set(x-w*.5*Math.sin(angle),0,z+sign*w*(1-.5*Math.cos(angle)));
  }
  return ranges;
}
