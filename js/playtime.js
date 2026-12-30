import * as THREE from 'three';
import { PLAYER_SCALE } from './config.js';
import { climate, sunHeight } from './climate.js';
import { hash32, rnd01 } from './crowdsites.js';
import { makeCitizen } from './citizen.js';
import { avatar, peopleReady } from './characters/avatars.js';
import { dayAt, isWeekend } from './dayrhythm.js';
import { tod, worldT } from './worldclock.js';
import { PlaySites, playHeight } from './play-sites.js';

const ease = t => t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
const mix = (x,y,k) => x+(y-x)*k;
const lateral = (seed,i) => (rnd01(hash32(seed,i,3))-.5)*.67;
const radius = .108;
function point(s,out,u,v) {
  out.x = s.x+s.dx*u-s.dz*v;
  out.z = s.z+s.dz*u+s.dx*v;
  return out;
}

// Each pass starts at the last receiver's touch. Alternate a rolling
// ball with short, progressively lower bounces, then a soft trap. Players
// back up after their kick and jog in to meet the next one.
export function passAt(s,time,out) {
  const {seed} = s;
  const period = 2.45 + .98*rnd01(hash32(seed,6));
  const phase = time + rnd01(seed)*7, n = Math.floor(phase/period), t = phase-n*period;
  const side = n&1 ? 1 : -1;
  const reach = s.a-1.6;
  const flight = .86 + rnd01(hash32(seed,n,7))*.68;
  const u = Math.min(1,t/flight);
  const progress = u*(1.38-.38*u);
  const a = lateral(seed,n), b = lateral(seed,n+1);
  point(s,out,side*reach*(1-2*progress),mix(a,b,progress));
  const loft = rnd01(hash32(seed,n,8));
  let elapsed = t, h = 0;
  if (loft > .34) {
    for (let d=flight*(.32+.25*loft);d>.084;d*=.52) {
      if (elapsed < d) { h = 4.905*elapsed*(d-elapsed); break; }
      elapsed -= d;
    }
  }
  out.h = h;
  out.spin = (side*reach*(1-2*progress))/radius;
  for (let i=0;i<2;i++) {
    const player = out.players[i], sign = i ? 1 : -1, kicking = sign === side;
    const age = kicking ? t : t-period;
    const reset = kicking ? ease((t-.18)/.77) : 1-ease((t-flight+.43)/.93);
    const offset = kicking ? mix(a,lateral(seed,n+2),ease((t-.44)/(period+.25))) :
      mix(lateral(seed,n-1),b,ease((t+period-.44)/(period+.25)));
    const lead = .31+reset*(.61+.19*rnd01(hash32(seed,kicking ? n : n-1,4)));
    point(s,player,sign*(reach+lead),offset-sign*.072);
    player.side = sign;
    player.kick = ease((age+.12)/.24)*ease((.49-age)/.37);
    player.draw = ease((age+.49)/.19)*ease(-age/.24);
    player.back = kicking;
  }
  return out;
}

function ballMesh(seed) {
  const geo = new THREE.IcosahedronGeometry(radius,5);
  const p = geo.attributes.position, colours = [];
  const base = new THREE.IcosahedronGeometry(1,0), points = base.attributes.position;
  const trim = new THREE.Color((seed&1) ? 0x103686 : 0xaa2923);
  const body = new THREE.Color(0xfff0cc);
  for (let i=0;i<p.count;i++) {
    let d = 0;
    for (let j=0;j<points.count;j++)
      d = Math.max(d,points.getX(j)*p.getX(i)+points.getY(j)*p.getY(i)+points.getZ(j)*p.getZ(i));
    const col = d>radius*.945 ? trim : body;
    colours.push(col.r,col.g,col.b);
  }
  base.dispose();
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  const ball = new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.7}));
  ball.castShadow = true;
  return ball;
}

function child(scene,seed,id) {
  const height = 1.24+.19*rnd01(hash32(seed,1));
  const c = makeCitizen({avatar:id,role:'child',height,seed});
  c.group.scale.setScalar(PLAYER_SCALE);
  c.group.name = 'Hra s míčem / '+id;
  scene.add(c.group);
  return { c, stride:0, first:true, sample:{} };
}

function move(world,s,p,q,dt,alarm,detail) {
  const c = p.c, group = c.group, j = c.parts;
  const d = p.first ? 0 : Math.hypot(group.position.x-q.x,group.position.z-q.z);
  const speed = d/Math.max(.001,dt);
  const y = playHeight(world,s.field,q.x,q.z);
  group.position.set(q.x,y,q.z);
  const dx = -s.dx*q.side, dz = -s.dz*q.side;
  group.rotation.y = Math.atan2(-dx,-dz);
  p.first = false;
  if (speed>.16 && speed<4) {
    p.stride += d;
    p.sample.speed = speed;
    p.sample.metres = d;
    c.walk(p.stride*1.6,Math.min(speed,.99),speed>1.55 ? 1 : 0,speed,q.back,p.sample);
  } else c.standPose();
  // Walking updates arm swing, but leaves the lateral angles untouched.
  // Clear them when we stop overriding the gait so the far batch can take over.
  const pose = detail && !c.state?.far;
  j.armL.rotation.z = pose ? -.15-.57*q.kick : 0;
  j.armR.rotation.z = pose ? .14+.46*q.draw : 0;
  if (!pose) return;
  const kick = q.kick, draw = q.draw;
  j.head.rotation.x -= .18+.14*kick;
  j.chest.rotation.x -= .07+.06*draw;
  j.legR.rotation.x += .87*kick-.39*draw;
  j.kneeR.rotation.x -= .18*kick+.82*draw;
  j.footR.rotation.x -= .24*draw;
  if (alarm) {
    const angle = Math.atan2(q.x-alarm.x,q.z-alarm.z)-group.rotation.y;
    j.head.rotation.y = Math.max(-1,Math.min(1,Math.atan2(Math.sin(angle),Math.cos(angle))));
    j.head.rotation.x = 0;
    j.chest.rotation.x = -.3;
    j.elbowL.rotation.x = j.elbowR.rotation.x = 1.3;
  }
}

