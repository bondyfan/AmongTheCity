import { INTERIOR as I } from './config.js';
import { polygonArea } from './geo.js';
import { local } from './panel-plan.js';
import { box } from './panel-view.js';
import { detailRooms as detailHouse } from './room-detail/house.js';
import { detailRooms as detailOffice } from './room-detail/office.js';
import { roomUse } from './room-detail/scope.js';
import { decorate } from './room-detail/house/details.js';
import { taskLights } from './room-detail/house/fixtures.js';
import { commonDetail, landingDetail } from './room-detail/landing.js';
import { groundSlabs } from './room-detail/ground.js';

const halls = new Set(['corridor', 'lobby', 'pram', 'cellar']);
const contains = (r,u,v) => u >= r.u0 && u <= r.u1 && v >= r.v0 && v <= r.v1;

export function roomStyle(p, f, fi=0) {
  const use=roomUse(p,fi,f);
  if (!use) return;
  const house = p.use === 'house', office = p.use === 'office';
  const historic = p.typ === 'tenement' && !office;
  const utility = !house && !office && use!=='flats' && use!=='hotel';
  const modern = office || utility || p.nova || p.typ === 'functional';
  const n = (p.rows.seed || p.id) >>> 0;
  const [ink, dado, wood] = modern
    ? [0x36474c, 0xcbcfc9, 0xb18562]
    : house ? [0x594738, 0xe7d7bd, [0x975e39,0x77523c,0xa9744b][n%3]]
    : [[0x364c43,0x91a897,0x80472a], [0x57443a,0xc3aa8c,0x794025],
       [0x39464d,0x99aeb3,0x72432d], [0x51543d,0xb7b898,0x865434]][n%4];
  return { house, office, historic, modern, utility, wood, ink, dado,
    plaster:modern ? 0xedece4 : historic ? 0xf2e5ca : 0xf3ebdb,
    trim:historic ? 0xc4995e : modern ? 0xadb4b5 : 0xb39c77 };
}

// Use the host's local axes. The surface layer follows the actual clipped
// pieces, including short bays beside the door and holes above the stairs.
function mount(items, b, base) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  return (x,y,z,w,h,d,col,style) => {
    items.push({ x:b.x+c*x+s*z, y:base+y, z:b.z-s*x+c*z,
      hx:w/2, hy:h/2, hz:d/2, yaw:b.yaw, col, style });
  };
}

function casing(put, b, style, hasWing) {
  const w = 2*b.hx, h = I.doorH, t = 2*b.hz;
  const {wood, modern, trim} = style, frame = modern ? 'enamel' : 'veneer';
  const colour = modern ? style.ink : wood;
  for (const sign of [-1,1]) {
    put(sign*(w/2+.033),h/2,0,.071,h,t+.075,colour,frame);
    put(sign*(w/2+.066),h/2,0,.014,h,t+.091,colour,frame);
  }
  put(0,h+.036,0,w+.15,.075,t+.076,colour,frame);
  put(0,.011,0,w,.022,t+.083,trim,'brushed');
  if (!hasWing) return;
  // A leaf folded flat against its supporting wall, never across a gap.
  const x = hasWing*(w/2+.089+w/2), z = b.hz+.061;
  put(x,h/2,z,w-.025,h-.048,.041,wood,'veneer');
  for (const y of [.425,1.435]) {
    const height = y < 1 ? .57 : 1.17;
    put(x,y,z+.023,w-.21,height,.016,style.ink,'enamel');
    put(x,y,z+.034,w-.25,height-.041,.018,wood,'veneer');
  }
  const lock = x + hasWing*(w/2-.085);
  put(lock,1.013,z+.04,.059,.207,.026,style.ink,'enamel');
  put(lock,1.042,z+.067,.032,.032,.065,trim,'brushed');
  put(lock-hasWing*.06,1.042,z+.096,.15,.029,.03,trim,'brushed');
}

