import { Batch, elevations } from './houses/geometry.js';
import { houseMaterials } from './houses/materials.js';
import { dressRoof } from './houses/roof.js';
import { dressFront } from './houses/front.js';
import { courses, tileProfile } from './houses/tiles.js';
import { pavementEntry } from './pavement-entry.js';
import { streetQuality } from '../street-quality.js';
import { houseWear } from '../czech-districts.js';
import { lots } from './houses/lots.js';

// The city swaps all three instance sets atomically as rooms arrive.
// No instance buffers or shared materials belong to this layer.
export const brozanskaOwns = id => lots.has(id);

export function mount(model, style, ctx, materials, profiles, survey) {
  const {plan, _shell:shell, _glass:glass, _roof:roof} = model;
  const {group,world} = ctx;
  const groundAt = p => (world.terrain.heightAt(p.x,p.z)-plan.y0)+.048;
  const edges = survey?.edges ?? elevations(plan,model.pieces);
  const batch = new Batch();
  const slopes = dressRoof(batch,model,edges,groundAt,style.roof,style.seed);
  dressFront(batch,edges,plan,style,groundAt);
  const garden = survey?.plant(batch);
  const threshold = style.curbside ? pavementEntry(batch,edges.find(e=>e.door),plan,world) : null;
  const wear = survey ? houseWear(model.f) : 1;
  const finish = materials.finish(plan,style.wall,false,wear);
  const details = batch.mesh(finish,'front:'+plan.id);
  const plaster = materials.finish(plan,style.wall,true,wear);
  const old = {shell:shell.material, glass:glass?.material, depth:shell.customDepthMaterial, roof:roof?.visible};
  const pane = glass && materials.glass(glass.material);
  shell.material = plaster;
  shell.customDepthMaterial = materials.depth;
  if (glass) glass.material = pane;
  if (roof) roof.visible = false;
  group.add(details);
  const tiles = [];
  const windows = edges.flatMap(e=>e.panes.map(w=>w.p));
  const dead = windows.filter(p=>p.dead).length;
  return {
    model, shell, glass, roof, details, garden,
    broken() { return windows.filter(p=>p.dead).length!==dead; },
    version:model._ver,
    update(distance, camera, bare) {
      details.visible = model.group.visible && shell.visible;
      threshold?.(world.gardenContacts);
      const geo = details.geometry;
      geo.setDrawRange(0,bare ? geo.userData.bareCount : geo.index.count);
      // The backing under the lips is opaque. When the camera is below a
      // slope, the front rim and flashing alone describe its silhouette.
      for (let i=0;i<slopes.length;i++) {
        const slope = slopes[i], {a,n} = slope;
        const facing = (camera.x-a.x)*n.x+(camera.y-a.y)*n.y+(camera.z-a.z)*n.z;
        const range = survey ? 21 : 38;
        const visible = details.visible && facing>-.12 && distance<range+(tiles[i]?.visible ? 3 : 0) &&
          (!survey || slope.cols*slope.rows<=1152);
        if (tiles[i]) { tiles[i].visible = visible; continue; }
        if (!visible) continue;
        const slate = plan.roof.style==='slate';
        const profile = profiles.get(slate) ?? tileProfile(slate);
        profiles.set(slate,profile);
        tiles[i] = courses(slope,style.seed ?? plan.id,profile,finish,style.roof,i);
        group.add(tiles[i]);
      }
    },
    release() {
      threshold?.(undefined);
      if (shell.material===plaster) shell.material = old.shell;
      if (shell.customDepthMaterial===materials.depth) shell.customDepthMaterial = old.depth;
      if (glass && glass.material===pane) glass.material = old.glass;
      if (roof) roof.visible = old.roof;
      tiles.forEach(mesh=>{mesh.removeFromParent();mesh.dispose();});
      details.removeFromParent();
      details.geometry.dispose();
      finish.dispose();
      plaster.dispose();
    },
  };
}

export function createLayer(ctx) {
  const materials = houseMaterials(), profiles = new Map(), active = new Map();
  let disposed = false;
  return {
    update(frame) {
      if (disposed) return;
      const {world,camera,weight,settings,climate} = frame;
      const models = world.interiors?.models;
      const enabled = weight>0 && streetQuality(settings);
      materials.climate(climate);
      let nearest, range = Infinity;
      for (const [id,style] of lots) {
        const m = enabled && models?.get(id);
        const plan = m?.plan;
        const entry = active.get(id);
        const distance = plan ? Math.hypot(plan.fr.cx-camera.position.x,plan.fr.cz-camera.position.z) : Infinity;
        const ready = m?.shelled && !m.damaged && m._shell?.geometry.attributes.aUvRect &&
          plan.facades!==false && plan.use==='house' && (m._roof || plan.roof.shape==='flat');
        if (entry) {
          if (!ready || distance>88 || entry.model!==m || entry.shell!==m._shell ||
              entry.roof!==m._roof || entry.glass!==m._glass || (entry.version!==m._ver && entry.broken())) {
            entry.release();
            active.delete(id);
          } else {
            entry.version=m._ver;
            entry.update(distance,camera.position,climate.bare);
            continue;
          }
        }
        // Spread the one-time geometry work over frames, nearest homes first.
        if (ready && distance<81 && distance<range) {
          nearest = {id,m,style:style ?? {wall:plan.wallHex,roof:plan.roof.hex}};
          range = distance;
        }
      }
      if (nearest) {
        const house = mount(nearest.m,nearest.style,ctx,materials,profiles);
        active.set(nearest.id,house);
        house.update(range,camera.position,climate.bare);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const entry of active.values()) entry.release();
      active.clear();
      for (const profile of profiles.values()) profile.dispose();
      materials.dispose();
    },
  };
}
