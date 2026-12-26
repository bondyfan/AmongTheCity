import { Group } from 'three';
import { dimmer, indoorNight } from '../indoor-light/core.js';
import { findFlameSites } from './flame-sites.js';
import { flameTexture, flameVolume, bendFlames, firePulse } from './flame-volume.js';
import { glowingRubble, reflectedLight, fireSource } from './flame-light.js';

const clamp = x=>Math.max(0,Math.min(1,x));

function release(view) {
  for (const mesh of view.group.children) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  view.group.clear();
}

function refresh(view,world,m,hit,texture) {
  const {group}=view;
  release(view);
  if (view.model!==m) view.heights=[];
  view.model=m;
  view.alive=m?.alive;
  view.version=m?._ver;
  view.moving=m?._wreck?.moving?.length ?? 0;
  view.check=.24;
  view.next=0;
  group.position.set(hit.x,hit.groundY,hit.z);
  const layout=findFlameSites(world,m,hit);
  view.layout={sites:layout.sites,face:layout.face};
  view.source=fireSource(layout,hit);
  view.light=reflectedLight(world,m,hit,group.position,layout,view.heights);
  view.coals=glowingRubble(m,group.position,layout);
  view.fire=flameVolume(layout.sites,texture,group.position);
  for (const mesh of [view.light,view.coals,view.fire]) if (mesh) {
    mesh.raycast=()=>{};
    group.add(mesh);
  }
}

function animate(view,hit,dt,night,wind,distance,eye) {
  const {group,layout,fire,light,coals,source}=view;
  const t=hit.age, dry=1-clamp(hit.wetness);
  const active=clamp(hit.intensity)*dry;
  const heat=hit.phase==='smoulder' ? 0 : active;
  const phase=hit.x*.77+hit.z*.41;
  const flicker=firePulse(t,phase);
  const amber=.81+.44*(flicker-.93)+.09*Math.sin(t*6.4+phase);
  const gain=dimmer(night)*clamp((310-distance)/65);
  const visible=heat>.008;
  view.next-=dt;
  if (visible && (!fire.visible || view.next<.001 || Math.abs(view.heat-heat)>.035)) {
    bendFlames(fire,layout.sites,layout.face,group.position,t,heat,wind,hit.radius,eye);
    const interval=distance<45 ? 1/60 : distance<95 ? 1/35 : distance<155 ? 1/22 : 1/12;
    view.next=interval+Math.min(0,view.next%interval);
    view.heat=heat;
  }
  fire.visible=visible;
  fire.material.color.setRGB(8.7,6.1*amber,2.4).multiplyScalar(gain*flicker*(.6+.4*heat));
  fire.material.opacity=clamp(heat*2.35);
  if (source) {
    source.amber=amber;
    source.power=visible ? source.strength*gain*heat*flicker : 0;
  }
  if (light) {
    light.visible=visible;
    light.material.color.setRGB(1,.36*amber,.026).multiplyScalar(gain*heat*flicker*(.78+.45*night));
  }
  if (coals) {
    const glow=Math.sqrt(active)*(.89+.11*Math.sin(t*2.6+phase))*(.44+.56*flicker);
    coals.material.color.setRGB(1,.22*amber,.012).multiplyScalar(gain*glow*(1.8+.85*night));
    coals.visible=glow>.002;
  }
}

// Visual state only. The coordinator owns ignition, water, repair and age.
export function createLayer(ctx) {
  const views=new Map(), sources=[];
  let texture, disposed=false, frame=0, owner;

  function detach() {
    if (owner?.fireLights===sources) delete owner.fireLights;
    owner=null;
    sources.length=0;
  }

  function remove(id,view) {
    view.group.removeFromParent();
    release(view);
    views.delete(id);
  }

  function reset() {
    detach();
    for (const [id,view] of views) remove(id,view);
    texture?.dispose();
    texture=null;
  }

  function update(dt,incidents) {
    if (disposed || (!incidents.length && !views.size)) return;
    const {scene,world,camera,climate}=ctx;
    if (!scene) return reset();
    if (owner!==scene.userData) detach();
    sources.length=0;
    frame++;
    const eye=camera?.position;
    const night=indoorNight.value;
    for (const hit of incidents) {
      if (hit.phase==='out') continue;
      const distance=eye ? Math.hypot(hit.x-eye.x,hit.y-eye.y,hit.z-eye.z) : 0;
      if (distance>=310) continue;
      let view=views.get(hit.id);
      if (!view) {
        view={group:new Group(),heights:[]};
        view.group.name='Building fire';
        views.set(hit.id,view);
      }
      if (view.group.parent!==scene) scene.add(view.group);
      view.frame=frame;
      const model=world?.interiors?.models?.get(hit.buildingId);
      const moving=model?._wreck?.moving?.length ?? 0;
      view.check-=dt;
      // Re-seat immediately on lost support. Only rescan resting slabs a
      // few times per second while debris is landing, then once at rest.
      if (!view.fire || view.model!==model || view.alive!==model?.alive || view.version!==model?._ver ||
          (view.moving!==moving && (!moving || view.check<=0))) {
        refresh(view,world,model,hit,texture ??= flameTexture());
      }
      animate(view,hit,dt,night,climate?.wind ?? 0,distance,eye);
      if (view.source?.power>0 && distance<95) sources.push(view.source);
    }
    if (sources.length) {
      owner=scene.userData;
      owner.fireLights=sources;
    } else detach();
    for (const [id,view] of views) if (view.frame!==frame) remove(id,view);
  }

  return {update,reset,dispose(){ disposed=true; reset(); }};
}
