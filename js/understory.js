import { maintained } from './brezuvky/site.js';
import { dealerBayAt, dealerSites } from './stores/showplaces.js';
import * as THREE from 'three';
import { pointInPolygon } from './geo.js';
import { brookField, nearest as nearestBrook } from './water/brook.js';
import { nearestSeg } from './roadsegments.js';
import { woodlandWay, trackCorners } from './forest-track.js';
import { SP, rnd } from './treeshapes.js';
import { climate } from './climate.js';
import { seed } from './woodland.js';

const inside=(p,x,z)=>p.o && pointInPolygon(x,z,p.o);
const arterial=new Set(['motorway','motorway_link','trunk','trunk_link','primary','secondary','tertiary','unclassified']);

// Only use a road as a source of planting in open country or at an existing
// wood. Everything with a centreline still excludes growth, including paths.
function neighbourhood(city,i,j) {
  const roads=new Set(), blocked=new Set();
  for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){
    const c=city.chunkIndex.get((i+di)+','+(j+dj));
    if(!c)continue;
    for(const r of c.roads)if(r.p?.length)roads.add(r);
    for(const r of c.rails)if(r.p?.length)blocked.add(r);
  }
  const tips=[];
  for(const r of roads) if(woodlandWay(r)) {
    const corners=trackCorners(r,Math.max(.8,(r.w??3)*.5));
    if(corners) for(const tip of corners) tips.push(tip);
  }
  return {roads,blocked,tips};
}

function clearance(ways,x,z,hit) {
  let gap=26,major=false;
  for(const tip of ways.tips) {
    if((x-tip.x)**2+(z-tip.z)**2<(tip.radius+2.65)**2)return -1;
  }
  for(const r of ways.roads) {
    const half=(r.w??3)*.5;
    nearestSeg(r,x,z,half+gap,hit);
    if(hit.d-half>=gap)continue;
    gap=hit.d-half;
    if(gap<2.1)return -1;
    major=arterial.has(r.t)&&!r.br;
  }
  for(const r of ways.blocked){
    nearestSeg(r,x,z,6,hit);
    if(hit.d<6)return -1;
  }
  return major?gap:gap+40;
}

function cover(canopy,x,z){
  const valid=h=>Number(h>2.25&&h<35);
  return valid(canopy.heightAt(x,z))*2 + valid(canopy.heightAt(x+10,z))
    + valid(canopy.heightAt(x-10,z))+valid(canopy.heightAt(x,z-10))+valid(canopy.heightAt(x,z+10));
}

// A deterministic seed for every candidate on both quality levels. When
// quality changes the same plants keep their dimensions and position.
export function* understory(world,x0,z0,size,island,low) {
  const {terrain,city,canopy}=world;
  const i=Math.floor(x0/120),j=Math.floor(z0/120);
  const c=city.chunkIndex.get(i+','+j);
  const shrubs=[], sprouts=[];
  const winter=!island && climate.bare;
  if(!c||c.buildings.length>10)return {shrubs,sprouts};
  const ways=neighbourhood(city,i,j), hit={};
  const brook=brookField(c,x0,z0);
  const dealers=dealerSites(i,j);
  const grid=3,N=size/grid;
  for(let b=0;b<N;b++){
    for(let a=0;a<N;a++){
      const id=seed(x0/grid+a,z0/grid+b);
      const x=x0+(a+.09+.82*rnd(id,1))*grid,z=z0+(b+.09+.82*rnd(id,2))*grid;
      const h=terrain.heightAt(x,z);
      if(island&&h<1.6)continue;
      // Keep sparse evergreen regeneration along existing woodland edges.
      // Reject most sites before the more expensive clearance and mesh work.
      if(winter && rnd(id,26)>(low ? .18 : .31))continue;
      const dense=cover(canopy,x,z)/6;
      if(winter && dense<.32)continue;
      const code=clearance(ways,x,z,hit);
      if(code<0)continue;
      const gap=code%40;
      if(gap<2.65 || (code>40&&dense<.15))continue;
      const slope=Math.min(1,Math.hypot(terrain.heightAt(x+3,z)-h,terrain.heightAt(x,z+3)-h)/3);
      if(slope>.86)continue;
      const patch=.5+.24*Math.sin(x*.19+z*.073)+.19*Math.sin(z*.29-x*.06)+.07*Math.sin(x*.65-z*.24);
      const edge=4*dense*(1-dense);
      const verge=code<40&&gap<7+5*patch;
      // Leave long openings along a field. Young trees are concentrated
      // where a strip of scrub meets the existing measured tree line.
      const rate=island ? (.23+.31*dense+.26*edge+.22*slope) * (.44+patch)
        : (.46*edge+.17*dense+(verge?.67:0))*Math.max(0,patch*1.72-.19);
      if(rnd(id,4)>rate || (!island&&!verge&&dense===0))continue;
      if(world.brezuvky && maintained(x,z))continue;
      if(world.antiStrike?.paved?.(x,z,2.7))continue;
      if(dealers && dealerBayAt(x,z,dealers))continue;
      if(brook){
        const q=nearestBrook(brook,x,z);
        if(q && q.shore<q.bank+.38)continue;
      }
      if(c.buildings.some(p=>inside(p,x,z)) || c.water.some(p=>inside(p,x,z)) ||
        c.paved.some(p=>inside(p,x,z)))continue;
      const ground=world.surfaceY(x,z,h);
      if(ground.road || Math.abs(h-ground.y)>2)continue;
      if(winter) {
        // The spruce atlas includes only its boughs. Sink the bottom fringe
        // into the slope and keep even the widest tips clear of the road.
        const height=(.95+2.35*rnd(id,9))*(.79+.41*patch);
        const radius=Math.min(.57*(gap-1.85),height*(.16+.08*rnd(id,8)));
        const light=.64+.43*rnd(id,14);
        shrubs.push(x-x0,ground.y-.08-radius*slope, z-z0, height,radius,
          2*SP.SPRUCE+(id&1),0,.031*light,.082*light,.034*light);
        continue;
      }
      const high=gap>5 && dense>.22 && rnd(id,7)<.21;
      const zone=Math.round(canopy.heightAt(x,z)*4)&3;
      let height=high?2.1+rnd(id,9)*2.1: .44+1.26*rnd(id,11);
      height*=Math.min(1,(gap-1.6)*.37)*(.76+.41*patch)*(island?1.32:1);
      const radius=Math.min(gap-1.85,height*(high?.51:.85+.46*rnd(id,8)));
      const sp=high?(island?(zone===2?SP.MAPLE:SP.CHESTNUT):SP.BIRCH):SP.SHRUB;
      const light=(.69+.51*rnd(id,14))*(1-.38*dense+.13*slope);
      const color=new THREE.Color(island ? [0x72933b,0x557c31,0x416e37,0x47653a][zone] :
          (high?0x70863d:patch>.48?0x687d33:0x858342)).multiplyScalar(light);
      if(height>.42)shrubs.push(x-x0,ground.y-Math.min(.45,radius*slope*.46)-.08,z-z0,
        height,radius,2*sp+(id&1),1,color.r,color.g,color.b);
      if(rnd(id,13)<(low?.28:.49)) sprouts.push(x-x0,ground.y-.09,z-z0,
        Math.min(gap-1.8,(island?.84:.53)+.67*rnd(id,15)),rnd(id,16)*6.283,light);
    }
    if(b%2===1)yield;
  }
  return {shrubs,sprouts};
}

