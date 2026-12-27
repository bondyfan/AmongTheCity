import { Group } from 'three';
import { Parts, sides } from '../airframes/parts.js';
import { mount } from './cas-parts.js';
import { front } from './cas-front.js';
import { chassis } from './cas-chassis.js';
import { cabin } from './cas-cabin.js';
import { equipment } from './cas-equipment.js';

export function makeEngine() {
  const root=new Group(),body=new Parts(),lamps=new Parts();
  const flash=Object.fromEntries(sides.map(s=>[s,new Parts()]));
  root.name='HZS ČR • CAS 20';
  root.rotation.order='YXZ';
  const roll=chassis(root,body);
  const board=cabin(root,body);
  front(root,body,lamps,flash);
  equipment(root,body,lamps,flash);
  mount(root,body,'CAS 20');
  const beacons=sides.map(s=>mount(root,flash[s],'CAS beacon','lit'));
  mount(root,lamps,'CAS headlights','lit').material.color.setScalar(1.72);

  // The dispatcher owns and disposes each engine. Preserve glass transparency
  // when the rest of the vehicle returns to opaque after an arrival fade.
  const materials=[];
  root.traverse(o=>{
    if(o.material)materials.push({m:o.material,blended:o.material.transparent});
  });
  let opacity=1;
  function show(p,travel,t,alarm,doorSide,open,alpha=1) {
    root.position.set(p.x,p.y,p.z);
    root.rotation.set(p.pitch ?? 0,p.heading,0,'YXZ');
    roll(travel);
    board(doorSide,open);
    for (let i=0;i<2;i++) {
      const beat=(t+i*.35)%.7;
      const on=alarm && (beat<.085 || beat>.135 && beat<.225);
      const c=beacons[i].material.color;
      if(on) i ? c.setRGB(9,.087,.032) : c.setRGB(.065,.89,12);
      else c.setHex(i ? 0x851222 : 0x134d98);
    }
    if (opacity!==alpha) {
      opacity=alpha;
      for (const {m,blended} of materials) {
        m.transparent=blended || alpha<1;
        m.opacity=alpha;
      }
    }
  }
  return {root,show};
}
