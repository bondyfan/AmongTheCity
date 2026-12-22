import * as THREE from 'three';
import { CHUNK } from './config.js';
import { groundOf, SP } from './treeshapes.js';
import { U } from './carpaint.js';
import { climate } from './climate.js';
import { rutFade } from './snow-ruts.js';

// A dedicated scene. No recursion, original callbacks, shadow casters, post,
// distant interiors or new streaming requests. Borrow buffers for one draw.
// Distance in alpha allows the roof profile to occlude cars around corners.
const FAR = 72;
const vertexShader = /* glsl */`
  varying vec3 vTint;
  varying vec3 vPoint;
  uniform float snow;
  #ifdef TRACKS
    attribute float laid;
    uniform float uRutTime;
    varying float vTrack;
  #endif
  #if !defined(CAR) && !defined(USE_INSTANCING)
    attribute float surf;
  #endif
  #ifdef CAR
    attribute vec4 cfx;
    attribute vec4 cpbr;
    uniform vec3 paint;
  #endif
  void main(){
    vec4 p = vec4(position,1.);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix*p;
      n = mat3(instanceMatrix)*n;
      vTint = instanceColor.rgb;
    #else
      vTint = color.rgb;
    #endif
    #ifdef CAR
      vTint = mix(vTint, paint, cfx.x);
      if(cpbr.z>2.) vTint = vec3(.065,.092,.13);
      vTint += vec3(.56,.49,.39)*cfx.y + vec3(.26,.002,.001)*cfx.z;
    #endif
    vec3 normalW = normalize(mat3(modelMatrix)*n);
    #ifdef TRACKS
      // Alpha in the target holds depth. Fade the tread into the snow
      // colour before writing it and clip the transparent edges.
      vTrack = color.a * (${rutFade});
      vTint = mix(vec3(.75,.82,.90), vTint*.74, vTrack);
    #elif !defined(CAR)
      // The rear view has its own simplified materials. Carry the snow
      // line across the mirror without sampling the terrain textures.
      #ifdef USE_INSTANCING
        float bank = .79 * smoothstep(.08,.72,normal.y);
      #else
        float bank = surf < 5.5 ? .92 : (abs(surf-6.) < .5 ? .11 : .48);
        bank *= 1. - step(10.5, surf);
      #endif
      vTint = mix(vTint,vec3(.75,.82,.90),snow * bank * smoothstep(.16,.88,normalW.y));
    #endif
    vTint *= .61 + .34*max(0.,dot(normalW,vec3(.35,.8,.42)));
    vPoint = (modelViewMatrix*p).xyz;
    gl_Position = projectionMatrix * vec4(vPoint,1.);
  }`;
const fragmentShader = /* glsl */`
  varying vec3 vTint, vPoint;
  uniform vec3 uCarSky[3];
  #ifdef TRACKS
    varying float vTrack;
  #endif
  void main() {
    #ifdef TRACKS
      if (vTrack < .08) discard;
    #endif
    gl_FragColor = vec4(vTint*(.035 + 1.65*uCarSky[1].rgb), clamp(length(vPoint)/72.,.005,.995));
  }`;

function material(car) {
  const m = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, vertexColors: true, side: THREE.DoubleSide,
    uniforms: { uCarSky: U.uCarSky, paint: { value: new THREE.Color() }, snow: { value: 0 } },
    defines: car ? { CAR: 1 } : {},
  });
  m.defaultAttributeValues.surf = [11]; // borrowed wheels have no terrain layer
  return m;
}

