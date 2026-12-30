// The same horizontal envelope drives the preview, the final check and peer reservations.
import { CAR_KINDS, kindOf } from './vehicles.js';
import { hullParts } from './carhull.js';
import { footprintClear } from './parkspot.js';
import { tilesReady } from './startplace.js';
import { CHUNK, PLAYER_SCALE } from './config.js';
import { bikeKinds, spawnBikeType } from './bike-spawn.js';
import { clearance } from './bikedrive.js';
import { MX } from './motocross/spec.js';

// Keep the default car first and the small vehicles together in the picker.
export const spawnKinds = [...new Set([CAR_KINDS[0], 'golf4', 'picasso', ...bikeKinds,
  ...CAR_KINDS, 'roadster', 'heli', 'gripen', 'silvia', 'rx7'])];
export const aircraft = k => k === 'heli' || k === 'gripen';

export function envelope(kind) {
  // Include the swept rotor, tail rotor and the nose probe. The fighter's
  // boarding width only describes its fuselage.
  if (kind === 'heli') return { len: 10, wid: 7.8, tall: 2.8 };
  if (kind === 'gripen') return { len: 15, wid: 8.6, tall: 4.6 };
  if (spawnBikeType(kind) === MX) return { len: 2.45, wid: 1.1, tall: 2 };
  if (kind === 'bike') return { len: 2.1, wid: .95, tall: 2 };
  const k = kindOf(kind);
  // Physics dimensions omit mirrors and can be asymmetric about the origin.
  return { len: k.len + .32, wid: k.wid + .56, tall: k.len >= 7 ? 3.5 : 2.2 };
}

export function spawnPose(world, kind, x, z, heading) {
  const y = aircraft(kind) ? world.heightAt(x,z) : world.surfaceY(x,z)?.y;
  return { kind, x, y, z, heading, ...envelope(kind) };
}

// Separating axes of two full boxes. Keep a little clearance even at the
// corners and after rounding for the wire. Articulated vehicles have two boxes.
export function touches(a, b) {
  if (Math.abs(a.x-b.x)>40 || Math.abs(a.z-b.z)>40) return false;
  if (a.y > b.y + (b.tall ?? 4.6) + .25 || b.y > a.y + a.tall + .25) return false;
  const c=Math.cos(a.heading), s=Math.sin(a.heading), hw=a.wid/2, hl=a.len/2;
  const parts=[], count=hullParts(b,parts);
  for (let i=0; i<count; i++) {
    const p=parts[i], x=p.x-a.x, z=p.z-a.z;
    const cos=Math.abs(c*p.ch+s*p.sh), sin=Math.abs(s*p.ch-c*p.sh);
    if (Math.abs(x*c-z*s) > hw + p.hw*cos + p.hl*sin + .15) continue;
    if (Math.abs(x*s+z*c) > hl + p.hl*cos + p.hw*sin + .15) continue;
    if (Math.abs(x*p.ch-z*p.sh) > p.hw + hw*cos + hl*sin + .15) continue;
    if (Math.abs(x*p.sh+z*p.ch) > p.hl + hl*cos + hw*sin + .15) continue;
    return true;
  }
  return false;
}

