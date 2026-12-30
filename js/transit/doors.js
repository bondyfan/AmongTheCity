import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { Soup } from '../carbody.js';
import { glazing } from '../glass-fragments.js';
import { transitBody, OPEN_TIME, CLOSE_TIME } from '../transitbody.js';
import { cachedSound, spatialBufferCue } from '../audio.js';

// Follow the physical call, even when the pedestrian budget is zero.
// Recreating a detailed cabin must never restart a sound.
const poses=new WeakMap();
const kits=new Map();
const paint=new MeshStandardMaterial({vertexColors:true,roughness:.62});
const finish=(r,g,b)=>({c:[r,g,b],r:.55,m:.1});
const rubber=finish(.014,.019,.023), grey=finish(.12,.15,.17);
const red=finish(.65,.018,.024), yellow=finish(.92,.56,.035);
export const doorSounds=['bus_open','bus_close'];

function release(car,closing,listener) {
  const clip=cachedSound(doorSounds[+closing]);
  if (!clip || !listener) return;
  const c=Math.cos(car.heading), s=Math.sin(car.heading);
  const x=car.x+c*car.wid/2, z=car.z-s*car.wid/2;
  const along=(listener.x-x)*s+(listener.z-z)*c;
  let nearest=Infinity;
  for (const d of Object.values(transitBody(car).doors)) {
    const off=d-car.len/2;
    if (Math.abs(off-along)<Math.abs(nearest-along)) nearest=off;
  }
  spatialBufferCue(clip,closing ? .86 : .74,1,x+s*nearest,z+c*nearest,4,36,car.y+2.25);
}

export function doorPose(car,left,listener,sound=release) {
  const ai=car.ai;
  if (!(left>0) || ai.atStop<0 || ai.stolen || ai.dead || Math.abs(car.speed)>=.31) {
    poses.delete(car);
    return;
  }
  let visit=poses.get(car);
  if (!visit || visit.trip!==ai.fixed || visit.stop!==ai.atStop) {
    visit={trip:ai.fixed,stop:ai.atStop,closing:false};
    poses.set(car,visit);
    // Arriving in earshot halfway through a dwell is not a new opening.
    if (ai.standT<.18 && left>CLOSE_TIME) sound(car,false,listener);
  }
  if (!visit.closing && left<=CLOSE_TIME) {
    visit.closing=true;
    if (left>CLOSE_TIME-.18) sound(car,true,listener);
  }
  const t=Math.max(0,Math.min(1,(ai.standT-.045)/(OPEN_TIME-.045),left/CLOSE_TIME));
  visit.amount=t*t*(3-2*t);
}

export const doorsMovingOrOpen=car=>poses.get(car)?.amount>0;

function kit(car) {
  const city=car.mesh.userData.fleetIndex!=null;
  const key=city ? 'city' : car.kind;
  if (kits.has(key)) return kits.get(key);
  const x=car.wid/2-.038, top=city ? 2.55 : 2.45;
  const ranges=[], panels=[], frame=new Soup(true);
  const {doors,halfWidth}=transitBody(car);
  for (const [name,d] of Object.entries(doors)) {
    const z=d-car.len/2, w=halfWidth[name];
    const a=z-w+.028, b=z+w-.028;
    ranges.push({a,b,top});
    // A wide sill and the two jambs join the low floor to the kerb.
    frame.add(new BoxGeometry(.15,.12,b-a).translate(x-.035,.416,z),grey);
    frame.add(new BoxGeometry(.065,.04,b-a).translate(x,.46,z),yellow);
    for (const sign of [-1,1]) {
      frame.add(new BoxGeometry(.16,top-.46,.041).translate(x-.065,(top+.46)/2,z+sign*(w-.027)),rubber);
    }
    const leaf=new Soup(true), width=w-.055;
    const add=(dx,y,dz,sx,sy,sz,m)=>leaf.add(new BoxGeometry(sx,sy,sz).translate(dx,y,dz),m);
    for (const sign of [-1,1]) add(0,(top+.47)/2,sign*width/2,.055,top-.47,.04,rubber);
    for (const y of [.51,1.16,top-.046]) add(0,y,0,.048,y===1.16 ? .032 : .09,width,rubber);
    add(-.067,1.48,0,.03,1.44,.032,red);
    for (const y of [.78,2.18]) add(-.04,y,0,.08,.032,.032,rubber);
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
    Math.abs(car.speed)<.31 && poses.get(car)?.amount;
  if (!t && !entry.doors) return null;
  const {group,x,ranges,leaves}=entry.doors ??= install(entry);
  group.visible=!!t;
  const trim=entry.cabin.userData.doorCards[1];
  if (trim) trim.visible=!t;
  if (!t) return null;
  const angle=t*1.54;
  for (const {m,z,w,sign} of leaves) {
    m.rotation.y=sign*angle;
    m.position.set(x-w*.5*Math.sin(angle),0,z+sign*w*(1-.5*Math.cos(angle)));
  }
  return ranges;
}
