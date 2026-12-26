import * as THREE from 'three';
import { START } from '../../server-city/races/course.js';
import { contactFloor } from '../characters/ground-probe.js';
import { startCast } from './start-figures.js';
import { racingFlag, scarves } from './start-flags.js';
import { startSignal } from './start-signal.js';
import { streetSupport } from './start-support.js';
import { OFFICIALS } from './start-camera.js';
export { OFFICIALS };

// In the frames of the Octavia and the gate respectively. At the station
// both lanes and the island are clear. At Lidl a second lane crosses the
// right post, so split the spectators on that side around its mouth.
export const STATION_ROWS=[
  i=>[-8.89-.11*Math.sin(i*1.7),1.45+i*1.14],
  i=>[5.02+.1*Math.cos(i),1.05+i*.88],
  i=>[6.28+.13*Math.sin(i),1.79+i*.88],
];
export const GATE_ROWS=[
  i=>[i<5 ? -3.48 : -4.41,-5.95+(i%5)*1.13+(i<5 ? 0 : .46)],
  i=>[4.45+.92*(i%5),i<5 ? -4.25-.18*Math.cos(i) : 4.36+.2*Math.sin(i)],
  i=>[4.89+.92*(i%5),i<5 ? -5.23-.13*Math.sin(i) : 5.33+.2*Math.cos(i)],
];

function place(person,root,world,[right,forward],yaw) {
  const pos=person.group.position;
  pos.set(right,0,-forward);
  const x=root.position.x+right*Math.cos(root.rotation.y)-forward*Math.sin(root.rotation.y);
  const z=root.position.z-right*Math.sin(root.rotation.y)-forward*Math.cos(root.rotation.y);
  pos.y=world.walkY(x,z)-root.position.y+.012;
  person.group.rotation.y=yaw;
}

function encourage(p,i,time,energy,hold,surge,station) {
  const phase=time*(5.2+.22*(i%7))+i*3.71;
  const wave=Math.sin(phase), side=Math.cos(phase*.52);
  const pump=.5+.5*wave;
  const jump=energy*Math.max(0,Math.sin(phase*1.73));
  const high=.65+energy*.35-.2*hold;
  p.open=Math.min(1,(.23+energy)*(.5+.5*Math.sin(phase*2.7)));
  p.legL.rotation.z=-.048-.056*(i%3);
  p.legR.rotation.z=.08+.054*(i%2);
  p.footL.rotation.y=.12+(i%3)*.06;
  p.footR.rotation.y=-.14;
  p.footL.rotation.z=-p.legL.rotation.z;
  p.footR.rotation.z=-p.legR.rotation.z;
  p.body.position.x=.016*side;
  p.torso.rotation.set(-.08-.105*pump*energy+.26*hold-.1*surge,side*.13,.09*wave);
  p.head.rotation.set(.03+.1*wave*energy-.28*hold,-.19*side,-.06*wave);
  // A few people jump, others clap, wave one arm or punch the air.
  if (i%5===1) {
    p.body.position.y=.17*jump*jump;
    p.kneeL.rotation.x=p.kneeR.rotation.x=-.39*jump;
    p.legL.rotation.x=p.legR.rotation.x=.22*jump;
  }
  if (station && p.support) {
    const film=p.support==='phone';
    const lift=film ? 1.83+.09*wave : 2.25+.29*wave-.58*hold+.42*surge;
    p.armR.rotation.set(lift,0,film ? .09 : .21+.2*side);
    p.elbowR.rotation.set(film ? .8 : .5,0,-.08);
    p.armL.rotation.set(.53+.37*pump,0,-.31);
    p.elbowL.rotation.set(.82+.41*side,0,.15);
  } else if (p.scarf) {
    p.armL.rotation.set(2.84,0,-.39);
    p.armR.rotation.set(2.84,0,.39);
    p.elbowL.rotation.x=p.elbowR.rotation.x=.33;
  } else if (i%4===0) {
    const close=.15+.85*Math.abs(Math.sin(phase*1.65));
    p.armL.rotation.set(.92+energy*.4,0,.32-.65*close);
    p.armR.rotation.set(.92+energy*.4,0,-.32+.65*close);
    p.elbowL.rotation.set(1.14,0,.34);
    p.elbowR.rotation.set(1.14,0,-.34);
  } else {
    p.armR.rotation.set((1.68+.74*pump)*high+.48*surge,0,.48+.32*side);
    p.elbowR.rotation.set(.95-.46*pump+.55*hold,0,0);
    const both=i%3!==0;
    p.armL.rotation.set(both ? (2.24-.4*wave)*high : .24+energy*.2,0,both ? -.64+.37*wave : -.24);
    p.elbowL.rotation.set(both ? .68+.34*side+.51*hold : .67+.4*pump,0,0);
  }
}