function occupied(p, ctx) {
  const { vehicles, ghosts, helis, fighters, net, bikes, waterPlay, trains, player } = ctx;
  const near = v => Math.abs(v.x-p.x)<40 && Math.abs(v.z-p.z)<40;
  const car = v => near(v) && v.mesh?.visible !== false &&
    touches(p, { x:v.x, y:v.y, z:v.z, heading:v.heading, _tr:v._tr,
      len:v.len+.32, wid:v.wid+.56, tall:v.len>6 ? 4.5 : 2.4 });
  for (const v of vehicles.cars) if (car(v)) return true;
  for (const v of ghosts?.proxies() ?? []) if (car(v)) return true;
  const air = (v,k) => near(v) && v.mesh?.visible !== false &&
    touches(p,{x:v.x, y:v.y-(k==='gripen'?1.35:0), z:v.z, heading:v.heading, ...envelope(k)});
  for (const v of helis) if (air(v,'heli')) return true;
  for (const v of fighters) if (air(v,'gripen')) return true;
  const extra=[];
  ctx.trams?.crashInto(extra,p.x,p.z);
  ctx.dealer?.hulls(c=>extra.push(c));
  if (extra.some(car)) return true;
  for (const t of trains?.trains ?? []) for (const v of t.cars) {
    if (near(v.mesh.position) && touches(p,{...v.mesh.position,heading:v.mesh.rotation.y,len:v.len,wid:3.5})) return true;
  }
  for (const v of waterPlay?.boats ?? []) {
    if (near(v) && touches(p,{x:v.x,y:v.y,z:v.z,heading:v.heading,len:v.type.len,wid:v.type.beam})) return true;
  }
  const person = (v, len=1) => v && near(v) &&
    touches(p,{x:v.x,y:v.y,z:v.z,heading:v.heading,len,wid:1,tall:2});
  if (person(player.pos) || person(bikes?.active,2)) return true;
  for (const v of bikes?.shown ?? []) if (person(v,2)) return true;
  for (const v of ctx.cyclists?.riders ?? []) if (person(v,2)) return true;
  for (const v of ctx.peds?.peds ?? []) if (person(v)) return true;
  for (const r of net?.remotes.values() ?? []) {
    if (person(r) || person(r.cycle,2)) return true;
    const v=r.state?.veh;
    if (!v || !near(v)) continue;
    if (v.k==='heli' || v.k==='jet') {
      if (air({x:v.x,y:v.y,z:v.z,heading:v.h},v.k==='jet'?'gripen':'heli')) return true;
    } else if (v.k==='car' && touches(p,{x:v.x,y:v.y,z:v.z,heading:v.h,...envelope(v.kd)})) return true;
  }
  return false;
}

const loading = 'Načítám okolí';
const obstacle = 'V cestě je překážka';

// Return the reason placement is blocked, or an empty string. Only mutate
// disposable probes, never the pose which the player will confirm.
export function spawnBlock(ctx, p) {
  const { world }=ctx, { x,y,z,heading:h,len,wid,tall,kind }=p;
  const reach=Math.hypot(len,wid)/2+1;
  if (![x,y,z,h].every(Number.isFinite) || !tilesReady(world.city,x,z,reach)) return loading;
  if (world.built) {
    for (let i=Math.floor((x-reach)/CHUNK); i<=Math.floor((x+reach)/CHUNK); i++)
      for (let j=Math.floor((z-reach)/CHUNK); j<=Math.floor((z+reach)/CHUNK); j++)
        if (!world.built.has(i+','+j)) return loading;
  }
  if (occupied(p,ctx)) return 'Místo je obsazené';
  const type=spawnBikeType(kind);
  if (type!==null && !clearance(ctx,{type,y,scale:PLAYER_SCALE},x,z,h)) return obstacle;
  if (!footprintClear(world.city,x,z,h,len,wid,{lanes:false,rails:true,clearance:tall})) return obstacle;
  const c=Math.cos(h), s=Math.sin(h);
  for (const l of [-len/2,0,len/2]) for (const w of [-wid/2,0,wid/2]) {
    const px=x+l*s+w*c, pz=z+l*c-w*s;
    if (world.terrain?.ready && !world.terrain.ready(px,pz)) return loading;
    const ground=aircraft(kind) ? world.heightAt(px,pz) : world.surfaceY(px,pz,y)?.y;
    if (!Number.isFinite(ground)) return loading;
    if (Math.abs(ground-y) > .45) return 'Příliš nerovný terén';
  }
  // Cover each cell of the rectangle by its circumscribed disc. No holes
  // between probes, even for a bollard inside a long vehicle or under a wing.
  const nl=Math.ceil(len/1.5), nw=Math.ceil(wid/1.5);
  const radius=Math.hypot(len/nl,wid/nw)/2+.05;
  const opts={aboveY:y+.1, yLo:y, yHi:y+tall, profile:aircraft(kind)||bikeKinds.includes(kind)?null:kindOf(kind)};
  for (let i=0;i<nl;i++) for (let j=0;j<nw;j++) {
    const l=((i+.5)/nl-.5)*len, w=((j+.5)/nw-.5)*wid;
    const q={x:x+l*s+w*c, z:z+l*c-w*s};
    if (world.collide(q,radius,opts)) return obstacle;
  }
  return '';
}
