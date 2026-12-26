import { Vector3 } from 'three';
import { streetQuality } from '../street-quality.js';
import { district, OLD, SUBURB } from '../czech-districts.js';
import { hash32 } from '../seeded.js';
import { landmarkOf } from '../landmarks.js';
import { avenueOwns } from '../miru-ultra/architecture.js';
import { glaze } from '../miru-ultra/architecture/glazing.js';
import { brozanskaOwns, mount } from '../brozanska-ultra/houses.js';
import { Batch, elevations, ZINC } from '../brozanska-ultra/houses/geometry.js';
import { houseMaterials } from '../brozanska-ultra/houses/materials.js';
import { roofFinish } from './roof.js';
import { plot, ready } from './plots.js';
import { estateFront, estateDetails } from './estate-front.js';
import { estateBase, estateGlass, estateWall } from './estate-finish.js';

const eligible = new Set(['house','flats','office','shop','retail','hotel','restaurant','industrial']);
export function ordinary(model, region) {
  const {plan:p, f}=model;
  if (!p || !f || !eligible.has(p.use) || p.epee || p.brand || p.rows?.customTrim ||
      f.sealed || f.y>0 || f._runway || p.facades===false || !p.rows || !p.ring?.length ||
      (region==='cz' && (brozanskaOwns(p.id) || avenueOwns(p.id)))) return false;
  return !landmarkOf(f);
}

function cottage(model,region,edges) {
  const p=model.plan;
  // Only replace an uncomplicated domestic shell. The replacement clips
  // decks against up to sixteen corners and uses the house window family.
  return region==='cz' && p.use==='house' && p.rows.family==='house' &&
    !p.nova && !p.block && !p.holes?.length && p.ring.length<=16 && p.storeys<=3 && p.sH>=2.83 &&
    p.area<335 && !p.rows.store && !p.rows.party?.some(h=>h>0) &&
    edges.some(e=>e.door && e.len>e.door.w+.62) &&
    edges.some(e=>e.panes.length) && !model.pieces.some(p=>p.leaf==='ext' && p.kind==='glass' && p.plain) &&
    (model._roof && ['tile','slate','ctile','metal'].includes(p.roof.style) || p.roof.shape==='flat' && !model._roof);
}

function style(p,seed) {
  const old=district(p)===OLD, modern=district(p)===SUBURB;
  return {seed, wall:p.wallHex,roof:p.roof.hex,
    trim:old || seed%3===0 ? [0xf8e9d3,0xe4ddca,0xd3c5a9][seed%3] : undefined,
    sash:modern && seed%2 ? 0x696963 : [0xf4efe4,0xe6e1d3,0xf5f2ee,0xc0ad92][seed%4],
    oak:[0x655045,0x714431,0x536052,0x63554c,0x476166][seed%5],
    metal:modern ? 0x414446 : 0x535253, ...p.rows.joinery};
}

// Apartments, shopfronts and regional architecture keep their own atlas,
// mouldings, balconies and entrances. Weather only structural wall boxes.
// Work in a local frame, so the aggregate also holds up in distant regions.
function renderWall(shell,p,seed,weather,grain,region,fade) {
  const source=shell.material, mat=source.clone();
  const estate=estateFront(p,region);
  const panel=p.typ==='panel', brick=p.rows.family==='brick' || region==='be-liege';
  mat.name='world-ultra:wall';
  mat.customProgramCacheKey=()=>source.customProgramCacheKey()+(estate?'-estate-wall':'-wall-ultra');
  mat.onBeforeCompile=(sh,renderer)=>{
    source.onBeforeCompile.call(mat,sh,renderer);
    Object.assign(sh.uniforms,{
      uFleck:{value:grain},uAir:{value:weather},uFacadeFade:fade,
      uStreetWall:{value:[p.fr.cx,p.y0,p.fr.cz,p.sH]},
      uPanelSize:{value:[panel?1:0,brick?1:0,(seed%193)/193,p.top-p.y0]},
    });
    if (estate) return estateWall(sh,p,seed);
    sh.vertexShader='varying vec4 vCoat; uniform vec4 uStreetWall;\n'+sh.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      vec3 site=(instanceMatrix*vec4(position,1.)).xyz-uStreetWall.xyz;
      vCoat=vec4(site,step(.265,length(instanceMatrix[2].xyz))*step(-.5,aUvRect.x));`);
    sh.fragmentShader=`varying vec4 vCoat; uniform sampler2D uFleck;
      uniform vec4 uStreetWall,uPanelSize; uniform vec3 uAir; uniform float uFacadeFade;\n`+sh.fragmentShader.replace(
      '#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      vec3 outward=normal*mat3(viewMatrix);
      vec2 uv=vec2(dot(vCoat.xz,vec2(-outward.z,outward.x)),vCoat.y);
      uv.x+=uPanelSize.z*2.;
      float reach=1.-smoothstep(27.,uFacadeFade,length(vViewPosition));
      if(vCoat.w>.5 && fxSkip<.5 && fxGlassK<.12 && abs(outward.y)<.2 && reach>0.) {
        vec3 chips=texture2D(uFleck,uv*.92).rgb-.5;
        float age=texture2D(uFleck,uv*.018).r-.5;
        float runoff=texture2D(uFleck,uv*vec2(.071,.004)).g;
        float base=1.-smoothstep(.15,.83,uv.y+age*.26);
        float cap=1.-smoothstep(.05,.81,uPanelSize.w-uv.y);
        vec2 span=vec2(3.6,uStreetWall.w);
        vec2 edge=abs(fract(uv/span+.5)-.5)*span;
        vec2 aa=max(fwidth(uv),vec2(.001));
        vec2 joint=clamp((.015+.5*aa-edge)/aa,vec2(0.),min(vec2(1.),.03/aa));
        float seam=max(joint.x,joint.y)*uPanelSize.x;
        float soak=(base+cap*.65)*(.12+.26*runoff+.15*uAir.x);
        float speck=.34*chips.x+.23*age-.38*seam-.071*runoff-soak;
        diffuseColor.rgb*=1.+speck*reach*(1.-.41*uPanelSize.y);
        normal=normalize(normal+mat3(viewMatrix)*vec3(-outward.z*chips.y, chips.z, outward.x*chips.y)*.17*reach);
      }`);
  };
  shell.material=mat;
  return ()=>{
    if (shell.material===mat) shell.material=source;
    mat.dispose();
  };
}

