import { Vector3 } from 'three';
import { indoorNight } from '../indoor-light/core.js';
import { smokeBatch } from './smoke-sprites.js';
import { fireAudio } from './smoke-audio.js';

const clamp = x => Math.max(0, Math.min(1, x));
const range = (a,b) => a + (b-a)*Math.random();
const distance = (p,eye) => Math.hypot(p.x-eye.x,p.y-(eye.y ?? 0),p.z-eye.z);
const MAX_PLUMES = 6;

function emit(batch, s, heat, steam, spark, age = 0) {
  const p = batch.take();
  if (!p) return;
  const fire = s.fire;
  const scale = fire.vehicle ? .5 : .68 + .52 * clamp(fire.radius / 7);
  const a = range(0,Math.PI*2), r = scale * range(.15,steam || spark ? 2.45 : 1.65);
  const power = spark ? range(.7,3.8) : range(.3,1.2);
  const wave = s.offset + (fire.age-age)*1.84;
  p.x = fire.x + Math.cos(a)*r;
  p.z = fire.z + Math.sin(a)*r;
  // The trace hits the wall above the seat of the fire. Start vapour
  // against the wet debris, with soot emerging higher up through the heat.
  const rise = steam ? .15 : spark ? range(.36,1.5) : range(1.1,2.4);
  p.y = s.base + rise*scale;
  p.vx = Math.cos(a) * power + .83*Math.sin(wave);
  p.vz = Math.sin(a) * power + .97*Math.cos(wave);
  p.vy = spark ? range(3.2,8.7) : (steam ? 3.2 : 2 + 3.8*heat) * range(.78,1.17);
  p.t = 0;
  p.start = age;
  p.life = spark ? range(.58,1.55) : steam ? range(1.7,3.1) : range(5,7.8);
  p.steam = steam;
  p.heat = heat;
  p.seed = a;
  p.roll = range(-.47,.47);
  p.scale = scale * range(.73,1.21);
  p.tone = range(.6,1.44);
}

function plume(p, u, day) {
  p.angle = p.seed + p.t*p.roll;
  const swell = 1 - Math.exp(-1.35*p.t);
  p.size = p.scale * (p.steam ? 1 + swell*3.1 + u*2.7 : 2.4 + swell*3.8 + u*10.8);
  const fade = clamp(p.t*6) * (1-u*u)**2;
  if (p.steam) {
    const light = p.tone * (.053 + .59*day);
    p.r = light*.92;
    p.g = light*.96;
    p.b = light;
    p.alpha = fade*.52;
  } else {
    // Warm reflected light at the vent, dark soot above it, then grey
    // billows as the rising column mixes with the surrounding air.
    const glow = Math.exp(-2.2*p.t) * p.heat;
    const ash = .012 + .115*u + .054*(1-p.heat);
    const light = p.tone * ash * (.074 + .926*day);
    p.r = light + .25*glow;
    p.g = light*.965 + .064*glow;
    p.b = light*.93 + .014*glow;
    p.alpha = fade * (.56 + .4*p.heat);
  }
}

function ember(p, u, right, up) {
  const across = p.vx*right.x + p.vy*right.y + p.vz*right.z;
  const rise = p.vx*up.x + p.vy*up.y + p.vz*up.z;
  p.angle = Math.atan2(-across,rise);
  p.size = p.scale * (.12 + .04 * Math.hypot(across,rise)) * (1-.43*u);
  p.alpha = clamp(p.t*23) * (1-u*u) * (.8+.2*Math.sin(29*p.t+p.seed));
  p.r = 5.7*p.tone;
  p.g = 2.6*(1-u)**2 + .3;
  p.b = .55*(1-u)**3;
}

function advance(batch, dt, wind, eye, day, right, up, spark) {
  for (let i=batch.live.length-1; i>=0; i--) {
    const p = batch.live[i];
    const step = dt + p.start;
    p.start = 0;
    p.t += step;
    const u = p.t/p.life;
    if (u >= 1) { batch.expire(i); continue; }
    // Wind matches the city's clouds. Shelter at street level bends the
    // column gradually, while gusts move already airborne soot as well.
    const lift = 1 - Math.exp(-p.t*.85);
    const drift = wind * (.14 + lift);
    const eddy = p.seed + p.t * (spark ? 6.1 : 1.65);
    const drag = 1 - Math.exp(-step * (spark ? 1.35 : .87));
    p.vx += (2.7*drift + Math.cos(eddy) - p.vx) * drag;
    p.vz += (.95*drift + Math.sin(eddy) - p.vz) * drag;
    if (spark) p.vy -= (3.4 + .48*p.vy)*step;
    p.x += p.vx*step;
    p.y += p.vy*step * (spark ? 1 : 1-.52*u);
    p.z += p.vz*step;
    p.depth = distance(p,eye);
    if (spark) ember(p,u,right,up);
    else plume(p,u,day);
    p.alpha *= clamp((p.depth-.25)/(.35*p.size)) *
      (spark ? clamp((110-p.depth)/38) : clamp((640-p.depth)/125));
  }
  batch.flush();
}

