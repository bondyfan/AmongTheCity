import * as THREE from 'three';
import { CHUNK } from './config.js';
import { groundOf } from './treeshapes.js';
import { U } from './carpaint.js';

// A dedicated scene. No recursion, original callbacks, shadow casters, post,
// distant interiors or new streaming requests. Borrow buffers for one draw.
// Distance in alpha allows the roof profile to occlude cars around corners.
const FAR = 72;
const vertexShader = /* glsl */`
  varying vec3 vTint;
  varying vec3 vPoint;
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
    vTint *= .61 + .34*max(0.,dot(normalW,vec3(.35,.8,.42)));
    vPoint = (modelViewMatrix*p).xyz;
    gl_Position = projectionMatrix * vec4(vPoint,1.);
  }`;
const fragmentShader = /* glsl */`
  varying vec3 vTint, vPoint;
  uniform vec3 uCarSky[3];
  void main() {
    gl_FragColor = vec4(vTint*(.035 + 1.65*uCarSky[1].rgb), clamp(length(vPoint)/72.,.005,.995));
  }`;

function material(car) {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, vertexColors: true, side: THREE.DoubleSide,
    uniforms: { uCarSky: U.uCarSky, paint: { value: new THREE.Color() } },
    defines: car ? { CAR: 1 } : {},
  });
}

export function rearCamera() {
  const view = new THREE.PerspectiveCamera(36, 2.28, .18, FAR);
  const target = new THREE.WebGLRenderTarget(256,128,{generateMipmaps:false,stencilBuffer:false});
  const scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = false;
  const flat = material(false), pool = [], cars = [];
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
    const n = (geo.index || geo.attributes.position).count/3;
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
      crowns.setMatrixAt(crowns.count,instance);
      // Worker buffers contain normalized bytes. getColorAt reads raw bytes.
      colour.fromBufferAttribute(batch.instanceColor,i);
      const species=((Math.round(colour.r*255)&3)<<2)|(Math.round(colour.b*255)&3);
      extent.setFromMatrixScale(instance);
      const h=groundOf(species)*extent.y;
      stem.makeScale(1,h,1).setPosition(centre.center.x,centre.center.y-h*.5,centre.center.z);
      trunks.setMatrixAt(crowns.count,stem);
      crowns.setColorAt(crowns.count++,colour);
    }
  }
  function render(r,world,car,eye,dir,stats) {
    view.position.copy(eye);
    view.lookAt(aim.copy(eye).add(dir));
    view.updateMatrixWorld();
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
    end = vehicles = triangles = crowns.count = 0;
    // Read the individual vehicle transforms, including pooled wheels.
    // The main camera's draw list deliberately omits those behind it.
    for(const obj of world.children) {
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
    target.dispose();
    flat.dispose();
    for(const m of cars) m.dispose();
    trunks.dispose();
    wood.dispose();
    crowns.dispose();
    crownGeo.dispose();
    scene.clear();
  }};
}
