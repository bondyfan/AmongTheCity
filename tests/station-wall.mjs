import {Scene} from 'three';
import {Player} from '../js/player.js';
import {Vehicles,driveStep} from '../js/vehicles.js';
import {atFront,front} from '../js/police-station/site.js';
import {stationTransfer} from '../js/police-station/transfer.js';
import {policeReturn,standOutside} from '../js/police-station/release.js';

export function stationExit(world) {
  const transfer=stationTransfer({x:611,z:-258.8},'cz');
  const route=transfer.step(.05,world,world.city.pois);
  if(!route?.door)throw Error('Station threshold unavailable');
  const {door,outside,heading,name}=route;
  const player=new Player(new Scene(),door.x,door.z,heading,'release');
  standOutside(player,{...door,y:world.walkY(door.x,door.z)});
  const walk=policeReturn(route,player,{keys:new Set(),touch:{},moveX:0,moveZ:0},world,true);
  let frames=0;
  while(walk.step(1/60,world,true))if(++frames>700)throw Error('Stalled on steps');
  return {name,door,outside,frames,grounded:player.grounded,
    error:Math.hypot(player.pos.x-outside.x,player.pos.z-outside.z)};
}

// Position measured normal to the facade. A negative distance is inside.
export function approachWall(world) {
  const {x,z,nx,nz}=front,camYaw=Math.atan2(nx,nz);
  const distance=p=>(p.x-x)*nx+(p.z-z)*nz;
  const scene=new Scene(),start=atFront(10,1.8);
  const walker=new Player(scene,start.x,start.z,camYaw,'probe');
  walker.y=world.walkY(start.x,start.z);
  walker.grounded=true;
  const input={keys:new Set(),moveX:0,moveZ:-1,touch:{}};
  for(let i=0;i<80;i++)walker.update(1/60,{input,camYaw,world});
  const fleet=new Vehicles(scene),p=atFront(10,4);
  const car=fleet.add('octavia',p.x,p.z,camYaw,0x842122,0);
  car.y=world.surfaceY(p.x,p.z).y;
  car.speed=4;
  car.ignition='running';
  let closest=Infinity;
  try {
    for(let i=0;i<72;i++){
      driveStep(car,{gas:1,steer:0},1/60,world);
      closest=Math.min(closest,distance(car));
    }
    return {walker:distance(walker.pos),car:closest};
  } finally {fleet.remove(car);}
}
