import { workspace } from './office/plan.js';
import { palette } from './office/palette.js';
import { dress } from './office/finish.js';
import { roomUse } from './scope.js';
import { INTERIOR } from '../config.js';
import { taskLights } from './office/lighting.js';
import { officeWalls } from './office/signs.js';

export function furnishRoom({out,plan,floor,room,fi,prop,workstation,push,propRow}) {
  if (roomUse(plan,fi)!=='office' || !['office','corridor'].includes(room.kind)) return false;
  const space=workspace({out,plan,floor,room,fi,push});
  const colours=palette(plan);
  if (space.role==='corridor') {
    hallway(space,colours);
    // On a very small footprint the core can consume the whole unit band.
    // Use the unpartitioned wings without adding rooms to the saved plan.
    if (!floor.rooms.some(r=>r.kind==='office') && plan.core) {
      const {hu,hv}=plan.fr, shaft=plan.core.shaft;
      for (const [u0,u1] of [[-hu,shaft.u0],[shaft.u1,hu]]) {
        if (u1-u0<1.38) continue;
        const area={u0,u1,v0:-hv,v1:hv,kind:'office',officeRole:!fi && u0<0 ? 'reception':'office'};
        const wing=workspace({out,plan,floor,room:area,fi,push});
        fitOffice(wing,colours);
      }
    }
  } else fitOffice(space,colours);
  return true;
}

export function detailRooms({model,fi,focus,items,lights,walls,style}) {
  if (!style?.office || model.damaged) return;
  const p=model.plan, colours=palette(p), floor=p.floors[fi];
  const top=(p.floors[fi+1]?.y ?? floor.y+p.sH)-INTERIOR.slabT;
  const lids=[], work=[];
  for (const b of model.pieces) {
    if (b.dead || Math.abs(b.x-focus.x)>13 || Math.abs(b.z-focus.z)>13) continue;
    if ((b.kind==='floor'||b.kind==='ceil') && Math.abs(b.bot-top)<.002) lids.push(b);
    if (b.office?.fi!==fi) continue;
    dress(items,b,colours,floor.y);
    if (['desk','reception','counter','table'].includes(b.propType)) work.push(b);
  }
  taskLights({p,floor,top,lids,work,items,lights,walls});
  officeWalls(p,fi,walls,work,items,colours);
}

// Tops, supports, chair backs and screens are independent destructible pieces.
// The visit adds fittings to these same objects, never a second furniture set.
function seat(add,x,z,dir,cloth,metal) {
  const angle=dir===1 ? 0 : Math.PI;
  add('base',x,.015,z,.095,.395,.095,metal);
  add('chair',x,.41,z,.47,.087,.445,cloth,angle);
  add('backrest',x,.477,z+.215*dir,.44,.49,.075,cloth,angle);
}

function station(c,reception,width) {
  return (add,n)=>{
    const x=width/2-.095;
    const type=reception?'reception':'desk';
    add(type,0,.714,-.36,width,.046,.68,c.wood);
    for (const side of [-1,1]) add('leg',side*x,.015,-.36,.055,.699,.56,c.metal);
    if (reception) add('fascia',0,.015,-.716,width-.04,.985,.068,c.cloth);
    const dual=!reception && n%4===0 && width>=1.35;
    for (const u of dual ? [-.294,.294] : [0]) {
      add('monitor',u,.895,-.518,.565,.327,.055,0x20232b);
      add('stand',u,.76,-.53,.048,.135,.043,c.metal);
    }
    seat(add,0,.318+(n%6)*.014,1,n%3?c.cloth:c.metal,c.metal);
  };
}

function conference(c,length,depth) {
  return add=>{
    add('table',0,.714,0,length,.046,depth,c.wood);
    const n=Math.max(1,Math.floor(length/.84));
    for (const side of [-1,1]) {
      add('leg',side*(length/2-.24),.015,0,.087,.699,depth*.7,c.metal);
      for (let i=0;i<n;i++) {
        const x=length*((i+.5)/n-.5);
        seat(add,x,side*(depth/2+.34),side,c.cloth,c.metal);
      }
    }
  };
}

function hallway({place,w,d,seed},c) {
  // A shallow directory and a fire extinguisher, clear of the stair opening
  // and every office door. No free-standing server racks in the escape route.
  for (let i=0;i<Math.min(16,w-1);i++) {
    const x=1+(w-2)*((i*7+seed%17)%17)/17;
    const side=(seed+i)%2;
    if (place(x,side?.26:d-.26,side?0:2,1.08,.12,
      add=>{
        add('directory',0,.94,0,1.05,.86,.075,c.cloth);
        for(const x of [-.42,.42]) add('leg',x,.015,0,.041,.925,.105,c.metal);
      })) break;
  }
  for (const x of [.48,w-.48,w*.35,w*.7]) {
    if (place(x,.35,0,.31,.285,add=>add('fireext',0,.015,0,.194,.64,.18,0xad3725))) break;
  }
}