// One soft contact patch per figure, including on the low preset where
// there is no directional shadow map.
function contacts() {
  const geo=new THREE.CircleGeometry(.43,14).rotateX(-Math.PI/2);
  const colors=new Float32Array(geo.attributes.position.count*4);
  colors[3]=.48;
  geo.setAttribute('color',new THREE.BufferAttribute(colors,4));
  const mat=new THREE.MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false});
  const mesh=new THREE.InstancedMesh(geo,mat,32);
  mesh.frustumCulled=false;
  const matrix=new THREE.Matrix4().makeScale(1,1,.84);
  function place(pos,i) {
    mesh.setMatrixAt(i,matrix.setPosition(pos.x,pos.y+.008,pos.z));
    mesh.instanceMatrix.needsUpdate=true;
  }
  return {mesh,place};
}

// Reuse the same three rows at opposite ends of the route. No registrations
// with pedestrians, collision, traffic, shadows of distant actors or AI.
export function raceCrowd(scene,world) {
  const root=new THREE.Group(), {starters,rows}=startCast();
  root.name='dubina-fans';
  starters.root.name='dubina-starters';
  const shadows=contacts(), target=new THREE.Vector3();
  root.add(starters.root,...rows.map(row=>row.root),shadows.mesh);
  root.visible=false;
  scene.add(root);
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const signal=startSignal(starters.people[0],reduced);
  const flag=racingFlag(starters.people[1],-1,reduced);
  const opposite=racingFlag(rows[0].people[7],1,reduced);
  const support=scarves(root,rows);
  const props=streetSupport(root,rows);
  const people=rows.flatMap(row=>row.people).concat(starters.people);
  let spot,nextPose=0,toGround=0;
  function arrange(at) {
    spot=at;
    nextPose=0;
    root.position.set(at.x,world.surfaceY(at.x,at.z).y,at.z);
    const station=at===START;
    root.rotation.y=station ? START.heading : -.83;
    starters.root.visible=station;
    opposite.pole.visible=station;
    if (station) starters.people.forEach((p,i)=>place(p,root,world,OFFICIALS[i],i ? 1.83 : 2.23));
    const layout=station ? STATION_ROWS : GATE_ROWS;
    rows.forEach((row,n)=>row.people.forEach((p,i)=>{
      const [r,f]=layout[n](i);
      place(p,root,world,[r,f],Math.atan2(r,-f-(station ? 0 : 6)));
    }));
    toGround=shadows.mesh.count=station ? people.length : people.length-starters.people.length;
    for (let i=0;i<toGround;i++) shadows.place(people[i].group.position,i);
  }
  // The rendered paving can be higher than the collision surface. Probe the
  // loaded mesh once, starting with the officials, a few contacts per frame.
  function ground() {
    for (let n=0;n<3 && toGround;n++) {
      const i=--toGround, pos=people[i].group.position;
      const {x,y,z}=root.localToWorld(target.copy(pos));
      pos.y=contactFloor(world,x,z,y-.012)-root.position.y+.012;
      shadows.place(pos,i);
    }
  }
  return (at,dist,time,go,energy,focus)=>{
    root.visible=!!at;
    // Hidden descendants would still update hundreds of bone matrices on
    // every drive frame. Park the intact rigs outside the scene in transit.
    if (!at) {
      if (root.parent) scene.remove(root);
      return;
    }
    if (!root.parent) scene.add(root);
    if (spot!==at) arrange(at);
    if (toGround && dist<65) ground();
    const station=at===START;
    if (station && dist<48) {
      signal(time,go);
      flag(time,go);
      starters.update?.();
      signal.attach(go);
      flag.attach();
    }
    if (time<nextPose && go!==0) return;
    nextPose=time+(dist>44 ? .1 : .03);
    shadows.mesh.visible=dist<42;
    if (station) starters.detail(dist<39);
    const smooth=THREE.MathUtils.smoothstep;
    const motion=reduced ? .36 : 1;
    const lean=station ? smooth(go,-2.8,-.52)*motion : 0;
    const cheer=station ? (1-smooth(go,.4,1.3))*motion : 0;
    root.worldToLocal(target.set(focus.x,root.position.y,focus.z));
    for(let n=0;n<rows.length;n++) {
      const row=rows[n];
      row.detail(dist<(n===1 ? 25 : 17));
      for(let i=0;i<row.people.length;i++) {
        const index=i+10*n;
        const reaction=smooth(go,.016*(index%7),.19+.016*(index%7));
        const hold=lean*(1-reaction);
        const excited=energy*(.82+.18*Math.sin(index+time))*(1-.78*hold)*motion;
        const p=row.people[i], pos=p.group.position;
        if (station && index===7) {
          opposite(time,go);
          continue;
        }
        encourage(p,index,time*motion,excited,hold,cheer*reaction,station);
        const glance=hold*(index%3 ? .85 : .15);
        const turn=Math.atan2(pos.x-THREE.MathUtils.lerp(target.x,OFFICIALS[0][0],glance),
          pos.z-THREE.MathUtils.lerp(target.z,-OFFICIALS[0][1],glance))-p.group.rotation.y;
        const look=Math.atan2(Math.sin(turn),Math.cos(turn));
        p.head.rotation.y+=THREE.MathUtils.clamp(look,-.78,.78);
      }
      row.update?.();
      if (station && n===0) opposite.attach();
    }
    support?.(time*motion);
    props?.(time*motion,station && dist<39);
  };
}