// A narrow return inside the opening. The projecting sill, external
// shutters, flower box and railing remain those of the source model.
function reveals(batch,edges,seed) {
  let left=60;
  const edgeColor=[0xece7db,0xd8d3c8,0xc2b7a3,0xd9d3c4][seed%4];
  for (const e of edges) for (const {p,s,y,depth} of e.panes) {
    if (p.dead || p.plain || y>14 || depth<.095 || p.hx<.3 || p.hy<.3) continue;
    if (!left--) return;
    const at=(u,h,t)=>e.at(s+u,y+h,t);
    const x=p.hx-.008, h=p.hy-.007, front=.012, back=.045-depth;
    for (const sign of [-1,1]) {
      const w=sign*x;
      batch.face(at(w,-h,back),at(w,h,back),at(w,h,front),at(w,-h,front),edgeColor);
      const u=sign*(x-.027);
      batch.face(at(w,-h,back),at(u,-h,back),at(u,h,back),at(w,h,back),0x6a6560);
    }
    batch.face(at(-x,-h,back),at(x,-h,back),at(x,-h,front),at(-x,-h,front),0xd2c7af,ZINC);
    batch.face(at(-x,h,back),at(x,h,back),at(x,h,front),at(-x,h,front),0x82786c);
  }
}

function reflectors(edges) {
  // Glazing uses a right-handed street frame. Reverse clockwise runs.
  return edges.filter(e=>e.panes.length || e.door).sort((a,b)=>+!!b.door-+!!a.door ||
    b.panes.length-a.panes.length || b.len-a.len || a.i-b.i).slice(0,3).map(e=>{
    const sign=e.u.x*e.n.z-e.u.z*e.n.x>0 ? 1 : -1;
    const {x,z}=e.at(sign>0?0:e.len,0);
    return {x,z,length:e.len,ux:sign*e.u.x,uz:sign*e.u.z,ground:0};
  });
}

function dress(model,ctx,region,materials,profiles,air,roofs) {
  const {plan:p,_shell:shell,_glass:glass,_roof:roof}=model;
  const seed=hash32(region+'/'+p.id);
  const edges=elevations(p,model.pieces);
  const estate=estateFront(p,region);
  const island=region==='mahe' || region==='us-cape';
  const plant=batch=>p.use==='house' && !p.block && !p.nova && p.storeys<=3 && p.area<410 ?
    plot(batch,ctx.world,p,edges,seed,island) : undefined;
  const home=cottage(model,region,edges) ? mount(model,style(p,seed),ctx,materials,profiles,{edges,plant}) : null;
  let restore, restoreRoof, details, garden, finish;
  if (!home) {
    const batch=new Batch();
    if (estate) estateDetails(batch,model,ctx.world,edges,seed);
    else reveals(batch,edges,seed);
    garden=plant(batch);
    if (batch.indices.length || batch.flowers.length) {
      finish=materials.finish(p,p.wallHex);
      if (estate) estateBase(finish);
      details=batch.mesh(finish,'returns:'+p.id);
      ctx.group.add(details);
    }
    restore=renderWall(shell,p,seed,air,materials.grain,region,ctx.facadeFade);
    restoreRoof=roofFinish(roof,roofs,materials.grain,air);
  }
  const coating=glaze(model,reflectors(edges),ctx.world,air);
  if (estate && coating) estateGlass(glass.material);
  const source=shell.material, pane=glass?.material, version=model._ver;
  const mesh=home?.details ?? details, cover=roof?.material;
  ctx.windows?.receive(source);
  if (mesh) ctx.windows?.receive(mesh.material);
  const paving=(home?.garden ?? garden)?.paving;
  if (paving) ctx.world.gardens?.paving(p.id,true);
  if (mesh) mesh.userData.frontage=home?.garden ?? garden;
  let leaves=true;
  return {
    model,home:!!home,garden:home?.garden ?? garden,caster:home?.details ?? shell,
    valid(m) {
      return model===m && m.shelled && !m.damaged && m._shell===shell && m._roof===roof &&
        m._glass===glass && roof?.material===cover && shell.material===source && glass?.material===pane &&
        m.group.parent && m._ver===version;
    },
    update(distance,frame) {
      this.range=distance;
      leaves=(!frame.climate.bare || island) && distance<(leaves?35:30);
      home?.update(distance,frame.camera.position,!leaves);
      if (mesh) {
        mesh.visible=model.group.visible && shell.visible;
        mesh.castShadow=mesh.visible && (home ? !!roof?.castShadow || distance<32 : false);
        const g=mesh.geometry;
        g.setDrawRange(0,leaves?g.index.count:g.userData.bareCount);
      }
      coating?.update(frame.world.interiors.models);
    },
    release() {
      if (paving) ctx.world.gardens?.paving(p.id,false);
      coating?.dispose();
      home?.release();
      restore?.();
      restoreRoof?.();
      if (details) {
        details.removeFromParent();
        details.geometry.dispose();
        finish.dispose();
      }
    },
  };
}

