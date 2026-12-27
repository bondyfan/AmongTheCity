// One transparent draw after opaque skinning. The imported rigs write the
// actual bone palette in onBeforeRender, later than scene.updateMatrixWorld.
import * as THREE from 'three';
import { climate } from './climate.js';
import { localLight } from './roomlight.js';

const MAX = 256, live = [];
const soles = new WeakMap();
const privateDecks = new WeakMap();
let blob = null;

// Identify two support points per shoe on the bind surface once per shared
// geometry. This also handles the procedural citizens and mixed body meshes.
function supports(geo, band=.048) {
  const { position: p } = geo.attributes;
  if (soles.has(p)) return soles.get(p);
  const pts = [];
  for (const sign of [-1, 1]) {
    let y = Infinity, z0 = Infinity, z1 = -Infinity, x = 0, count = 0;
    for (let i = 0; i < p.count; i++) {
      if (p.getX(i) * sign > 0) y = Math.min(y, p.getY(i));
    }
    for (let i = 0; i < p.count; i++) {
      if (p.getX(i) * sign <= 0 || p.getY(i) > y + band) continue;
      z0 = Math.min(z0, p.getZ(i)); z1 = Math.max(z1, p.getZ(i));
      x += p.getX(i); count++;
    }
    if (!count || z1 - z0 < .07 || z1 - z0 > .55) break;
    x /= count;
    for (const t of [.22, .82]) {
      const z = THREE.MathUtils.lerp(z0, z1, t);
      let idx = -1, score = Infinity;
      for (let i = 0; i < p.count; i++) {
        if (p.getX(i) * sign <= 0 || p.getY(i) > y + band) continue;
        const s = (p.getX(i)-x)**2 + (p.getZ(i)-z)**2 + 3*(p.getY(i)-y)**2;
        if (s < score) { idx = i; score = s; }
      }
      pts.push(idx);
    }
  }
  // Some simple rigs have only the toe in the lowest row of vertices.
  if (pts.length < 4 && band < .07) return supports(geo,.075);
  const result = pts.length === 4 ? pts : null;
  soles.set(p, result);
  return result;
}

const v = new THREE.Vector3(), q = new THREE.Vector3(), mat = new THREE.Matrix4();
function skin(body, i) {
  const { position, skinIndex, skinWeight } = body.geometry.attributes;
  const palette = body.skeleton.boneMatrices;
  v.fromBufferAttribute(position, i).applyMatrix4(body.bindMatrix);
  q.set(0,0,0);
  for (let j = 0; j < 4; j++) {
    const w = skinWeight.getComponent(i, j);
    if (!w) continue;
    const e = palette, k = skinIndex.getComponent(i, j) * 16;
    q.x += w * (e[k]*v.x + e[k+4]*v.y + e[k+8]*v.z + e[k+12]);
    q.y += w * (e[k+1]*v.x + e[k+5]*v.y + e[k+9]*v.z + e[k+13]);
    q.z += w * (e[k+2]*v.x + e[k+6]*v.y + e[k+10]*v.z + e[k+14]);
  }
  return q.applyMatrix4(mat);
}

// Stay on the same deck. Reject a jump to another floor and kerb-sized steps
// across a single shoe. Only refresh the local tangent after moving.
function tangent(rec, world, p) {
  if (!world?.surfaceY || (Math.abs(rec.x-p.x)+Math.abs(rec.z-p.z)+Math.abs(rec.y-p.y)<.085 && rec.age++ < 15)) return;
  rec.x = p.x; rec.z = p.z; rec.y = p.y; rec.age = 0;
  const h = world.surfaceY(p.x, p.z, p.y).y;
  const support=world.supportY?.(p.x,p.z,p.y+.095) ?? p.y;
  rec.clearance=Number.isFinite(support) ? Math.max(0,p.y-support) : 0;
  rec.dx = rec.dz = rec.gap = 0;
  if (Math.abs(p.y-h) > 1.65 || h > p.y+.12) return;
  // Pavement, tactile tiles and road paint can sit above either the
  // walking collision plane or the surface used by the wheels.
  const floor = Number.isFinite(support) && support-h<.3 ? Math.max(support,h) : h;
  rec.gap = p.y-floor;
  const dx = world.surfaceY(p.x+.21,p.z,h).y - world.surfaceY(p.x-.21,p.z,h).y;
  const dz = world.surfaceY(p.x,p.z+.21,h).y - world.surfaceY(p.x,p.z-.21,h).y;
  if (Math.abs(dx)<.118) rec.dx = dx/.42;
  if (Math.abs(dz)<.118) rec.dz = dz/.42;
}

