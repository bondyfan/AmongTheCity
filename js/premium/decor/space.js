import { WALK, INTERIOR } from '../../config.js';
import { local } from '../../panel-plan.js';
import { planToWorld } from '../../interiors.js';
import { pieces, validItem } from './model.js';

export const snap = n => Math.round(n*10)/10;
const rect = (u,v,x,z) => ({u0:u-x,u1:u+x,v0:v-z,v1:v+z});
const inside = (a,b,pad=0) => a.u>=b.u0-pad && a.u<=b.u1+pad && a.v>=b.v0-pad && a.v<=b.v1+pad;
export const overlaps = (a,b,gap=0) => a.u0<b.u1+gap && a.u1>b.u0-gap && a.v0<b.v1+gap && a.v1>b.v0-gap;
export function bounds({type,u,v,r}) {
  const [,w,d]=pieces[type];
  return rect(u,v,(r%2?d:w)/2,(r%2?w:d)/2);
}

function occupied(fr,b) {
  const {u,v}=local(fr,b.x,b.z);
  const c=Math.abs(Math.cos(b.yaw-fr.yaw)), s=Math.abs(Math.sin(b.yaw-fr.yaw));
  return rect(u,v,c*b.hx+s*b.hz,s*b.hx+c*b.hz);
}

// Use the same slab, openings, fixtures and axes as the walk controller.
// No model is prepared here. The caller must be in an already streamed home.
export function makeSpace(model,home,fi) {
  const plan=model.plan, {fr}=plan, floor=plan.floors[fi];
  const unit=floor?.units?.find(a=>a.door.id===home.flat);
  if (!floor || (home.flat && !unit) || model.damaged || model.roomsHidden) return null;
  const area=unit ?? rect(0,0,fr.hu,fr.hv);
  const blocks=[], clear=[], doors=[], walls=[], slabs=[];
  for(const b of model.pieces) {
    if (b.dead || b.top<floor.y-.005 || b.bot>floor.y+plan.sH-.2) continue;
    if (b.kind==='floor' && Math.abs(b.top-floor.y)<.005) {
      const tile=occupied(fr,b);
      if(overlaps(tile,area)) slabs.push(tile);
      continue;
    }
    if (!['prop','wall','ext','lin','stair','rail'].includes(b.kind)) continue;
    const r=occupied(fr,b);
    if (!overlaps(r,area,.18)) continue;
    if (b.kind==='wall' || b.kind==='lin' || b.kind==='ext' && b.leaf==='ext') walls.push(b);
    if (b.bot<floor.y+2.03 && b.top>floor.y+.04) blocks.push(r);
  }
  for(const r of [floor.entryPath,plan.core?.shaft,plan.lift?.shaft,...floor.open ?? []])
    if (r && overlaps(r,area)) clear.push(r);
  for(const w of floor.walls) {
    if(w.sill != null) continue;
    const du=w.u1-w.u0,dv=w.v1-w.v0;
    for(const [a,b] of w.gaps) {
      const u=w.u0+du*(a+b)/2, v=w.v0+dv*(a+b)/2;
      if (!inside({u,v},area,.02)) continue;
      clear.push(rect(u,v,du ? Math.abs(du)*(b-a)/2+.12 : .8,dv ? Math.abs(dv)*(b-a)/2+.12 : .8));
      doors.push({u,v});
    }
  }
  if(unit) {
    const {door,side}=unit;
    clear.push(rect(door.u,door.v+side*.77,door.width/2+.17,.78));
    doors.push({u:door.u,v:door.v+side*.7});
  } else if(!fi && plan.entrance) {
    const {x,z,nx,nz,w}=plan.entrance;
    const p=local(fr,x-.98*nx,z-.98*nz);
    clear.push(rect(p.u,p.v,w/2+.1,w/2+.1));
    doors.push(p);
  }
  const ceiling=(plan.floors[fi+1]?.y ?? floor.y+plan.sH)-INTERIOR.slabT-floor.y;
  return {model,plan,fi,unit,area,floor,blocks,clear,walls,slabs,doors,ceiling};
}