function distance(m,c) {
  const b=m.bb, p=m.plan;
  const dx=b ? Math.max(b.minX-c.x,c.x-b.maxX,0) : p.fr.cx-c.x;
  const dz=b ? Math.max(b.minZ-c.z,c.z-b.maxZ,0) : p.fr.cz-c.z;
  return Math.hypot(dx,dz,c.y-p.y0-2);
}

export function fronts(ctx,region) {
  const site={...ctx,facadeFade:{value:0}};
  const materials=houseMaterials(), profiles=new Map(), roofs=new Map(), air=new Vector3(), active=new Map();
  const candidates=[], allowed=new WeakMap();
  let next=0, lastX=Infinity,lastZ=Infinity, quality;
  return {
    update(frame) {
      const {world,camera,climate,now}=frame;
      const tier=streetQuality(frame.settings);
      if (quality!==tier) {
        quality=tier;
        next=0;
        candidates.length=0;
        site.facadeFade.value=tier?.fade ?? 0;
      }
      const models=world.interiors?.models, c=camera.position;
      materials.climate(climate);
      air.set(climate.wet,climate.snow,1-(frame.sky?.nightK??0));
      for (const [id,entry] of active) {
        const m=models?.get(id);
        const d=m ? distance(m,c) : Infinity;
        if (!tier || d>tier.exit || !entry.valid(m) || world.stores?.recs?.has(id)) {
          entry.release();
          active.delete(id);
          next=0;
        } else entry.update(d,frame);
      }
      if (!tier) return;
      // On a live downgrade keep the nearest houses, including their glass
      // and shadow bindings. Release only the excess from the wider tier.
      if (active.size>tier.limit) {
        const nearest=[...active.values()].sort((a,b)=>a.range-b.range || a.model.plan.id-b.model.plan.id);
        for (const entry of nearest.slice(tier.limit)) {
          active.delete(entry.model.plan.id);
          entry.release();
        }
      }
      // Scan the simulation's streamed models, never the region. Refresh
      // earlier when travelling, and finish the closest facade first.
      if (now>=next || Math.hypot(c.x-lastX,c.z-lastZ)>4) {
        next=now+170;
        lastX=c.x;
        lastZ=c.z;
        candidates.length=0;
        for (const [id,m] of models ?? []) {
          if (active.has(id) || world.stores?.recs?.has(id) || m.damaged || !m.shelled || !m.group.parent ||
              !m._shell?.geometry.attributes.aUvRect || !m.plan) continue;
          const d=distance(m,c);
          if (!(d<tier.enter)) continue;
          if (!allowed.has(m)) allowed.set(m,ordinary(m,region));
          if (!allowed.get(m) || !ready(world.city,m.plan.fr.cx,m.plan.fr.cz,90)) continue;
          candidates.push({id,d});
        }
        candidates.sort((a,b)=>b.d-a.d || b.id-a.id);
      }
      const start=performance.now();
      while (candidates.length && performance.now()-start<2.1) {
        const {id}=candidates.pop(), m=models?.get(id);
        if (!m?.shelled || m.damaged || !m.group.parent || !m._shell?.geometry.attributes.aUvRect ||
            active.has(id) || world.stores?.recs?.has(id) || !ordinary(m,region)) continue;
        const d=distance(m,c);
        if (!(d<tier.enter)) continue;
        if (active.size>=tier.limit) {
          let far=d+7, victim;
          for (const entry of active.values()) {
            const range=distance(entry.model,c);
            if (range>far) { far=range; victim=entry; }
          }
          if (!victim) break;
          active.delete(victim.model.plan.id);
          victim.release();
        }
        const item=dress(m,site,region,materials,profiles,air,roofs);
        active.set(id,item);
        item.update(d,frame);
        if (item.home) break;
      }
    },
    dispose() {
      for (const entry of active.values()) entry.release();
      active.clear();
      for (const profile of profiles.values()) profile.dispose();
      profiles.clear();
      materials.dispose();
    },
    active,
  };
}