function furniture(put,b,s) {
  const w=b.hx*2, d=b.hz*2, h=b.hy*2;
  if (b.propType!=='whiteboard' && w>.23 && d>.23)
    put(0,-.002,0,w+.18,.002,d+.15,0x211c14,'contact');
  if (b.propType === 'mailbox') {
    // The short axis is the depth. The accessible face points into the lobby.
    const turned = w < d;
    const front = (y,z,width,height,depth,col,key) => turned
      ? put(z,y,0,depth,height,width,col,key) : put(0,y,-z,width,height,depth,col,key);
    const out = Math.min(w,d)/2;
    front(h/2, out+.008, .387,h,.023,s.ink,'enamel');
    for (let i=0;i<5;i++) {
      const cy=h*(i+.5)/5;
      front(cy,out+.021,.368,h/5-.019,.015,s.dado,'enamel');
      front(cy+.048,out+.039,.286,.054,.021,s.trim,'brushed');
      front(cy+.046,out+.052,.253,.023,.012,0x272525,'enamel');
      front(cy-.043,out+.036,.132,.037,.018,0xf5ebca,'enamel');
    }
  } else if (['wardrobe','cabinet','counter','desk','table','shelf'].includes(b.propType)) {
    put(0,h/2,0,w+.022,h+.006,d+.022,b.col,'veneer');
    put(0,h+.01,0,w+.046,.027,d+.046,s.wood,'veneer');
    if (b.propType === 'wardrobe' || b.propType === 'cabinet') {
      for (const side of [-1,1]) {
        put(0,h/2,side*(d/2+.014),.018,h,.013,0x452a1e,'veneer');
        for (const x of [-.055,.055]) put(x,.97,side*(d/2+.035),.02,.185,.033,s.trim,'brushed');
      }
    }
  } else if (b.propType === 'bed' || b.propType === 'sofa') {
    const bed = b.propType === 'bed';
    put(0,h+.014,0,w+.02,.078,d+.02,bed ? 0xc9c4a8 : s.ink,'fabric');
    if (bed) put(-w*.32,h+.104,0,w*.24,.13,d*.75,0xfaf3de,'fabric');
  }
}

// A panel may have been clipped out of the footprint entirely. A casing
// requires real jambs, and an open leaf needs an uninterrupted wall behind it.
function jambs(b, walls) {
  const c=Math.cos(b.yaw), s=Math.sin(b.yaw);
  let left=0, right=0;
  for (const a of walls) {
    if (a.yaw !== b.yaw || a.hz !== b.hz) continue;
    const dx=a.x-b.x, dz=a.z-b.z;
    if (Math.abs(dx*s+dz*c)>.005) continue;
    const u=dx*c-dz*s;
    if (Math.abs(Math.abs(u)-b.hx-a.hx)>.005) continue;
    if (u>0) right=a.hx*2;
    else left=a.hx*2;
  }
  if (Math.min(left,right)<.09) return;
  const needed = b.hx*2+.18;
  return left>needed ? -1 : right>needed ? 1 : 0;
}