// Weapons.detonate owns the flash, blast sound, chips and plumeBurst.
// BuildingModel.blast and stepCollapse own all masonry dust and debris.
// Pick up as the ballistic chips go dark, without replaying the impact.
function feed(s, fire, dt, share, smoke, sparks) {
  const heat = Math.sqrt(fire.intensity);
  const wet = fire.wetness;
  const power = heat * (fire.phase === 'smoulder' ? .42 : 1);
  s.warmth = Math.max(heat, s.warmth * Math.exp(-dt*.36));
  const ramp = fire.vehicle ? clamp((fire.age-.22)/.78) : clamp((fire.age-.48)/1.35);
  const burn = power * (1-.89*wet) * ramp;
  const steam = wet * s.warmth;
  const flicker = .91 + .21*Math.sin(fire.age*3.6+s.offset);
  s.soot += dt * share * burn * flicker * 10;
  s.steam += dt * share * steam * 13;
  const hot = fire.phase !== 'smoulder' && fire.age > .5 && s.distance < 110;
  if (hot) s.sparks += dt * share * power * (1-wet)**2 *
    (fire.age < 1.23 ? 32 : 5 + 13*Math.max(0,Math.sin(fire.age*4.3+s.offset))**4);
  while (s.soot >= 1) {
    s.soot--;
    emit(smoke, s, power, false, false, s.soot * s.spacing);
  }
  s.spacing = 0;
  while (s.steam >= 1) { s.steam--; emit(smoke, s, heat, true, false); }
  while (s.sparks >= 1) { s.sparks--; emit(sparks, s, heat, false, true); }
}

function ventHeight(world,fire) {
  const {x,y,z,groundY} = fire;
  const model = world?.interiors?.models?.get(fire.buildingId);
  if (y-groundY <= 3.1) return groundY;
  // Keep an upper-storey breach at its level, even after a floor falls.
  const floor = model?.supportY?.(x,z,y) ?? -Infinity;
  return Math.max(groundY, floor, y-1.6);
}

export function createLayer(ctx) {
  const sources = new Map(), audio = fireAudio();
  const right = new Vector3(), up = new Vector3(), feet = new Vector3();
  let smoke, sparks, scene, idle = true, disposed = false;

  function reset() {
    sources.clear();
    audio.reset();
    smoke?.reset();
    sparks?.reset();
    scene = null;
    idle = true;
  }

  function update(dt, incidents) {
    if (disposed) return;
    if (scene && scene !== ctx.scene) reset();
    if (idle && !incidents.length) return;
    if (!(dt > 0) || !Number.isFinite(dt)) { audio.reset(); return; }
    if (!incidents.length && !smoke?.live.length && !sparks?.live.length) return reset();
    idle = false;
    const pos = ctx.player?.pos;
    const eye = ctx.camera?.position ?? (pos && feet.set(pos.x,ctx.player.y ?? pos.y ?? 0,pos.z));
    if (!ctx.scene || !eye) return reset();
    audio.update(incidents, ctx.player?.y ?? eye.y ?? 0);
    for (const s of sources.values()) s.fire = null;
    for (const fire of incidents) {
      if (fire.phase === 'out') continue;
      const d = distance(fire,eye);
      if (d >= 640) continue;
      let s = sources.get(fire.id);
      if (!s) {
        if (sources.size >= MAX_PLUMES) continue;
        // A fire first seen from an aircraft can be minutes old. Seed its
        // existing column only, never the first spark shower or the sound.
        const seed = fire.age > 2 && fire.phase === 'burn' && fire.wetness < .2;
        s = { base: ventHeight(ctx.world,fire),
          soot: seed ? Math.floor(Math.min(5,fire.age)*4) : 0, spacing: seed ? .25 : 0,
          steam: 0, sparks: 0, offset: range(0,6.28), warmth: fire.wetness };
        sources.set(fire.id,s);
      }
      s.fire = fire;
      if (fire.vehicle) s.base=fire.y;
      s.distance = d;
    }
    for (const [id,s] of sources) if (!s.fire) sources.delete(id);
    if (!sources.size && !smoke?.live.length && !sparks?.live.length) return;
    if (!scene) {
      smoke ??= smokeBatch(144);
      sparks ??= smokeBatch(56,true);
      scene = ctx.scene;
      scene.add(smoke.mesh,sparks.mesh);
    }
    const share = Math.min(1, 2.2 / Math.max(1,sources.size));
    for (const s of sources.values()) feed(s,s.fire,Math.min(dt,.25),share,smoke,sparks);
    right.set(1,0,0);
    up.set(0,1,0);
    if (ctx.camera?.quaternion) {
      right.applyQuaternion(ctx.camera.quaternion);
      up.applyQuaternion(ctx.camera.quaternion);
    }
    const wind = ctx.climate?.wind ?? .45;
    const day = (1-indoorNight.value) * (1-.33*(ctx.climate?.cloud ?? 0));
    advance(smoke,dt,wind,eye,day,right,up,false);
    advance(sparks,dt,wind,eye,day,right,up,true);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    reset();
    smoke?.dispose();
    sparks?.dispose();
  }
  return { update, reset, dispose };
}
