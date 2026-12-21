import { ARMS, validGun } from './armory.js';
import { Hands } from './handguns.js';

const vec=v=>[v.x,v.y,v.z].map(x=>Math.round(x*1000)/1000);
const valid=(v,n)=>Array.isArray(v) && v.length===3 && v.every(x=>Number.isFinite(x) && Math.abs(x)<=n);
const point=([x,y,z])=>({x,y,z});

export function weaponPose(foot) {
  if (!foot?.armed) return;
  const a=foot.arms;
  return [a.slot,Math.round(foot.pitch*1000),Math.round(a.zoom*100),Math.round(a.reloadPhase*100),Math.round(a.draw*100)];
}

export function poseShooter(r,g,dt,sounds) {
  if (!Array.isArray(g) || g.length!==5 || !validGun(g[0]) ||
      !g.every(Number.isInteger) || Math.abs(g[1])>1600 || g.slice(2).some(x=>x<0 || x>100)) return r.hands?.hide();
  const [slot,pitch,zoom,phase,draw]=g;
  if (r.warmed!==slot) { sounds?.draw(ARMS[slot]); r.warmed=slot; }
  const hands=r.hands??=new Hands();
  r.kick=Math.max(0,(r.kick||0)-dt*.11);
  hands.pose({_cit:r.cit},{slot,gun:ARMS[slot],kick:r.kick,zoom:zoom/100,draw:Math.min(24,draw)/100,reloadPhase:phase/100},pitch/1000);
}

export function combatEvent(slot,start,end,hit,indoors) {
  return {type:'shot',slot,start:vec(start),end:vec(end),inside:!!indoors,
    ...(hit && hit.material ? {mat:hit.material,normal:vec(hit.normal??hit.direction),
      stage:hit.paneStage||0,flat:!!hit.puncture} : {})};
}

// Visual and acoustic feedback only. Never invoke fire(), charge ammo,
// award loot, report crimes or trace a second, possibly different, hit.
export function hearShot(ev,r,foot,player) {
  if (!r || !foot || (ev.slot!==0 && !validGun(ev.slot)) || !valid(ev.start,1e6) || !valid(ev.end,1e6)) return;
  const a=point(ev.start),b=point(ev.end),gun=ARMS[ev.slot];
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,n=Math.hypot(dx,dy,dz);
  if (n>(gun?.range??3)+3 || n<.001 || Math.hypot(a.x-r.x,a.z-r.z)>20 ||
      Math.hypot(a.x-player.pos.x,a.z-player.pos.z)>430) return;
  if (gun) {
    r.kick=gun.kick;
    foot.sounds.fire(gun,a,!!ev.inside,true);
    if (!gun.rocket) foot.fx.fire(a,b,gun.key!==2,Math.atan2(-dx,-dz));
    foot.combat.peds?.panic(a.x,a.z,38);
    foot.world?.interiors?.palac?.visitors?.panic(a);
  }
  if (typeof ev.mat==='string' && /^(metal|glass|wood|concrete|brick|asphalt|water|snow|earth|rubber)$/.test(ev.mat) && valid(ev.normal,1.1))
    foot.fx.impact({point:b,material:ev.mat,direction:{x:dx/n,y:dy/n,z:dz/n},
      normal:point(ev.normal),paneStage:[1,2,3].includes(ev.stage)?ev.stage:0,puncture:ev.flat===true},!gun);
}
