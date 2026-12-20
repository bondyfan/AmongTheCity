import * as THREE from 'three';
import { weave } from './patterns.js';

function surface(material, mesh) {
  if (material.isShaderMaterial) {
    if (material.uniforms.uZenith && material.uniforms.uSunDir) return 'sky';
    if (material.name==='Inland water') return 'water';
    return null;
  }
  if (!(material.isMeshStandardMaterial || material.isMeshLambertMaterial ||
        material.isMeshPhongMaterial || material.isMeshBasicMaterial)) return null;
  if (!material.depthTest || !material.colorWrite || material.blending===THREE.AdditiveBlending) return null;
  const key=material.customProgramCacheKey();
  if (material.transparent && !material.depthWrite && !key.startsWith('atc-glass-')) return null;
  if (key.startsWith('surfaces-')) return 'road';
  if (key.startsWith('atc-tree-lamp-')) return 'tree';
  if (mesh.isSkinnedMesh || /^(people-|citizen-|carbody|car-lamp|carlamp)/.test(key)) return 'mobile';
  return 'stone';
}

// A separate WebGL material identity, inheriting live maps, sides, colours,
// version and uniforms from the game. Do not copy textures or reassign a mesh.
// Three's dispose events and WebGL program references must be our own.
function makeVariant(source, role, uniforms) {
  const {id,uuid}=new THREE.Material();
  const variant=Object.create(source,{
    id:{value:id},uuid:{value:uuid},_listeners:{value:undefined,writable:true}
  });
  if (source.isShaderMaterial) variant.uniforms={...source.uniforms};
  variant.customProgramCacheKey=()=>source.customProgramCacheKey()+'|prism-1-'+role;
  variant.onBeforeCompile=(shader,renderer)=>{
    source.onBeforeCompile(shader,renderer);
    weave(shader,role,uniforms);
  };
  return variant;
}

export class VisionMaterials {
  constructor(uniforms) {
    this.uniforms=uniforms;
    this.variants=new Map();
    this.skip=new WeakSet();
    this.draw=(camera,scene,geometry,source,mesh,group)=>{
      let material=source;
      if (camera===this.camera && scene===this.scene && mesh.isMesh && !this.skip.has(source)) {
        material=this.variants.get(source)?.variant ?? this.add(source,mesh);
      }
      return this.direct.call(this.renderer,camera,scene,geometry,material,mesh,group);
    };
  }
  add(source,mesh) {
    if (!this.budget) return source;
    const role=surface(source,mesh);
    if (!role) {
      this.skip.add(source);
      return source;
    }
    this.budget--;
    const variant=makeVariant(source,role,this.uniforms);
    const drop=()=>{
      source.removeEventListener('dispose',drop);
      this.variants.delete(source);
      variant.dispose();
    };
    source.addEventListener('dispose',drop);
    this.variants.set(source,{role,variant,drop});
    return variant;
  }
  // Three has already culled, sorted and run this object's draw hooks here.
  // Limit substitution to the player's scene, never shadows or post passes.
  begin(renderer,scene,camera) {
    this.finish();
    // Spread first-use GPU work across the faint start of the fade-in.
    this.budget=this.uniforms.t.value<7 ? 1 : Infinity;
    this.renderer=renderer;
    this.scene=scene;
    this.camera=camera;
    this.direct=renderer.renderBufferDirect;
    renderer.renderBufferDirect=this.draw;
  }
  finish() {
    if (this.renderer?.renderBufferDirect===this.draw) this.renderer.renderBufferDirect=this.direct;
    this.renderer=this.scene=this.camera=this.direct=null;
  }
  dispose() {
    this.finish();
    for (const {drop} of this.variants.values()) drop();
  }
}