function fitOffice({place,w,d,role,door,seed},c) {
  const left=door>w*.5 || door===w*.5 && seed%2;
  const sides=left?[1,3]:[3,1];
  const along=(side,inset)=>side===1?inset:w-inset;
  let primary=false;
  const nearWall=(side,z,width,depth,build,reverse=false,inset=.25)=>
    place(along(side,inset+depth/2),z,reverse?4-side:side,width,depth,build);
  const single=(name,width,depth,h,col)=>add=>add(name,0,.015,0,width,h,depth,col);
  const plant=single('plant',.33,.33,.41,0x967965);
  const files=single('shelf',1.04,.39,1.77,c.metal);
  const drawers=single('cabinet',1.12,.47,.79,c.wood);
  const copy=add=>{
    drawers(add);
    add('printer',0,.805,0,.58,.35,.43,0xcacbc6);
  };
  if (role==='reception') {
    // Staff sit behind the high ledge and face the public path to the lobby.
    for (const width of [1.88,1.34,1.13]) {
      const front=station(c,true,width);
      for (const side of sides) for (const z of [d*.52,d-.55-width/2,1.24]) {
        if (primary) break;
        primary=nearWall(side,z,width+.04,1.65,front,true) ||
          nearWall(side,z,width+.04,1.65,front,true,.88);
      }
      if (primary) break;
    }
    if (primary) for (const side of sides.slice().reverse()) {
      if (nearWall(side,d*.52,1.63,.65,add=>{
        add('bench',0,.015,0,1.59,.42,.6,c.cloth);
        add('backrest',0,.435,-.238,1.59,.445,.113,c.cloth,Math.PI);
      })) break;
    }
  } else if (role==='meeting') {
    const long=d>w;
    const length=Math.min(3.38,Math.max(1.7,(long?d:w)-2.36));
    primary=place(w/2,d/2+.1,long?1:0,length+.08,2.52,conference(c,length,1.16));
    // A clipped bay can still take a smaller four-place table on its
    // usable side. Leave the end facing the hallway free for the door.
    for (const z of [d*.56,d*.4,d*.69]) for(const turn of [1,0]) {
      if (!primary) primary=place(w/2,z,turn,1.8,2.24,conference(c,1.72,.96));
    }
    if (primary) for (const side of sides) if (nearWall(side,d*.55,2.08,.089,
      add=>{
        add('whiteboard',0,.94,0,2.04,1.08,.062,0xd6e0de);
        for(const x of [-.85,.85]) add('leg',x,.015,0,.04,.925,.08,c.metal);
      })) break;
  } else if (role==='kitchen') {
    for (const side of sides) {
      if (!nearWall(side,d/2,2.27,.68,add=>{
        add('counter',-.326,.015,0,1.595,.875,.62,c.cloth);
        add('fridge',.814,.015,0,.58,1.84,.635,0x9ca5a7);
      })) continue;
      primary=true;
      const x=along(4-side,1.63);
      if (w>4.65 && d>=3.65) place(x,d/2,1,1.79,2.14,conference(c,1.74,.81));
      break;
    }
  } else if (role==='archive') {
    for (const side of sides) {
      for (let i=0;i<6 && i*1.14+1.39<=d;i++)
        primary=nearWall(side,.84+i*1.14,1.13,.49,i===0 && side===sides[0]?copy:files)||primary;
    }
    place(w/2,d-.78,2,.76,.96,single('server',.7,.91,1.94,0x323940));
  }

  if (!primary) {
    // Wide rooms can share a bank of desks. Small offices alternate a single
    // window desk and a wall desk. Leave space beside each chair to get up.
    const desk=station(c,role==='reception',1.38);
    if (role==='open' && seed%2 && w>=4.94) {
      const islands=Math.min(3,Math.max(1,Math.floor(d/4.5)));
      for (let i=0;i<islands;i++) {
        const center=.72+(d-.72)*(i+.5)/islands;
        for (const dir of [-1,1]) for (const x of [w/2-.734,w/2+.734]) {
          primary=place(x,center+dir*.762,dir>0?0:2,1.44,1.49,desk)||primary;
        }
      }
    } else if (role==='office' && seed%3===0) {
      primary=place(w/2,d-1.02,2,1.46,1.51,desk);
    }
    if (!primary) {
      const count=role==='open'?Math.min(5,Math.floor((d-1)/1.69)):1;
      for (const side of sides) {
        if (primary && (role!=='open' || w<4.64)) break;
        for (let i=0;i<count;i++) {
          const z=count>1 ? d-1.11-i*(d-2.96)/(count-1) : d-1.11;
          primary=nearWall(side,z,1.46,1.51,desk,role==='reception')||primary;
        }
      }
    }
    if (!primary) {
      for (const side of sides) for (const z of [d/2,1.08,d-1]) {
        if (!primary) primary=nearWall(side,z,1.17,1.51,station(c,role==='reception',1.13),role==='reception');
      }
    }
    if (!primary) {
      for (const x of [w/2,.84,w-.84]) for (const z of [d-1,1,d/2]) {
        if (!primary) primary=place(x,z,z>1?2:0,1.17,1.51,station(c,role==='reception',1.13));
      }
    }
  }

  // Try peripheral storage after the main function is secured. A clipped
  // room can still hold a filing unit or a small planter on its valid side.
  if (role!=='archive') {
    let stored=false;
    for (const z of [.92,d-.92,d/2]) for (const side of sides) {
      if (!stored) stored=nearWall(side,z,1.16,.52,seed%4===0?copy:seed%2?files:drawers);
    }
  }
  for (const z of [d-.49,.49,d/2]) for (const side of sides) {
    if (nearWall(side,z,.44,.44,plant)) return;
  }
}