function fixtures(p, floor, lid, walls, s, items, lights) {
  const top = lid[0]?.bot;
  if (!top || top-floor.y < 2.24) return;
  const under = lid.map(b=>({...local(p.fr,b.x,b.z),w:b.hx,d:b.hz}));
  const inCore = (u,v)=>p.core && (contains(p.core.shaft,u,v) || (p.lift && contains(p.lift.shaft,u,v)));
  // Dražkovická 119. Its rear wing is much narrower than the room rectangles.
  // Use the ceiling bays beside the stairs and keep the porch outside the wall.
  const vasek=s.house && p.id===164627345 && p.entrance?.i===0;
  const ground=floor===p.floors[0];
  if (vasek && ground) {
    const {u,v}=local(p.fr,p.entrance.x,p.entrance.z);
    const porch=box(p,u,floor.y+2.25,v-.66,.27,.12,.27,0xffe6bf,0,'diffuser');
    porch.room={kind:'porch',u0:u-3,u1:u+3,v0:v-4,v1:v+.04};
    items.push(box(p,u,floor.y+2.34,v-.36,.19,.075,.82,s.ink,0,'brushed'),porch);
    lights.push(porch);
  }
  // Place the stairwell fixture on the solid ceiling above the landing.
  const stair=vasek && p.core?.land && {...p.core.shaft,kind:'stair'};
  for (const room of stair ? [...floor.rooms,stair] : floor.rooms) {
    if (room.kind==='cellar') continue;
    const lobby=room.kind==='lobby', passage=room.kind==='corridor';
    const w=room.u1-room.u0, d=room.v1-room.v0, along=w>d;
    const n=passage || lobby ? Math.max(1,Math.round(Math.max(w,d)/4.3)) : 1;
    for (let i=0;i<n;i++) {
      let u=room.u0+w*(along?(i+.5)/n:.5), v=room.v0+d*(along?.5:(i+.5)/n);
      if (vasek) {
        if (room===stair) v=(p.core.land.v0+p.core.land.v1)/2;
        if (room.kind==='kitchen') [u,v]=[3.5,2];
        if (room.kind==='bath') [u,v]=ground ? [-1.5,2.75] : [-5.5,1];
        if (room.kind==='bedroom' && room.v0>0) [u,v]=[2,2];
      }
      if (room!==stair && inCore(u,v)) continue;
      if (!under.some(b=>Math.abs(u-b.u)<=b.w && Math.abs(v-b.v)<=b.d)) continue;
      const make = (y, width, height, depth, colour, key) =>
        box(p,u,top-y,v,width,height,depth,colour,along?0:Math.PI/2,key);
      const old = s.historic && (passage || lobby), long=s.office || (passage && !old);
      const width=long?.88:.37, depth=long?.195:.37;
      const drop=old ? Math.min(.38,top-floor.y-2.22) : .084;
      const lens=make(drop+.036,width,.078,depth,old?0xffdda1:s.office?0xf9fcff:0xffe9c4,'diffuser');
      if (!p._foot(lens.x,lens.z,.55) || lights.some(l=>Math.hypot(l.x-lens.x,l.z-lens.z)<1.9)) continue;
      if (walls.some(b=>{
        const c=Math.cos(b.yaw), t=Math.sin(b.yaw), dx=lens.x-b.x, dz=lens.z-b.z;
        return Math.abs(dx*c-dz*t)<b.hx+.48 && Math.abs(dx*t+dz*c)<b.hz+.48;
      })) continue;
      if(old) {
        items.push(make(.032,.225,.064,.225,s.ink,'round'),make(drop/2,.037,drop,.037,s.trim,'round'));
      }
      items.push(make(drop-.019,width+.04,.066,depth+.04,s.trim,old?'round':'brushed'),lens);
      items.push(make(.012,width+.94,.003,depth+.92,0xffdb9c,'bounce'));
      lens.room=room;
      lights.push(lens);
    }
  }
}

