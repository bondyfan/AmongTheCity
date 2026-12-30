import { Mesh, MeshBasicMaterial, Color } from 'three';
import { audioGraph, gainAt, panAt } from '../../audio.js';

// Short, self-terminating sweeps. Use the same mix as street sound, so
// the volume control, walls, windows and pause do not need another context.
export function sweep(car, graph = audioGraph()) {
  if (!graph) return;
  const level = gainAt(.088,car.x,car.z,105);
  if (!(level > .001)) return;
  const {ctx,exterior} = graph, t = ctx.currentTime;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(810,t);
  osc.frequency.exponentialRampToValueAtTime(1450,t+.16);
  osc.frequency.exponentialRampToValueAtTime(760,t+.32);
  gain.gain.setValueAtTime(0,t);
  gain.gain.linearRampToValueAtTime(level,t+.016);
  gain.gain.setValueAtTime(level,t+.27);
  gain.gain.linearRampToValueAtTime(0,t+.33);
  osc.connect(gain);
  if (ctx.createStereoPanner) {
    const pan = ctx.createStereoPanner();
    pan.pan.value = panAt(car.x,car.z);
    gain.connect(pan);
    pan.connect(exterior);
  } else gain.connect(exterior);
  osc.start(t);
  osc.stop(t+.34);
  return osc;
}

export function alarms(sound = sweep) {
  const active = new Map();
  let amber;
  function stop(car) {
    const row = active.get(car);
    if (!row) return;
    for (const lamp of row.lamps) lamp.removeFromParent();
    row.voice?.stop();
    active.delete(car);
  }

  function tick(car,row) {
    const data = car.mesh?.userData, pulse = Math.floor(row.age / .68);
    if (row.pulse !== pulse) {
      row.pulse = pulse;
      row.voice = sound(car);
    }
    const geometry = data?.indicator?.[data.lod?.far_ ? 'far' : 'near'];
    if (!geometry) return;
    if (!row.lamps.length) {
      amber ??= new MeshBasicMaterial({
        color:new Color(0xff8a00).multiplyScalar(3.2), toneMapped:false,
        polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4,
      });
      // These are shared lens geometries. Do not edit the car's turn
      // signal, lights, material cache, or any of the other parked cars.
      for (const side of [-1,1]) {
        const lamp = new Mesh(geometry,amber);
        lamp.scale.set(side*1.003,1.003,1.003);
        lamp.renderOrder = 1;
        (data.body ?? car.mesh).add(lamp);
        row.lamps.push(lamp);
      }
    }
    for (const lamp of row.lamps) {
      lamp.geometry = geometry;
      lamp.visible = row.age % .68 < .34;
    }
  }

  function start(car) {
    if (active.has(car)) return;
    if (active.size >= 4) stop(active.keys().next().value);
    const row = {age:0,lamps:[]};
    active.set(car,row);
    tick(car,row);
  }
  function step(dt) {
    for (const [car,row] of active) {
      row.age += dt;
      if (row.age >= 13.6 || car.sinking || car.gone) stop(car);
      else tick(car,row);
    }
  }
  function dispose() {
    for (const car of active.keys()) stop(car);
    amber?.dispose();
  }
  return {start,stop,step,dispose,active:car => active.has(car)};
}
