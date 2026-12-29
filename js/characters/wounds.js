// A confirmed shot projects a stain onto a small patch of the posed skin.
// Copy the original bind vertices and weights so that walking, turning and
// falling move it with the fabric. No shared avatar asset is painted.
import * as THREE from 'three';

const LIMIT = 5;
const marked = new WeakMap();
let stain;

// A dark centre, an uneven soak into the cloth and scattered droplets.
function bloodMaterial() {
  if (stain) return stain;
  const n = 128, rgba = new Uint8Array(n*n*4);
  let seed = 193;
  const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296;
  function spot(x,y,r,stretch,alpha,red) {
    for (let j=Math.max(0,Math.floor(y-r*stretch)); j<Math.min(n,y+r*stretch); j++)
      for (let i=Math.max(0,Math.floor(x-r)); i<Math.min(n,x+r); i++) {
        const d = Math.hypot(i-x,(j-y)/stretch)/r;
        const a = Math.min(1,(1-d)*2.8 + random()*.16) * alpha;
        const k = (j*n+i)*4;
        if (a<=0) continue;
        rgba[k] = red*.66 + random()*12;
        rgba[k+1] = red*.084;
        rgba[k+2] = red*.15;
        rgba[k+3] = Math.max(rgba[k+3],255*a);
      }
  }
  spot(64,64,32,1.16,.65,108);
  for (let i=0;i<48;i++) {
    const t = random()*Math.PI*2, r = random()*25;
    spot(64+Math.sin(t)*r,64+Math.cos(t)*r,5+random()*10,1.25,.84,100+random()*42);
  }
  for (let i=0;i<190;i++) {
    const t = random()*Math.PI*2, r = 17 + 42*random();
    spot(64+Math.sin(t)*r,64+Math.cos(t)*r,.6+random()**3*5*(1.24-r/64),1+random()*.9,.94,123+random()*44);
  }
  for (let i=0;i<9;i++) spot(61+random()*6,60+random()*8,2+random()*6,1.2,1,45+random()*33);
  const map = new THREE.DataTexture(rgba,n,n);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return stain = new THREE.MeshStandardMaterial({map, roughness:.94, transparent:true, depthWrite:false,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2});
}

const dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
const projection = new THREE.Matrix4(), matrix = new THREE.Matrix4();
const vertex = new THREE.Vector3(), pos = new THREE.Vector3(), bone = new THREE.Vector3();
const tri = new THREE.Triangle(), zero = new THREE.Vector3(), closest = new THREE.Vector3();

// human.js writes boneMatrices directly, with dummy Bone nodes. Use exactly
// those matrices, including for a separate head on another person's skeleton.
function project(mesh, radius) {
  const g = mesh.geometry, {position,skinWeight,skinIndex} = g.attributes;
  const sk = mesh.skeleton;
  mesh.updateWorldMatrix(true,false);
  if (mesh.bindMode === 'attached') sk.update();
  matrix.multiplyMatrices(projection,mesh.matrixWorld).multiply(mesh.bindMatrixInverse);
  const coords = new Float32Array(position.count*3);
  const m = sk.boneMatrices;
  for (let i=0;i<position.count;i++) {
    vertex.fromBufferAttribute(position,i).applyMatrix4(mesh.bindMatrix);
    const {x,y,z}=vertex;
    pos.set(0,0,0);
    for (let j=0;j<4;j++) {
      const w = skinWeight.getComponent(i,j);
      if (!w) continue;
      const k = skinIndex.getComponent(i,j)*16;
      bone.set(m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12],
        m[k+1]*x+m[k+5]*y+m[k+9]*z+m[k+13],
        m[k+2]*x+m[k+6]*y+m[k+10]*z+m[k+14]);
      pos.addScaledVector(bone,w);
    }
    pos.applyMatrix4(matrix).toArray(coords,i*3);
  }
  // The collision capsules can sit slightly outside the actual clothes.
  // Choose the closest facing patch, favouring the line of fire.
  const ix = g.index?.array, candidates = [];
  let distance = Infinity, centre;
  const {a,b,c} = tri;
  const end = Math.min((ix?.length ?? position.count),g.drawRange.start+g.drawRange.count);
  for (let i=g.drawRange.start;i<end;i+=3) {
    const ia=ix ? ix[i] : i, ib=ix ? ix[i+1] : i+1, ic=ix ? ix[i+2] : i+2;
    a.fromArray(coords,ia*3); b.fromArray(coords,ib*3); c.fromArray(coords,ic*3);
    if (Math.min(a.x,b.x,c.x)>radius*2 || Math.max(a.x,b.x,c.x)<-radius*2 ||
        Math.min(a.y,b.y,c.y)>radius*2 || Math.max(a.y,b.y,c.y)<-radius*2 ||
        Math.min(a.z,b.z,c.z)>.34 || Math.max(a.z,b.z,c.z)<-.34 ||
        (b.x-a.x)*(c.y-a.y) <= (b.y-a.y)*(c.x-a.x)) continue;
    candidates.push(ia,ib,ic);
    a.z*=.22; b.z*=.22; c.z*=.22;
    tri.closestPointToPoint(zero,closest);
    const d = closest.lengthSq();
    if (d>=distance) continue;
    distance=d;
    centre=closest.clone();
    centre.z/=.22;
  }
  if (centre && distance<.15**2) return {mesh,coords,candidates,distance,centre};
}