function intruder(s,th) {
  const close = (p,pad) => {
    const x = p.x-s.x, z = p.z-s.z;
    return Math.abs(x*s.dx+z*s.dz)<s.a+pad && Math.abs(z*s.dx-x*s.dz)<s.b+pad;
  };
  if (close(th,th.inCar ? 4 : .4)) return th;
  for (const car of th.cars ?? []) if (close(car,Math.max(3,(car.len || 4)/2+1))) return car;
  for (const p of th.peds ?? []) if (close(p,.15)) return p;
  return null;
}

export function playWeather(hour,sky=climate) {
  return hour>=8 && hour<=20.25 && (!sky.solar || sunHeight(sky.solar,hour)>.025)
    && sky.rain<.08 && sky.flakes<.04 && sky.snow<.22 && sky.fog<.68 && sky.wet<.65;
}

export class Playtime {
  constructor(scene,world) {
    this.scene = scene;
    this.world = world;
    this.sites = new PlaySites(world);
    this.next = 0;
  }
  scare(x,z,r) {
    const s = this.spot;
    if (s && (s.x-x)**2+(s.z-z)**2 < (r+s.a)**2) this.alarm = {x,z,until:worldT()+4};
  }
  start(s) {
    this.spot = s;
    const ids = s.seed&1 ? ['cf01','cm01'] : ['cm01','cf01'];
    this.kids = ids.map((id,i)=>child(this.scene,hash32(s.seed,i),id));
    this.ball = ballMesh(s.seed);
    this.axis = new THREE.Vector3(s.dz,0,-s.dx);
    this.scene.add(this.ball);
    this.pose = { players:[{},{}] };
    this.delay = 0;
  }
  update(dt,focus,th,peds) {
    const world = this.world;
    if (!world?.city?.chunkIndex || !world.terrain) return;
    if (!peds?.max) { this.dispose(); return; }
    const now = worldT();
    if (now >= this.next || now < this.next-1 || (focus.x-this.x)**2+(focus.z-this.z)**2 > 18**2) {
      this.next = now+.79;
      this.x = focus.x; this.z = focus.z;
      const hour = tod()*24;
      const ready = playWeather(hour) && peopleReady() && avatar('cf01') && avatar('cm01');
      const sites = ready ? this.sites.nearby(focus,hour,isWeekend(now),dayAt(now)) : [];
      const ban = peds.keepOut;
      const available = s => !ban || (s.x-ban.x)**2+(s.z-ban.z)**2 > (ban.r+s.a)**2;
      if (this.spot && (!sites.includes(this.spot) || !available(this.spot))) this.dispose();
      if (!this.spot) {
        const s = sites.find(q=>available(q) && (q.x-focus.x)**2+(q.z-focus.z)**2<72**2);
        if (s) this.start(s);
      }
    }
    const s = this.spot;
    if (!s) return;
    const risk = intruder(s,th);
    if (risk) this.alarm = {x:risk.x,z:risk.z,until:Math.max(now+.68,this.alarm?.until ?? 0)};
    const alarm = this.alarm?.until > now ? this.alarm : null;
    // In a local interruption hold the ball on the ground, clear the lane
    // and blend back to the shared phase after the hazard passes.
    const pose = passAt(s,now,this.pose);
    if (alarm && !this.delay) {
      this.stopX = pose.x; this.stopZ = pose.z; this.stopSpin = pose.spin;
      this.retreat = (s.dx*(alarm.z-s.z)-s.dz*(alarm.x-s.x))>0 ? -.58 : .58;
    }
    const blend = this.delay = Math.max(0,Math.min(1,this.delay+dt*(alarm ? 2.2 : -1.35)));
    const detail = (s.x-focus.x)**2+(s.z-focus.z)**2 < 38**2;
    for (let i=0;i<2;i++) {
      const q = pose.players[i];
      if (blend) {
        const u = q.side*(s.a-.53), v = this.retreat;
        q.x = mix(q.x,s.x+s.dx*u-s.dz*v,blend);
        q.z = mix(q.z,s.z+s.dz*u+s.dx*v,blend);
        q.kick *= 1-blend; q.draw *= 1-blend;
      }
      move(world,s,this.kids[i],q,dt,alarm,detail);
    }
    if (blend) {
      pose.x = mix(pose.x,this.stopX,blend); pose.z = mix(pose.z,this.stopZ,blend);
      pose.spin = mix(pose.spin,this.stopSpin,blend);
    }
    this.ball.position.set(pose.x,playHeight(world,s.field,pose.x,pose.z)+radius+pose.h*(1-blend),pose.z);
    this.ball.quaternion.setFromAxisAngle(this.axis,pose.spin);
  }
  dispose() {
    if (!this.spot) return;
    for (const p of this.kids) p.c.dispose();
    this.ball.removeFromParent();
    this.ball.geometry.dispose();
    this.ball.material.dispose();
    this.spot = this.kids = this.ball = this.alarm = null;
  }
}