function sync(mesh, scene, camera) {
  const u = mesh.material.uniforms, tex = u.contacts.value, a = tex.image.data;
  const world = privateDecks.has(scene) ? null : globalThis.__atc?.world, eye = camera.position;
  let n = 0;
  for (const rec of live) {
    const {group, mesh:body} = rec, p = group.position, r = group.rotation;
    // A layer with an identity transform can own walkers in world coordinates.
    // Ignore detached layers and local poses inside vehicles and buildings.
    const parent = group.parent;
    if (parent !== scene && !(parent?.parent === scene && parent.visible && parent.userData.worldSpaceContacts)) continue;
    if (!group.visible || body.userData.far || !body.visible ||
        Math.abs(r.x)>.35 || Math.abs(r.z)>.35 || n>=MAX) continue;
    const d2 = eye.distanceToSquared(p);
    if (d2 > 62*62) continue;
    const near = d2 < 19*19;
    const pts = near && body.skeleton && supports(body.geometry);
    if (near) tangent(rec, world, p);
    const k = n++ * 20, s = group.scale.x, gap = near ? rec.gap : 0;
    const dx = near ? rec.dx : 0, dz = near ? rec.dz : 0, lift=near?rec.clearance:0;
    a[k]=p.x; a[k+1]=p.y-gap+.043; a[k+2]=p.z; a[k+3]=s;
    a[k+4]=dx; a[k+5]=dz;
    a[k+6]=pts ? 1-THREE.MathUtils.smoothstep(d2,144,361) : 0;
    a[k+7]=1-THREE.MathUtils.smoothstep(lift,.08,.56);
    if (!pts) continue;
    mat.multiplyMatrices(body.matrixWorld, body.bindMatrixInverse);
    for (let j=0; j<4; j++) {
      skin(body, pts[j]);
      const x = q.x-p.x, z = q.z-p.z, o=k+8+j*3;
      a[o]=x; a[o+1]=z;
      a[o+2]=Math.max(0, q.y-p.y+lift-dx*x-dz*z);
    }
  }
  mesh.count=n;
  u.strength.value=1-.31*climate.wet;
  tex.needsUpdate=true;
}

function build() {
  const tex = new THREE.DataTexture(new Float32Array(20*MAX),5,MAX,THREE.RGBAFormat,THREE.FloatType);
  const geo=new THREE.PlaneGeometry(2,2);
  const m = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1,
    uniforms:{contacts:{value:tex},strength:{value:1}},
    vertexShader:`
      uniform highp sampler2D contacts;
      varying vec2 offset;
      varying vec4 param;
      varying vec3 a,b,c,d;
      vec4 fetchRow(int i){return texelFetch(contacts, ivec2(i,gl_InstanceID),0);}
      void main(){
        vec4 root=fetchRow(0), slope=fetchRow(1);
        vec4 t=fetchRow(2), j=fetchRow(3), k=fetchRow(4);
        a=t.xyz; b=vec3(t.w,j.xy); c=vec3(j.zw,k.x); d=k.yzw;
        offset=vec2(position.x,-position.y)*root.w*mix(.45,1.04,slope.z);
        vec3 p=root.xyz+vec3(offset.x,dot(slope.xy,offset),offset.y);
        param=vec4(root.w,slope.zw,0.);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 offset;
      varying vec4 param;
      varying vec3 a,b,c,d;
      uniform float strength;
      float sole(vec3 start,vec3 end) {
        vec2 axis=end.xy-start.xy;
        float t=clamp(dot(offset-start.xy,axis)/max(.0001,dot(axis,axis)),0.,1.);
        float h=mix(start.z,end.z,t);
        vec2 q=offset-mix(start.xy,end.xy,t);
        float r=dot(q,q)/(param.x*param.x);
        float lift=smoothstep(.008,.106,h);
        return (1.-lift)*(.49*exp2(-r/(.006+lift*.014))+.21*exp2(-r/.028));
      }
      void main(){
        float base=exp2(-dot(offset,offset)/(.061*param.x*param.x));
        float feet=param.y>0. ? max(sole(a,b),sole(c,d)) : 0.;
        float shade=mix(.32*base,.13*base+feet*(1.-.13*base),param.y);
        gl_FragColor=vec4(.006,.008,.012,shade*strength*param.z);
      }`
  });
  const mesh = new THREE.InstancedMesh(geo,m,MAX);
  mesh.frustumCulled=false; mesh.renderOrder=-1; mesh.matrixAutoUpdate=false;
  mesh.onBeforeRender=(_,scene,camera)=>sync(mesh,scene,camera);
  return mesh;
}
export function addBlob(group,mesh) {
  localLight(mesh.material);
  const rec={group,mesh,dx:0,dz:0,gap:0,clearance:0};
  live.push(rec);
  return rec;
}
export function removeBlob(rec) {
  const i=live.indexOf(rec);
  if(i>=0){live[i]=live[live.length-1];live.pop();}
}
export function blobsIn(scene) {
  if(privateDecks.has(scene))return;
  if(!blob)blob=build();
  if(blob.parent!==scene)scene.add(blob);
}
// A hidden match can render while the city is still drawing. Keep the two
// batches independent and never sample terrain at arena-local coordinates.
export function flatDeckContacts(scene) {
  const deck=build();
  privateDecks.set(scene,deck);
  scene.add(deck);
  return ()=>{
    privateDecks.delete(scene);
    deck.removeFromParent();
    deck.material.uniforms.contacts.value.dispose();
    deck.geometry.dispose();deck.material.dispose();deck.dispose();
  };
}
export function disposeBlobs(){
  if(!blob)return;
  blob.removeFromParent(); blob.material.uniforms.contacts.value.dispose();
  blob.geometry.dispose(); blob.material.dispose(); blob.dispose(); blob=null;
}
