import { roomUse } from './scope.js';
import { family } from './house/family.js';
import { programme, placement, offset } from './house/placement.js';
import { decorate } from './house/details.js';
import { taskLights } from './house/fixtures.js';

const programmes=new WeakMap();

function worktop(wall,room,wood) {
  const size=(room.u1-room.u0)*(room.v1-room.v0);
  for (let count=size<15 ? 4 : 5;count>=2;count--) {
    const b=wall('counter',count*.6,.635,.86,wood);
    if (b) return b;
  }
}

export function furnishRoom({out,plan,floor,room,fi,prop,workstation,push,propRow}) {
  if (roomUse(plan,fi)!=='house') return false;
  let home=programmes.get(floor);
  if (!home) {
    home=programme(plan,floor,fi);
    programmes.set(floor,home);
  }
  const {doors,foyer,roles}=home, role=roles.get(room);
  const s=family(plan), seed=(s.seed+fi*17+floor.rooms.indexOf(room)*7)>>>0;
  const {add,wall}=placement({out,plan,floor,room,fi,push},doors,seed);
  const size=(room.u1-room.u0)*(room.v1-room.v0);
  const compact=size<15;
  // The stair can consume most of a nominal kitchen. Try the same fit
  // without pushing any geometry before making the living room open-plan.
  function needsKitchen() {
    const k=floor.rooms.find(r=>roles.get(r)==='kitchen');
    if (!k) return true;
    const n=(s.seed+fi*17+floor.rooms.indexOf(k)*7)>>>0;
    const trial=placement({plan,floor,fi,room:k,push:()=>({})},doors,n);
    return !worktop(trial.wall,k,s.wood);
  }
  const coatRack=()=>wall('bench',1.22,.39,.57,s.wood,'coats') ||
    wall('bench',.72,.35,.57,s.wood,'coats');

  function kitchen() {
    // Limit the depth to a standard 60 cm carcass. Drop modules one by
    // one down to a kitchenette with a two-ring hob beside the sink.
    const counter=worktop(wall,room,s.wood);
    if (!counter) return;
    let fridge;
    for (const sign of seed%2 ? [-1,1] : [1,-1]) {
      fridge=add('fridge',offset(counter,sign*(counter.width/2+.4),.02),.64,.65,1.81,0xdedfd8);
      if (fridge) break;
    }
    if (!fridge) wall('fridge',.61,.62,1.72,0xdedfd8,undefined,counter.side);
    return counter;
  }

  function table(name,variant,width,depth,top,side) {
    const t=wall(name,width,depth,.073,s.wood,variant,side,top-.073);
    if (!t) return;
    legs(t,s.wood);
    for (const dir of [-1,1]) {
      const c=add('chair',offset(t,dir*(width/2+.31),.05,dir===1 ? 3 : 1),
        .45,.46,.085,s.sofa,'chair',.38);
      if (!c) continue;
      legs(c,s.wood);
      if (name==='desk') break;
    }
    return t;
  }

  function lounge() {
    const couch=wall('sofa',compact ? 1.77 : 2.26,.9,.56,s.sofa) ||
      wall('sofa',1.48,.8,.56,s.sofa) || wall('sofa',.91,.78,.56,s.sofa);
    if (!couch) return;
    const opposite=(couch.side+2)&3;
    const tv=wall('tv',1.54,.39,.56,s.wood,'media',opposite) ||
      wall('tv',.96,.34,.56,s.wood,'media',opposite);
    if (size>17) {
      const t=add('table',offset(couch,0,1.67),1.04,.55,.065,s.wood,'coffee',.39);
      if (t) legs(t,s.wood);
    }
    if (!tv || size>23) wall('shelf',1.07,.33,1.78,s.wood);
    if (size>28 && seed%3) wall('sofa',.89,.83,.56,s.trim,'armchair',(couch.side+1)&3);
    return couch;
  }

  switch (role) {
    case 'living': {
      const run=needsKitchen() && kitchen();
      const sofa=lounge();
      if (room===foyer) coatRack();
      if (run && !floor.rooms.some(r=>roles.get(r)==='kitchen'))
        table('table','dining',1.05,.73,.756,(run.side+2)&3);
      if (!sofa) wall('shelf',.84,.32,1.28,s.wood);
      break;
    }
    case 'kitchen': {
      const run=kitchen();
      if (room===foyer) coatRack();
      const meal=table('table','dining',compact ? .94 : 1.35,.76,.756,run && ((run.side+2)&3));
      if (!meal) table('table','dining',.81,.59,.75);
      if (!run || size>20) wall('cabinet',.91,.45,1.54,s.wood,'pantry');
      break;
    }
    case 'bedroom': {
      const child=floor.rooms.find(r=>roles.get(r)==='bedroom')!==room;
      const bed=(!child && wall('bed',1.69,2.06,.545,s.wood)) ||
        wall('bed',1.01,2,.545,s.wood) || wall('bed',.89,1.92,.545,s.wood);
      if (child) table('desk','study',1.16,.63,.74);
      wall('wardrobe',1.36,.6,1.98,s.wood) || wall('wardrobe',.81,.54,1.88,s.wood);
      if (bed) for (const sign of [-1,1]) {
        const night=add('cabinet',offset(bed,sign*(bed.width/2+.43),-.75),.46,.44,.55,s.wood,'night');
        if (night && (child || seed%2)) break;
      }
      if (!bed || size>21) wall('shelf',.93,.36,1.39,s.wood);
      break;
    }
    case 'bath':
      wall('tub',1.75,.78,.56,0xdce6e2) || wall('tub',.91,.9,.57,0xdce6e2,'shower');
      wall('sink',.74,.51,.82,s.front) || wall('sink',.53,.45,.82,s.front);
      wall('toilet',.46,.68,.39,0xf5f2ea);
      if (!fi || !plan.floors[0].rooms.some(r=>r.kind==='bath')) wall('washer',.61,.61,.855,0xe7e6df);
      break;
    case 'utility':
      wall('washer',.61,.61,.855,0xe7e6df);
      wall('sink',.74,.51,.82,s.front);
      wall('cabinet',1.12,.52,1.67,s.wood,'pantry');
      break;
    case 'study':
      table('desk','study',1.32,.69,.74);
      wall('shelf',1.26,.36,1.78,s.wood);
      wall('sofa',1.77,.84,.56,s.sofa);
      break;
    case 'hall':
      if (room===foyer) coatRack();
      wall('wardrobe',1.38,.55,1.91,s.wood);
      wall('shelf',.91,.37,1.36,s.wood);
      break;
    default: return false;
  }
  return true;
}

export function detailRooms({model,fi,focus,items,lights,walls,style}) {
  if (!style.house || model.damaged) return;
  decorate(model,fi,focus,items);
  if (lights && walls) taskLights(model,fi,focus,items,lights,walls,style);
}

// The table itself is the destructible slab. Simple wooden legs follow
// this exact piece on damage and unload, even outside the close-up pass.
export function legs({box:b,base:h},col) {
  const c=Math.cos(b.yaw), s=Math.sin(b.yaw);
  b.dress=[];
  for (const x of [b.hx-.068,.068-b.hx]) for (const z of [b.hz-.07,.07-b.hz])
    b.dress.push({x:b.x+c*x+s*z, z:b.z-s*x+c*z,y:b.y-b.hy-h/2,
      hx:.026,hy:h/2,hz:.026,yaw:b.yaw,col,k:1,kind:'prop'});
}
