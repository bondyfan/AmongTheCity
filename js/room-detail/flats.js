import { programme, placement, offset } from './house/placement.js';
import { legs } from './house.js';
import { family } from './house/family.js';

const plans = new WeakMap();

// Store one household palette per front door. A room's use is determined
// when its unit is subdivided, before clipping against the real outline.
function unitPlan(plan,floor,fi) {
  const {doors}=programme(plan,floor,fi);
  const families=new Map();
  for (const room of floor.rooms) {
    const unit=room.flat;
    if (!unit || families.has(unit)) continue;
    const seed=(plan.rows.seed ^ Math.imul(fi+1,81239) ^ Math.imul(unit,49157))>>>0;
    families.set(unit,family({rows:{seed},id:plan.id,typ:plan.typ,nova:plan.nova}));
  }
  return {doors,families};
}

// The visible case, physics and damage all share the same box. Near detail
// only dresses these pieces, it never places another set in the room.
export function furnishFlat(ctx) {
  const {out,plan,floor,room,fi}=ctx;
  let cache=plans.get(floor);
  if (!cache) { cache=unitPlan(plan,floor,fi); plans.set(floor,cache); }
  const s=cache.families.get(room.flat);
  const seed=((s?.seed ?? plan.id)+fi*19+floor.rooms.indexOf(room)*13)>>>0;
  const {add,wall}=placement(ctx,cache.doors,seed);
  if (!s) return shared(room,wall,seed,fi);
  const start=out.length;
  const area=(room.u1-room.u0)*(room.v1-room.v0);

  function kitchen() {
    let run;
    for (let n=area>16 ? 4 : 3;n>=2 && !run;n--)
      run=wall('counter',n*.6,.635,.86,s.wood);
    if (!run) return;
    for (const side of [-1,1]) {
      if (add('fridge',offset(run,side*(run.width/2+.39),.015),.62,.65,1.79,0xdedbd1)) return run;
    }
    wall('fridge',.6,.59,1.68,0xcccfc7);
    return run;
  }

  function table(name,variant,side) {
    const study=name==='desk';
    const width=area>14 ? 1.16 : .85;
    const t=wall(name,width,.66,.073,s.wood,variant,side,.68);
    if (!t) return;
    legs(t,s.wood);
    for (const dir of [-1,1]) {
      const c=add('chair',offset(t,dir*(width/2+.315),.05,dir===1 ? 3 : 1),
        .44,.45,.085,s.sofa,'chair',.38);
      if (c) { legs(c,s.wood); if (study) break; }
    }
  }

  switch (room.kind) {
    case 'living': {
      const sofa=wall('sofa',area>15?2.16:1.75,.85,.56,s.sofa) ||
        wall('sofa',1.23,.78,.56,s.sofa);
      if (room.kitchenette) kitchen();
      if (sofa) {
        const tv=wall('tv',1.23,.37,.56,s.wood,'media',(sofa.side+2)&3);
        if (!tv || area>19) wall('shelf',.93,.34,1.6,s.wood);
        if (area>13) {
          const t=add('table',offset(sofa,0,1.67),.98,.51,.065,s.wood,'coffee',.39);
          if (t) legs(t,s.wood);
        }
      }
      if (area>24 && room.kitchenette) table('table','dining');
      break;
    }
    case 'kitchen':
      kitchen();
      table('table','dining');
      if (area>14) wall('cabinet',.87,.43,1.68,s.wood,'pantry');
      break;
    case 'bedroom': {
      const bed=wall('bed',1.58,2,.545,s.wood) ||
        wall('bed',.95,1.95,.545,s.wood);
      if (area>15 || (area>10 && seed%3===0)) table('desk','study');
      wall('wardrobe',1.24,.57,1.95,s.wood) || wall('wardrobe',.79,.52,1.82,s.wood);
      if (bed) for (const dir of [-1,1])
        if (add('cabinet',offset(bed,dir*(bed.width/2+.43),-.725),.46,.425,.55,s.wood,'night')) break;
      break;
    }
    case 'bath':
      wall('tub',1.66,.74,.56,0xe6e5db) || wall('tub',.91,.9,.57,0xe8edeb,'shower');
      wall('sink',.59,.48,.82,s.front);
      wall('toilet',.46,.68,.39,0xf5f2ea);
      wall('washer',.61,.61,.855,0xe4e3df);
      break;
    default: return false;
  }
  if (out.length===start) wall('shelf',.67,.31,1.32,s.wood);
  for (let i=start;i<out.length;i++) {
    out[i].household.flatStyle=s;
    out[i].flat=room.flat;
  }
  return true;
}

// A narrow garage may reject both the car and the legacy shelf. Use
// the same clearance checks as the cellar only if nothing was placed.
export function furnishStorage(ctx) {
  const {plan,floor,fi,room}=ctx;
  const seed=(plan.id+fi*19+floor.rooms.indexOf(room)*13)>>>0;
  const doors=programme(plan,floor,fi).doors;
  // The mapped hall includes the independent workshop office. Reserve
  // that footprint as well as the actual entrance and a central aisle.
  const office=floor.rooms.find(r=>r.kind==='office');
  if (office) doors.push({u:office.u0,v:office.v0,clear:office});
  const {add,wall}=placement(ctx,doors,seed);
  if (room.kind==='hall') {
    const w=room.u1-room.u0,d=room.v1-room.v0;
    const columns=Math.min(6,Math.floor((w-2)/4.3));
    const rows=Math.min(5,Math.floor((d-2)/4.1));
    for (let i=0;i<columns;i++) for (let j=0;j<rows;j++) {
      const u=room.u0+w*(i+.5)/columns,v=room.v0+d*(j+.5)/rows;
      if (Math.abs(u)<2.8 || Math.abs(v)<1.9) continue;
      const h=Math.min(plan.sH-.86,2.38);
      const rack=add('rack',{u,v,side:v>0 ? 0 : 2},3.12,.93,h,0x806447);
      if (rack) markShared(rack,fi,seed+i+j);
    }
  }
  shared({kind:'cellar'},wall,seed,fi);
}

function markShared(part,fi,seed) {
  delete part.box.household;
  part.box.common={fi,seed};
}

function shared(room,wall,seed,fi) {
  const fit=(type,w,d,h,col,y=.017)=>{
    const part=wall(type,w,d,h,col,type,undefined,y);
    if (part) markShared(part,fi,seed);
    return part;
  };
  switch (room.kind) {
    case 'lobby':
      fit('mailbox',1.28,.21,.94,0x424e50,.64) || fit('mailbox',.77,.2,.9,0x474e4c,.69);
      fit('whiteboard',.94,.075,.71,0x674432,1.04);
      return true;
    case 'pram':
      fit('bike',1.68,.37,.39,0x535f61,.34);
      fit('pram',.91,.51,.55,0x485763,.22);
      fit('shelf',.87,.36,1.47,0x94714f);
      return true;
    case 'cellar':
      fit('shelf',1.24,.39,1.58,0x84644a) || fit('crate',.69,.55,.72,0x966948);
      if (seed&1) fit('crate',.71,.56,.63,0x916d50);
      return true;
    case 'corridor':
      // Leave both directions of travel free. Shallow fittings only.
      if (room.u1-room.u0>4.5) fit('fireext',.24,.225,.61,0xaf3523,.53);
      return true;
    default: return false;
  }
}
