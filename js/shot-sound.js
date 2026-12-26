import { cityAcoustics, spaceAt } from './shot-space.js';
import { playPlayerShot } from './shot-player.js';
import { soundId } from './armory.js';
import { listenerPoint, audioGraph, bulletHitAt, cachedSound, gunshotAt, handCue, spatialCue, warmSounds } from './audio.js';

const impacts = {
  glass: ['glass_break', .24, 1.24], metal: ['hit_metal', .53, 1],
  concrete: ['hit_concrete', .82, 1], brick: ['hit_brick', .73, 1],
  asphalt: ['hit_concrete', .73, .72], wood: ['hit_wood', .65, 1],
  snow: ['hit_snow', .62, 1], earth: ['hit_earth', .67, 1],
  water: ['hit_water', .85, 1], rubber: ['hit_earth', .48, .68],
};
const mix = { p12: {out:.95, in:.74, ready:.92}, s30: {out:.75, in:.95, ready:.56} };
const jitter = () => .96 + Math.random()*.08;

const report = g => g.rocket ? 'rocket_launch' : 'atc_'+soundId(g);
const secondReport = g => g.rocket ? 'atc_m3' : report(g)+'_b';
const mechanism = g => g.key===2 ? 'p12' : 's30';

export class WeaponSounds {
  constructor(world) { this.world=world; }

  draw(gun) {
    const id = mechanism(gun);
    warmSounds([report(gun), secondReport(gun),
      id+'_out', id+'_in', id+'_ready', 'hit_flat', 'tyre_leak',
      ...new Set(Object.values(impacts).map(v => v[0]))], true);
  }

  mechanism(stage, gun) {
    this.stop?.();
    this.stop = null;
    if (stage === 'cancel') return;
    const id = mechanism(gun);
    if (stage==='cycle') stage='ready';
    const rate = gun.rocket ? .66 : gun.bolt ? .81 : gun.pump ? .95 : gun.key===2 ? 1.12 : gun.key===3 ? 1.06 : .9;
    this.stop = handCue(id+'_'+stage, mix[id][stage], rate*jitter(), () => actionSound(stage));
  }

  arena(gun,dx,dy,dz,origin,cover,yaw=0) {
    const space=spaceAt(origin,cover,true,true);
    space.arena=true;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    for (const tap of space.taps) {
      const {x,y,z}=tap.dir;
      const offset=listenerPoint(c*x-s*z,y,s*x+c*z), ear=listenerPoint(0,0,0);
      tap.dir={x:offset.x-ear.x,y,z:offset.z-ear.z};
    }
    this.fire(gun,listenerPoint(dx,dy,dz),true,!!(dx || dy || dz),space);
  }

  cannon(x,y,z) {
    if (!audioGraph()) return;
    spatialCue('explosion_big',1.22,.84,x,z,19,450,()=>gunshotAt(x,z,1.15,false),
      true,y,cityAcoustics(this.world,{x,y,z}));
  }

  fire(gun, {x,y,z}, inside, remote=false, space) {
    const name=report(gun), rate=.978+Math.random()*.044;
    const level=gun.rocket || gun.bolt ? .97 : gun.auto ? .65 : .8;
    const graph = audioGraph();
    if (!graph) return;
    space ??= cityAcoustics(this.world,{x,y,z},inside);
    const first = !remote && cachedSound(name);
    const second = !remote && cachedSound(secondReport(gun));
    // Alternate actual takes. A missing take must never delay a shot.
    const useSecond = !gun.rocket && second && (!first || this.lastMain === name);
    const buf = useSecond ? second : first;
    if (buf) {
      const ear = listenerPoint(0,0,0), front = listenerPoint(0,0,-1);
      this.lastMain = useSecond ? null : name;
      playPlayerShot(graph, gun, buf, rate, space, { x: front.x-ear.x, z: front.z-ear.z },
        gun.rocket && second);
      return;
    }
    // Stereo sources reach a centre-panned listener on both channels at
    // full level. Preserve distance cues and headroom for nearby shooters.
    spatialCue(name,gun.rocket ? level : level*.66,rate,x,z,12,420,
      () => gunshotAt(x,z,level,!remote),true,y,space);
  }
}

export function strikeSound(hit, melee) {
  const {point:{x,y,z},material} = hit;
  const [name, level, rate] = hit.paneStage===3 ? ['glass_break',.79,.96]
    : hit.paneStage ? ['hit_metal',.19,1.65] : hit.puncture ? ['hit_flat', .62, 1]
    : impacts[material] ?? impacts.concrete;
  if (hit.puncture) spatialCue('tyre_leak',1.25,.79*jitter(),x,z,7,65,null,false,y);
  const vol = level*(melee ? .53 : 1);
  spatialCue(name,vol,rate*jitter(),x,z,8,145,() => bulletHitAt(x,z,material === 'metal',vol,y),false,y);
}

// A short click for the safety, empty chamber and offline reload fallback.
export function actionSound(type) {
  const graph = audioGraph();
  if (!graph) return;
  const {ctx,master} = graph;
  const hz = ({empty:830, out:390, in:480, ready:620, equip:510})[type];
  for (let i=0; i<(type === 'empty' ? 1 : 2); i++) {
    const t = ctx.currentTime+i*.065;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(hz*(1+i*.7),t);
    osc.frequency.exponentialRampToValueAtTime(hz*.28,t+.053);
    gain.gain.setValueAtTime(.13,t);
    gain.gain.exponentialRampToValueAtTime(.0001,t+.058);
    osc.connect(gain); gain.connect(master);
    osc.start(t); osc.stop(t+.06);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }
}
