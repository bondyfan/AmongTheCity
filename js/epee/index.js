import * as T from 'three';
import { makeCitizen } from '../citizen.js';
import { peopleReady } from '../characters/avatars.js';
import { PLAYER_SCALE } from '../config.js';
import { angle, world, door, EPEE_ID } from './site.js';
import { kit } from './kit.js';
import { street, lettering } from './street.js';
import { salon } from './tables.js';
import { bar } from './counter.js';

// Use the same on-foot poses as a restaurant chair. Unseat before a jump,
// a vehicle transfer, a teleport or unloading the building.
function seating(seats) {
  let sitting=null, blend=0;
  const nearest=p=>{
    if(!p?.canReskin?.()) return;
    let choice, best=1.09;
    for(const s of seats){
      if(Math.abs(p.y-s.y)>.48)continue;
      const d=Math.hypot(s.x-p.pos.x,s.z-p.pos.z);
      if(d<best){choice=s;best=d}
    }
    return choice;
  };
  return {
    get seated(){return !!sitting},
    get drop(){return .4*blend},
    hint(p){return sitting?'<kbd>E</kbd> vstát':nearest(p)?'<kbd>E</kbd> sednout si':''},
    use(p){
      if(sitting){sitting.rise=true;return true}
      const s=nearest(p);
      if(!s)return false;
      sitting={s,from:{...p.pos,y:p.y,h:p.heading},rise:false,t:0};
      return true;
    },
    pose(dt,p) {
      if(!sitting)return false;
      const {from,s,rise}=sitting;
      if(!p.canReskin() || Math.hypot(p.pos.x-s.x,p.pos.z-s.z,p.y-s.y)>1.65) {
        sitting=null;blend=0;return false;
      }
      const t=sitting.t=T.MathUtils.clamp(sitting.t+dt*(rise?-2.8:2.1),0,1);
      const k=blend=t*t*(3-2*t);
      p.pos.x=from.x+(s.x-from.x)*k;p.pos.z=from.z+(s.z-from.z)*k;
      p.y=from.y+(s.y-from.y)*k;
      p.heading=from.h+Math.atan2(Math.sin(s.h-from.h),Math.cos(s.h-from.h))*k;
      p.speed=p.vy=0;
      p.mesh.position.set(p.pos.x,p.y-.412*k,p.pos.z);
      p.mesh.rotation.y=p.heading;
      if(rise && !t){sitting=null;p._stand();return false}
      p._sit(k,0);
      return true;
    },
  };
}

function createCafe(sim,m) {
  const group=new T.Group(), origin=world(0,0), floor=m.plan.floors[0].y;
  group.name='Epeé Café';group.position.set(origin.x,floor,origin.z);group.rotation.y=angle;
  const seats=[],solids=[];
  const outside=kit(group,floor,solids,'průčelí a zahrádka');
  street(outside,seats,(x,z)=>{
    const p=world(x,z);
    return sim.world.walkY(p.x,p.z)-floor;
  });
  outside.build();
  const inside=kit(group,floor,solids,'sál a bar');
  salon(inside,seats);bar(inside);
  const room=inside.build();
  lettering(group);
  const glass=new T.InstancedMesh(new T.BoxGeometry(),
    new T.MeshPhongMaterial({transparent:true,opacity:.115,color:0xbbd8e6,depthWrite:false,shininess:85}),3);
  glass.setMatrixAt(0,new T.Matrix4().makeScale(2.07,.95,.7).setPosition(9.79,.889,-6.58));
  for(let i=1;i<=2;i++)
    glass.setMatrixAt(i,new T.Matrix4().makeScale(.027,2.08,.76).setPosition(door+(i===1?-1:1),1.22,-.615));
  glass.name='Epeé • sklo';group.add(glass);
  m.group.add(group);
  const playerSeats=seats.map(s=>({...world(s.x,s.z),h:s.r+angle+Math.PI,y:floor+s.y}));
  const controls=seating(playerSeats);
  let staff,clock=0;
  return Object.assign(controls,{
    solids,group,
    update(d,dt) {
      room.visible=glass.visible=d<33;
      if(d<24 && !staff && peopleReady()){
        staff=makeCitizen({avatar:'f05',seed:9885});
        staff.group.name='Epeé • obsluha';
        staff.setLod?.('near');staff.standPose();
        staff.group.scale.setScalar(PLAYER_SCALE);
        staff.group.position.set(3.55,.013,-6.286);
        group.add(staff.group);
      }
      if(!staff)return;
      if(d>29){staff.dispose();staff=null;return}
      clock+=dt;
      staff.group.rotation.y=Math.PI+.12+.26*Math.sin(clock*.84);
      staff.parts.head.rotation.x=.1*Math.cos(clock*1.1);
      staff.parts.elbowR.rotation.x=.97+.22*Math.sin(clock*1.75);
    },
    dispose(){
      staff?.dispose();staff=null;
      group.removeFromParent();
      for(const mesh of group.children) {
        if(mesh.isInstancedMesh)mesh.dispose();
        mesh.geometry.dispose();mesh.material.map?.dispose();mesh.material.dispose();
      }
      group.clear();m.epee=sim.epee=null;
    },
  });
}

export function streamCafe(sim,focus,dt) {
  const model=sim.models.get(EPEE_ID);
  if(!model?.plan?.epee)return;
  const d=Math.hypot(focus.x-1251,focus.z+581);
  if(model.damaged || d>68){model.epee?.dispose();return}
  if(!model.epee && model.shelled && d<57)sim.epee=model.epee=createCafe(sim,model);
  model.epee?.update(d,dt);
}