export function fits(space,item,items,skip=-1,player) {
  if(!validItem(item)) return 'Neplatný kus nábytku.';
  const {area,blocks,clear,plan,ceiling,unit}=space;
  const a=bounds(item);
  if(a.u0<area.u0+.15 || a.u1>area.u1-.15 || a.v0<area.v0+.15 || a.v1>area.v1-.15 ||
    pieces[item.type][3]+.12>ceiling) return 'Zasahuje mimo byt.';
  if(!unit && plan._foot) {
    for(const u of [a.u0,item.u,a.u1]) for(const v of [a.v0,item.v,a.v1]) {
      const {x,z}=planToWorld(plan.fr,u,v,{});
      if(!plan._foot(x,z,INTERIOR.extT+INTERIOR.linT+.04)) return 'Přesahuje obvod domu.';
    }
  }
  if(clear.some(b=>overlaps(a,b,.04))) return 'Nech volné dveře a schody.';
  if(blocks.some(b=>overlaps(a,b,.055))) return 'V cestě je zeď nebo pevné vybavení.';
  if(items.some((b,i)=>i!==skip && !b.stored && overlaps(a,bounds(b),.045))) return 'Tady už něco stojí.';
  if(player && inside(player,a,WALK.radius+.07)) return 'Tady stojíš. Zkus jiné místo.';
  return '';
}

// Preserve paths which currently exist. Real houses can contain inaccessible
// service shafts, so do not require a route to every nominal room in the plan.
export function blocksExit(space,items,skip,player,candidate) {
  const {area,doors}=space;
  const pitch=Math.max(.14,(area.u1-area.u0)/160,(area.v1-area.v0)/160);
  const width=Math.ceil((area.u1-area.u0)/pitch), depth=Math.ceil((area.v1-area.v0)/pitch);
  const index=({u,v})=>Math.round((u-area.u0)/pitch-.5)+width*Math.round((v-area.v0)/pitch-.5);
  const cells=new Uint8Array(width*depth), queue=new Int32Array(cells.length);
  const mark=(b,pad)=>{
    const x0=Math.max(0,Math.ceil((b.u0-area.u0-pad)/pitch-.5));
    const x1=Math.min(width-1,Math.floor((b.u1-area.u0+pad)/pitch-.5));
    const z0=Math.max(0,Math.ceil((b.v0-area.v0-pad)/pitch-.5));
    const z1=Math.min(depth-1,Math.floor((b.v1-area.v0+pad)/pitch-.5));
    if(x1>=x0) for(let j=z0;j<=z1;j++) cells.fill(1,j*width+x0,j*width+x1+1);
  };
  // The player's centre cannot run down the very edge of the floor.
  for(const u of [area.u0,area.u1]) mark({...area,u0:u,u1:u},WALK.radius);
  for(const v of [area.v0,area.v1]) mark({...area,v0:v,v1:v},WALK.radius);
  for (const b of space.blocks) mark(b,WALK.radius);
  items.forEach((b,i)=>{ if(i!==skip && !b.stored) mark(bounds(b),WALK.radius); });
  const targets=doors.filter(p=>inside(p,area,-.2)).map(index);
  const start=index(player);
  function walk(flag) {
    let n=0;
    const visit=i=>{ if(cells[i]!==1 && cells[i]!==flag) { cells[i]=flag; queue[n++]=i; } };
    visit(start);
    for(let i=0;i<n;i++) {
      const q=queue[i];
      if(q%width) visit(q-1);
      if(q%width!==width-1) visit(q+1);
      if(q>=width) visit(q-width);
      if(q<cells.length-width) visit(q+width);
    }
    return targets.filter(i=>cells[i]===flag).length;
  }
  if(!targets.length || !inside(player,area,-.1)) return false;
  const before=walk(2);
  mark(bounds(candidate),WALK.radius);
  return before>walk(3);
}

export function initialLayout(space) {
  const items=[], layout={floor:0,wall:0,light:2,items};
  const {unit}=space;
  if(!unit) return layout; // Detached homes already have built-in furniture.
  const {door,side,span,depth}=unit, r=span/2;
  const fromDoor=side>0 ? 2 : 0;
  function place(type,x,z,turn) {
    const a={type,u:snap(door.u+x),v:snap(door.v+side*z),r:turn};
    if(fits(space,a,items)) return false;
    items.push(a);
    return true;
  }
  const end=depth-.32;
  place('bed',-r+.95,end-1.04,fromDoor^2) || place('single',-r+.72,end-.98,fromDoor^2);
  place('kitchen',r-1.05,.63,fromDoor);
  place('wardrobe',-r+.83,.59,fromDoor) || place('wardrobe',r-.59,1.77,3);
  place('sofa',r-.72,end-.96,3) || place('chair',r-.68,end-.46,3);
  place('table',r-1.92,end-.96,3);
  place('lamp',r-.53,end-2.22,3) || place('plant',r-.58,end-2.4,3);
  return layout;
}

// A changed floor plan should keep the player's saved pieces recoverable.
// Only omit them from the 3D scene, never replace the original save on read.
export function reconcile(space,layout,guest) {
  const items=[];
  for(const a of layout.items) {
    const blocked=!a.stored && (fits(space,a,items,-1,guest) || guest && blocksExit(space,items,-1,guest,a));
    items.push(blocked ? {...a,stored:true} : a);
  }
  return {...layout,items};
}