export function rearCamera() {
  const view = new THREE.PerspectiveCamera(36, 2.28, .18, FAR);
  const targets = [];
  const scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = false;
  const flat = material(false), tracks = material(false), pool = [], cars = [];
  tracks.defines.TRACKS = 1;
  tracks.uniforms.uRutTime = { value: 0 };
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), aim = new THREE.Vector3();
  const centre = new THREE.Sphere(new THREE.Vector3(), 4);
  const crownGeo = new THREE.SphereGeometry(1,6,4);
  const crowns = new THREE.InstancedMesh(crownGeo,flat,192);
  const wood = new THREE.CylinderGeometry(.075,.12,1,4,1,true);
  const trunks = new THREE.InstancedMesh(wood,flat,192);
  trunks.frustumCulled=false;
  const bark=new THREE.Color(0x4b3b31);
  const stem=new THREE.Matrix4(), extent=new THREE.Vector3();
  for(let i=0;i<192;i++) trunks.setColorAt(i,bark);
  crowns.frustumCulled = false;
  const colour = new THREE.Color(), instance = new THREE.Matrix4();
  crowns.setColorAt(0,colour);
  scene.add(crowns,trunks);
  const clear = new THREE.Color();
  let end = 0, vehicles = 0, triangles = 0;
  function borrow(src,mat) {
    if (!src?.visible || !src.geometry.attributes.color) return;
    const geo = src.geometry;
    const n = Math.min(geo.drawRange.count,(geo.index || geo.attributes.position).count)/3;
    if (triangles+n > 180000 || end>=52) return;
    if (!pool[end]) {
      const o = new THREE.Mesh(geo,mat);
      o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false;
      pool.push(o);
      scene.add(o);
    }
    const o = pool[end++];
    o.geometry = geo;
    o.material = mat;
    o.visible = true;
    o.matrixWorld.copy(src.matrixWorld);
    triangles += n;
  }
  function canopy(batch){
    if (!batch.instanceColor) return;
    for (let i=0; i<Math.min(batch.count,512) && crowns.count<192; i++) {
      batch.getMatrixAt(i,instance);
      instance.premultiply(batch.matrixWorld);
      centre.center.setFromMatrixPosition(instance);
      if (!frustum.intersectsSphere(centre)) continue;
      // Worker buffers contain normalized bytes. getColorAt reads raw bytes.
      colour.fromBufferAttribute(batch.instanceColor,i);
      const species=((Math.round(colour.r*255)&3)<<2)|(Math.round(colour.b*255)&3);
      extent.setFromMatrixScale(instance);
      const h=groundOf(species)*extent.y;
      stem.makeScale(1,h,1).setPosition(centre.center.x,centre.center.y-h*.5,centre.center.z);
      trunks.setMatrixAt(crowns.count,stem);
      if (climate.bare) {
        if (species===SP.PINE || species===SP.SPRUCE) {
          colour.multiplyScalar(.47);
        } else if (species!==SP.PALM) {
          // Narrow, dark wood instead of billows of summer foliage.
          instance.scale(extent.set(.26,.84,.26));
          colour.copy(bark);
        }
      }
      crowns.setMatrixAt(crowns.count,instance);
      crowns.setColorAt(crowns.count++,colour);
    }
  }
  function render(r,world,car,eye,dir,stats,slot=0) {
    const target = targets[slot] ??= new THREE.WebGLRenderTarget(256,128,{generateMipmaps:false,stencilBuffer:false});
    flat.uniforms.snow.value = climate.snow;
    view.position.copy(eye);
    view.lookAt(aim.copy(eye).add(dir));
    view.updateMatrixWorld();
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
    end = vehicles = triangles = crowns.count = 0;
    // Read the individual vehicle transforms, including pooled wheels.
    // The main camera's draw list deliberately omits those behind it.
    for(const obj of world.children) {
      if (obj.visible && obj.userData.rutClock) {
        tracks.uniforms.uRutTime.value = obj.userData.rutClock.value;
        borrow(obj,tracks);
        continue;
      }
      const state = obj.userData.carState;
      if (!state || !obj.visible || obj===car.mesh || vehicles>=12) continue;
      if (obj.position.distanceToSquared(eye)>FAR*FAR) continue;
      centre.center.copy(obj.position);
      if (!frustum.intersectsSphere(centre)) continue;
      const body = obj.userData.lod.far_ ? state.far : state.body;
      if (!body?.visible || !body.parent.visible || !body.geometry.attributes.cfx) continue;
      obj.updateWorldMatrix(true,true);
      const mat = cars[vehicles++] ??= material(true);
      mat.uniforms.paint.value.copy(body.material.color);
      borrow(body,mat);
      if (!obj.userData.lod.far_) for (const w of obj.userData.lod.wheels) borrow(w,flat);
    }
    for (const group of world.children) {
      if (!group.visible || !group.name.startsWith('chunk:')) continue;
      const dx=Math.max(0,Math.abs(group.position.x-eye.x)-CHUNK*.5);
      const dz=Math.max(0,Math.abs(group.position.z-eye.z)-CHUNK*.5);
      if (dx*dx+dz*dz>FAR*FAR) continue;
      for(const src of group.children) {
        if (!src.visible) continue;
        if (src.name==='trees-far' && src.isInstancedMesh) canopy(src);
        else if (src.geometry?.attributes.surf && !src.isInstancedMesh && frustum.intersectsObject(src)) borrow(src,flat);
      }
    }
    trunks.count = crowns.count;
    trunks.visible = crowns.visible = crowns.count>0;
    if (crowns.visible) trunks.instanceMatrix.needsUpdate = crowns.instanceMatrix.needsUpdate = crowns.instanceColor.needsUpdate = true;
    const prev = r.getRenderTarget(), alpha = r.getClearAlpha(), shadows = r.shadowMap;
    const auto=shadows.autoUpdate, due=shadows.needsUpdate;
    r.getClearColor(clear);
    try {
      shadows.autoUpdate=shadows.needsUpdate=false;
      r.setRenderTarget(target);
      r.setClearColor(0,0);
      r.render(scene,view);
      stats.frames++;
      stats.draws=r.info.render.calls;
      stats.triangles=r.info.render.triangles;
      stats.cars=vehicles;
      stats.crowns=crowns.count;
    } finally {
      r.setRenderTarget(prev);
      r.setClearColor(clear,alpha);
      shadows.autoUpdate=auto;
      shadows.needsUpdate=due;
      // Do not retain streamed geometry through the pool between captures.
      for(let i=0;i<end;i++) { pool[i].visible=false; pool[i].geometry=null; }
    }
    return target.texture;
  }
  return {render,dispose(){
    for (const target of targets) target?.dispose();
    flat.dispose();
    tracks.dispose();
    for(const m of cars) m.dispose();
    trunks.dispose();
    wood.dispose();
    crowns.dispose();
    crownGeo.dispose();
    scene.clear();
  }};
}