function removeMarks() {
  const list = marked.get(this);
  if (!list) return;
  for (const mark of list) {
    mark.removeFromParent();
    mark.geometry.dispose();
  }
  this.removeEventListener('removed',removeMarks);
  marked.delete(this);
}

export function clearWounds(group) {
  for (const m of group?.children ?? []) if (marked.has(m)) removeMarks.call(m);
}

export function wound(group, point, direction, head = false) {
  if (!group?.children || !point || !direction) return;
  dir.copy(direction).normalize();
  if (!dir.lengthSq()) return;
  right.set(0,1,0);
  if (Math.abs(dir.y)>.99) right.set(0,0,1);
  right.crossVectors(dir,right).normalize();
  up.crossVectors(right,dir);
  projection.makeBasis(right,up,dir).setPosition(point.x,point.y,point.z).invert();
  const radius = (head ? .057 : .083) * (.89 + Math.random()*.2);
  const angle = Math.random()*Math.PI*2;
  const co = Math.cos(angle)/(radius*2), si = Math.sin(angle)/(radius*2);
  let hit;
  for (const m of group.children) {
    if (!m.isSkinnedMesh || !m.geometry.attributes.skinWeight) continue;
    const patch = project(m,radius);
    if (patch && (!hit || patch.distance<hit.distance)) hit=patch;
  }
  if (!hit) return;
  const {mesh,coords,candidates,centre} = hit;
  const src = mesh.geometry.attributes;
  const p=[], normals=[], uv=[], indices=[], weights=[];
  const {a,b,c}=tri;
  for (let i=0;i<candidates.length;i+=3) {
    a.fromArray(coords,candidates[i]*3);
    b.fromArray(coords,candidates[i+1]*3);
    c.fromArray(coords,candidates[i+2]*3);
    tri.closestPointToPoint(centre,closest);
    if (closest.distanceToSquared(centre)>radius*radius) continue;
    for (let j=i;j<i+3;j++) {
      const v=candidates[j];
      p.push(src.position.getX(v),src.position.getY(v),src.position.getZ(v));
      if (src.normal) normals.push(src.normal.getX(v),src.normal.getY(v),src.normal.getZ(v));
      const x=coords[3*v]-centre.x, y=coords[3*v+1]-centre.y;
      uv.push(.5+x*co-y*si,.5+x*si+y*co);
      for(let k=0;k<4;k++) {
        indices.push(src.skinIndex.getComponent(v,k));
        weights.push(src.skinWeight.getComponent(v,k));
      }
    }
  }
  if (!p.length) return;
  let list = marked.get(mesh);
  if (!list) {
    marked.set(mesh,list=[]);
    mesh.addEventListener('removed',removeMarks);
  }
  if (list.length>=LIMIT) {
    const old=list.shift();
    old.removeFromParent();
    old.geometry.dispose();
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  // Keep the fabric's shading as the patch moves with the skeleton.
  if (normals.length) geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  else geo.computeVertexNormals();
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));
  geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  const mark=new THREE.SkinnedMesh(geo,bloodMaterial());
  mark.name='bullet-stain';
  mark.receiveShadow=true;
  mark.bindMode=mesh.bindMode;
  mark.bind(mesh.skeleton,mesh.bindMatrix);
  mark.boundingSphere=mesh.boundingSphere;
  mark.renderOrder=2;
  mesh.add(mark);
  list.push(mark);
  return mark;
}
