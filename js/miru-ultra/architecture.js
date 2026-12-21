import { Mesh } from 'three';
import { polygonArea } from '../geo.js';
import { glaze } from './architecture/glazing.js';
import { Masonry } from './architecture/masonry.js';
import { finishes } from './architecture/finish.js';
import { townhouse, office, corner } from './architecture/windows.js';
import { roofing, fitEaves, fitGable } from './architecture/roof.js';

// Stable feature IDs from the Pardubice tile, with street-facing edges only.
// El Patio's entrance faces the yard. All other ground floors, including
// the post office corner and Sarrasin, are left to the shopfront layer.
const fronts = [
  { id:141562433, color:0xe9cba4, ground:true, edges:[
    {i:0,join:'left'}, {i:1,join:'right',stack:true}
  ] },
  { id:141558276, color:0x868988, office:true, edges:[{i:27},{i:26,corner:true},{i:25},{i:24}] },
  { id:141562443, color:0xf5e2ca, ornate:true, edges:[{i:16,stack:true,hip:true}] },
  { id:141562434, color:0xd49758, office:true, bronze:true, edges:[{i:0}] },
  { id:141558380, color:0xe9ce95, gable:[1,8], edges:[{i:1},{i:0,ground:true},{i:8,ground:true}] },
  { id:141558370, color:0xe8c08f, ornate:true, edges:[{i:8}] },
  { id:141558388, color:0xe4d6c1, edges:[{i:8,highRoof:true}] }
];

export const avenueOwns = id => fronts.some(front => front.id === id);

function elevation(batch, model, front, spec, reverse, edges) {
  const {ring,y0,top,sH} = model.plan;
  const {i} = spec;
  if (!ring[i]) return;
  let a=ring[i], b=ring[(i+1)%ring.length];
  if (reverse) [a,b]=[b,a];
  const [x,z]=a, length=Math.hypot(b[0]-x,b[1]-z);
  if (length<1) return;
  const ux=(b[0]-x)/length, uz=(b[1]-z)/length;
  batch.edge = {x,z,ux,uz,length,base:y0,sH,top:top-y0,phase:x*ux+z*uz,color:front.color};
  if (spec.corner) return corner(batch,model.plan);
  const pieces=[], panes=[];
  const ground=front.ground || spec.ground ? 0 : sH;
  for (const p of model.pieces) {
    if (p.leaf!=='ext' || (p.kind!=='glass' && p.weak)) continue;
    const u=(p.x-x)*ux+(p.z-z)*uz;
    const d=(p.z-z)*ux-(p.x-x)*uz;
    if (u<0 || u>length || d<-.55 || d>.01) continue;
    if (Math.abs(Math.cos(p.yaw)*uz+Math.sin(p.yaw)*ux)>.001) continue;
    const low=p.y-y0-p.hy, high=p.y-y0+p.hy;
    if (high<=ground+.001) continue;
    const item={p,u,d:d+p.hz,low,high};
    pieces.push(item);
    if (p.kind==='glass' && low>=ground && !!p.plain===!!front.office) panes.push(item);
  }
  if (!panes.length) return;
  edges.push({...batch.edge,ground});
  if (front.office) office(batch,panes,front.bronze);
  else {
    townhouse(batch,pieces,panes,ground,front.ornate);
    if (model.plan.roof?.shape==='cap' && roofing(batch,model,spec)) return batch.edge;
  }
}

function build(model, front, material) {
  const batch = new Masonry(), edges=[];
  const reverse = polygonArea(model.plan.ring)>0;
  const eaves=front.edges.map(spec=>elevation(batch,model,front,spec,reverse,edges)).filter(Boolean);
  if (!batch.indices.length) return {};
  const mesh = new Mesh(batch.geometry(),material);
  mesh.name = 'miru-front:'+front.id;
  mesh.castShadow = mesh.receiveShadow = true;
  return {mesh,eaves,edges};
}

export function createLayer(ctx) {
  const {group}=ctx, finish=finishes(), built=new Map();
  let disposed=false;
  function drop(id) {
    const item=built.get(id), mesh=item?.mesh;
    item?.restoreGable?.();
    item?.glass?.dispose();
    item?.restore?.();
    if (mesh) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    built.delete(id);
  }

  return {
    update(frame) {
      if (disposed) return;
      finish.update(frame);
      const models = frame.world.interiors?.models;
      let added=false;
      for (const front of fronts) {
        const {id}=front, model=models?.get(id), prev=built.get(id);
        if (!model?.shelled || model.damaged || !model.group?.parent) {
          if (prev) drop(id);
          continue;
        }
        // A new shell, new roof or freshly shattered pane invalidates just
        // this batch. Never leave a stale piece standing during a rebuild.
        if (prev && prev.model===model && prev.ver===model._ver && prev.roof===model._roof) {
          if (prev.mesh) prev.mesh.visible=model.group.visible;
          if (prev.mesh && prev.glass?.mesh!==model._glass) {
            prev.glass?.dispose();
            prev.glass=glaze(model,prev.edges,frame.world,finish.weather);
          }
          prev.glass?.update(models);
          if (prev.restore && prev.shell!==model._shell) {
            prev.restore();
            prev.shell=model._shell;
            prev.restore=fitEaves(model,prev.eaves);
          }
          continue;
        }
        if (prev) drop(id);
        if (added) continue;
        const {mesh,eaves,edges}=build(model,front,finish.material);
        const restore=eaves?.length ? fitEaves(model,eaves) : null;
        const glass=mesh && glaze(model,edges,frame.world,finish.weather);
        const restoreGable=mesh && front.gable && fitGable(mesh,model,...front.gable);
        built.set(id,{mesh,glass,edges,restoreGable,model,ver:model._ver,roof:model._roof,eaves,restore,shell:model._shell});
        if (mesh) {
          mesh.visible=model.group.visible;
          group.add(mesh);
          added=true;
        }
      }
    },
    dispose() {
      if (disposed) return;
      disposed=true;
      for (const id of built.keys()) drop(id);
      finish.dispose();
    }
  };
}