// Close to the eye the lowest layer has actual bent, folded leaves. Opaque
// triangles catch the sun without a stack of blended intersecting cards.
export function leafGeometry(island) {
  const p=[],col=[],idx=[];
  for(let i=0;i<(island?18:13);i++){
    const a=2.4*i,r=.34+.47*rnd(i,3),h=.44+.66*rnd(i,7);
    const ca=Math.cos(a),sa=Math.sin(a);
    const w=island?.063+.055*rnd(i,5):.039+.038*rnd(i,5);
    const c=new THREE.Color(island?(i%2?0x6a913b:0x437035):(i%3?0x73853b:0x928e43));
    for(let k=0;k<=4;k++){
      const t=k*.25, l=r*(.1+.92*t),width=w*(k===4?0:Math.sin(t*2.85));
      const y=h*(1.68*t-(.72+.57*rnd(i,8))*t*t);
      const o=p.length/3;
      for(let j=-1;j<=1;j++){
        p.push(ca*l-sa*width*j,y-(j===0?0:width*.59),sa*l+ca*width*j);
        const v=(.19+.94*t)*(j===0?1.15:.91);
        col.push(c.r*v,c.g*v,c.b*v);
      }
      if(k) for(let j=o;j<o+2;j++)idx.push(j-3,j-2,j,j,j-2,j+1);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  geo.setIndex(idx);geo.computeVertexNormals();
  return geo;
}

export function leafMaterial(range) {
  const m=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  m.onBeforeCompile=shader=>{
    shader.uniforms.uWoodRange=range;
    shader.vertexShader='uniform vec4 uWoodRange;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 foot=(modelMatrix*instanceMatrix[3]).xyz;
      float radius=uWoodRange.z;
      float k=1.-smoothstep(.68*radius,radius,distance(cameraPosition.xz,foot.xz));
      transformed*=k;
    `);
  };
  return m;
}

// Small cut leaves share a single batch. A 3 m movement margin keeps the
// outermost blades below zero scale until the next population update.
export function updateLeaves(layer,x,z) {
  if (!layer.dirty && Math.hypot(x-layer.leafX,z-layer.leafZ)<3) return;
  layer.dirty=false;layer.leafX=x;layer.leafZ=z;
  const r=layer.uniforms.uWoodRange.value.z+3;
  // At most one sprout per 3 m lattice cell, including the two partial edges.
  const mesh=layer.detail??=new THREE.InstancedMesh(layer.leaf,layer.blade,Math.ceil(2*r/3+2)**2);
  if(!mesh.parent){
    layer.root.add(mesh);mesh.frustumCulled=false;mesh.receiveShadow=true;
    mesh.name='understory';mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  mesh.count=0;mesh.position.set(x,0,z);
  const mat=new THREE.Matrix4(), tint=new THREE.Color(),scale=new THREE.Vector3();
  for(const p of layer.patches.values()) {
    if(!p.sprouts||x<p.x-r||z<p.z-r||x>p.x+p.size+r||z>p.z+p.size+r)continue;
    const items=p.sprouts;
    for(let i=0;i<items.length;i+=6) {
      const dx=p.x-x+items[i],dz=p.z-z+items[i+2];
      if(dx*dx+dz*dz>r*r)continue;
      mat.makeRotationY(items[i+4]);mat.scale(scale.setScalar(items[i+3]));
      mat.setPosition(dx,items[i+1],dz);
      mesh.setMatrixAt(mesh.count,mat);
      mesh.setColorAt(mesh.count++,tint.setScalar(items[i+5]));
    }
  }
  mesh.visible=mesh.count>0;
  if(mesh.visible)for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
    attr.clearUpdateRanges();attr.addUpdateRange(0,mesh.count*attr.itemSize);
    attr.needsUpdate=true;
  }
}
