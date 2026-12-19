import { audioGraph, bulletHitAt, gunshotAt, handCue, spatialCue, warmSounds } from './audio.js';

const impacts = {
  glass: ['glass_break', .24, 1.24], metal: ['hit_metal', .53, 1],
  concrete: ['hit_concrete', .82, 1], brick: ['hit_brick', .73, 1],
  asphalt: ['hit_concrete', .73, .72], wood: ['hit_wood', .65, 1],
  snow: ['hit_snow', .62, 1], earth: ['hit_earth', .67, 1],
  water: ['hit_water', .85, 1], rubber: ['hit_earth', .48, .68],
};
const mix = { p12: {out:.95, in:.74, ready:.92}, s30: {out:.75, in:.95, ready:.56} };
const jitter = () => .96 + Math.random()*.08;

export class WeaponSounds {
  draw(gun) {
    const id = gun.label.toLowerCase();
    warmSounds([id+'_fire', id+'_out', id+'_in', id+'_ready', 'hit_flat', 'tyre_leak',
      ...new Set(Object.values(impacts).map(v => v[0]))]);
    if (gun.auto) warmSounds(['s30_cycle']);
  }

  mechanism(stage, gun) {
    this.stop?.();
    this.stop = null;
    if (stage === 'cancel') return;
    const id = gun.label.toLowerCase();
    this.stop = handCue(id+'_'+stage, mix[id][stage], stage === 'ready' && !gun.auto ? 1.15 : jitter(),
      () => actionSound(stage));
  }

  fire(gun, {x,y,z}, inside, remote=false) {
    // One source per spent round. The bolt-heavy take breaks up long bursts.
    const cycle = gun.auto && (this.alt = !this.alt);
    const name = gun.auto ? (cycle ? 's30_cycle' : 's30_fire') : 'p12_fire';
    const level = gun.auto ? (cycle ? .90 : .61) : .68;
    const rate = jitter();
    spatialCue(name, level, rate, x,z, 12,420, () => gunshotAt(x,z,level,!remote), true,y);
    // Early wall reflection. The street reverb and air loss are in spatialCue.
    if (inside && !remote) handCue(name, level*.19, rate*.93, null, .041);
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