export function finishRooms(model, fi, focus) {
  const p=model.plan, s=roomStyle(p,model.f,fi);
  const items=[],lights=[], floor=p.floors[fi], base=floor.y;
  const ceiling=(p.floors[fi+1]?.y ?? base+p.sH)-I.slabT, height=ceiling-base;
  const walls=[],headers=[],lid=[], seen=new Set(), sign=polygonArea(p.ring)>0?1:-1;
  const tiles=[];
  const hall=floor.rooms.filter(r=>halls.has(r.kind));
  const shared=(u,v)=>!s.house && (hall.some(r=>contains(r,u,v)) || p.core && contains(p.core.shaft,u,v));
  for (const b of model.pieces) {
    if (b.dead || b.bot>ceiling+.02 || b.top<base-.02 ||
        Math.abs(b.x-focus.x)>17+b.hx+b.hz || Math.abs(b.z-focus.z)>17+b.hx+b.hz) continue;
    const w=b.hx*2, d=b.hz*2, put=mount(items,b,base);
    if (b.kind==='floor' || b.kind==='ceil') {
      if (Math.abs(b.top-base)<.002) {
        const {u,v}=local(p.fr,b.x,b.z);
        if (!fi) tiles.push([u-b.hx,v-b.hz,u+b.hx,v+b.hz]);
        const stone=s.office || s.utility || (!fi && p.use==='flats' && p.storeys>=3) || shared(u,v);
        const carpet=s.office && !shared(u,v) &&
          floor.rooms.some(r=>r.kind==='office' && contains(r,u,v));
        if (carpet) put(0,.003,0,w,.012,d,0x899497,'carpetTile');
        else put(0,.003,0,w,.012,d,stone?(s.historic?0xc0ad8e:0xafa99d):0xd8af80,stone?'aggregate':'parquet');
      } else if (Math.abs(b.bot-ceiling)<.002) {
        lid.push(b);
        put(0,height-.003,0,w,.012,d,0xf7f1e4,'plaster');
      }
    } else if (b.kind==='stair' && b.top<=ceiling+.005 && b.top>base) {
      put(0,b.top-base+.001,0,w,.018,d,0xbdae9d,'aggregate');
    } else if (b.kind==='rail' && b.bot>base && b.top<ceiling) {
      put(0,b.y-base,0,w,b.hy*2+.014,d+.016,b.hy>.04?s.wood:s.ink,b.hy>.04?'veneer':'enamel');
    } else if (b.kind==='prop' && b.propType && b.bot>=base && b.bot<ceiling) {
      if (b.common) commonDetail(mount(items,b,b.bot),b,s);
      else if (!b.household && !b.office) furniture(mount(items,b,b.bot),b,s);
    } else if (b.kind==='wall' || (b.kind==='ext' && b.leaf==='ext')) {
      const outer=b.kind==='ext', bottom=Math.max(base,b.bot)-base, high=Math.min(ceiling,b.top)-base;
      if (high-bottom<.055 || w<.04) continue;
      const key=[b.x,b.z,b.yaw,b.bot,b.hx,b.hz].join('/');
      if (seen.has(key)) continue;
      seen.add(key);
      if (!outer && Math.abs(bottom-I.doorH)<.002) headers.push(b);
      if (bottom<.01 && high>1.8) walls.push(b);
      if (!outer && d<.09) {
        put(0,high/2,0,w,high,d+.02,0xa6a198,'brushed');
        continue;
      }
      const sides=outer?[sign]:[-1,1];
      for(const side of sides) {
        const t=side*(b.hz+.06);
        const {u,v}=local(p.fr,b.x+Math.sin(b.yaw)*t,b.z+Math.cos(b.yaw)*t);
        if (outer && !p._foot(b.x+Math.sin(b.yaw)*t,b.z+Math.cos(b.yaw)*t,0)) continue;
        const skin=(y,h,a,col,style)=>put(0,y,side*(b.hz+a/2-.004),w,h,a,col,style);
        skin((bottom+high)/2,high-bottom,.016,s.plaster,'plaster');
        const dado=s.historic?1.14:.96;
        if (shared(u,v)) {
          const h=Math.min(dado,high)-bottom;
          if(h>.025) skin(bottom+h/2,h,.026,s.dado,'plaster');
          if (bottom<dado && high>dado+.045) skin(dado+.017,.042,.041,s.ink,'enamel');
        }
        if (bottom<.01) skin(.06,.12,.048,s.house?s.wood:s.ink,s.house?'veneer':'enamel');
        if (s.historic && high===height && high-bottom>.17) {
          skin(height-.074,.079,.047,0xe2d1af,'plaster');
          skin(height-.032,.058,.081,0xf5ead4,'plaster');
        }
      }
    }
  }
  for(const b of headers) {
    const wing=jambs(b,walls);
    if(wing!=null) casing(mount(items,b,base),b,s,b.hz>I.wallT*.6?0:wing);
  }
  fixtures(p,floor,lid,walls,s,items,lights);
  const detail = s.house ? detailHouse : s.office ? detailOffice : null;
  detail?.({model,fi,focus,items,lights,walls,style:s});
  if (p.use==='flats') {
    decorate(model,fi,focus,items);
    taskLights(model,fi,focus,items,lights,walls,s);
    landingDetail(model,fi,items,headers,s);
  }
  return {items,lights,walls,style:s,ground:groundSlabs(model,tiles,focus)};
}
