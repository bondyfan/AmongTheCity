// Bake the real CZ chunk generator and car on the packaging machine only.
import { register } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createCanvas } from '@napi-rs/canvas';
register(new URL('../../tests/three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { buildChunkMeshes, makeMaterials } = await import('../../js/meshes.js');
const { loadCity } = await import('../../js/geo.js');
const { Terrain } = await import('../../js/terrain.js');
const { fetchGrid } = await import('../../js/mapgrid.js');
const { facadeAtlas } = await import('../../js/facadeatlas.js');
const { makeCarMesh } = await import('../../js/vehicles.js');
const { setCarMerge } = await import('../../js/carmesh.js');
const base = 'data/regions/cz/';
globalThis.fetch = async path => {
  if (!path.startsWith(base) || path.includes('..')) throw Error(path);
  return new Response(readFileSync(new URL('../../public/' + path, import.meta.url)));
};
const city = await loadCity(base + 'manifest.json');
await city.ensureTiles(0,-200);
const mats = makeMaterials(), terrain = mats.terrain = new Terrain();
for (const x of [-1,0]) for (const z of [-1,0]) {
  const grid = await fetchGrid(base, 'terrain', x, z, terrain.n);
  terrain.grids.set(x+','+z, new Int16Array(grid));
}
mats.facades = true;
mats.hidden = new Set();
mats._facadeMat = new THREE.MeshLambertMaterial({vertexColors:true});
const wordmark = new THREE.MeshBasicMaterial();
mats.brandMat = () => wordmark;
const canvas = {createElement: () => createCanvas(1,1)};
globalThis.document = canvas;
const atlas = facadeAtlas().image;
setCarMerge(false);
const vehicle = makeCarMesh(0xe82a17,'octavia');
delete globalThis.document;

// Keep a ring of scenery outside the driving area. Heights are in metres.
const left = -360, top = -600, width = 961, depth = 601;
const floor = new Float32Array(width * depth);
for (let i=0; i<floor.length; i++) floor[i] = terrain.heightAt(left + i%width, top + Math.floor(i/width));
const deck = floor.slice();
function drape(a,b,c) {
  const x = b.x-a.x, z = b.z-a.z, u = c.x-a.x, v = c.z-a.z;
  const d = x*v-z*u;
  if (Math.abs(d)<.00001) return;
  const endX = Math.min(left+width-1, Math.max(a.x,b.x,c.x));
  const endZ = Math.min(top+depth-1, Math.max(a.z,b.z,c.z));
  const startX = Math.max(left, Math.ceil(Math.min(a.x,b.x,c.x)));
  for (let j=Math.max(top,Math.ceil(Math.min(a.z,b.z,c.z)));j<=endZ;j++) {
    for (let i=startX;i<=endX;i++) {
      const s = ((i-a.x)*v-(j-a.z)*u)/d, t = ((j-a.z)*x-(i-a.x)*z)/d;
      if (s<0 || t<0 || s+t>1) continue;
      const k = (j-top)*width + i-left;
      const h = a.y + s*(b.y-a.y) + t*(c.y-a.y);
      if (h>deck[k] && h-floor[k]<.55) deck[k]=h;
    }
  }
}

const parts = [], walls = [];
const v = new THREE.Vector3(), n = new THREE.Vector3(), tint = new THREE.Color();
const tri = [0,1,2].map(()=>new THREE.Vector3());
const norm = new THREE.Matrix3(), matrix = new THREE.Matrix4();
const bark = new THREE.CylinderGeometry(.11,.18,1,7);
// Retain the game's tree transforms and species colours. Replace the distant
// shader impostor with a faceted, layered canopy that also casts shadows.
const leaves = new THREE.IcosahedronGeometry(1,1);
const buds = new THREE.IcosahedronGeometry(1,0);
const leafGeo = leaves.attributes.position;
for(let i=0;i<leafGeo.count;i++) {
  v.fromBufferAttribute(leafGeo,i);
  v.multiplyScalar(.84+.11*Math.sin(16*v.x+11*v.y-9*v.z));
  leafGeo.setXYZ(i,v.x,v.y,v.z);
}
leaves.computeVertexNormals();
const white = new THREE.Color(0xffffff);
const rgb = f => Math.round(255*Math.sqrt(Math.max(0,Math.min(1,f))));
const coord = f => Math.round(65535*Math.max(0,Math.min(1,f)));

// Non-indexed triangles keep flat normals and UV seams. Batch by chunk and
// material for native frustum culling. Colour components store sqrt(linear).
function pack(group,car=false) {
  group.updateMatrixWorld(true);
  const pages = new Map();
  function append(type,geo,mat,color,texture,road) {
    const {position,normal,uv,color:col} = geo.attributes;
    if (!normal) return;
    norm.getNormalMatrix(mat);
    const count = geo.index?.count ?? position.count;
    const buf = Buffer.allocUnsafe(count*22);
    for(let i=0;i<count;i++) {
      const j = geo.index ? geo.index.getX(i) : i;
      v.fromBufferAttribute(position,j).applyMatrix4(mat);
      n.fromBufferAttribute(normal,j).applyNormalMatrix(norm);
      if (!Number.isFinite(v.x+v.y+v.z+n.x+n.y+n.z)) throw Error('Invalid mesh');
      if (n.lengthSq()<.5) n.set(0,1,0);
      if (road) {
        tri[i%3].copy(v);
        if (i%3===2) drape(...tri);
      }
      tint.copy(color);
      if (col) tint.multiply(new THREE.Color(col.getX(j),col.getY(j),col.getZ(j)));
      const o = 22*i;
      buf.writeFloatLE(v.x,o); buf.writeFloatLE(v.y,o+4); buf.writeFloatLE(v.z,o+8);
      buf[o+12] = Math.round(n.x*127); buf[o+13] = Math.round(n.y*127); buf[o+14] = Math.round(n.z*127);
      buf[o+15] = rgb(tint.r); buf[o+16] = rgb(tint.g); buf[o+17] = rgb(tint.b);
      let u=0, w=0;
      if(texture && uv) {
        u=uv.getX(j); w=uv.getY(j);
        if (type===4) {
          u=u*texture.repeat.x+texture.offset.x;
          w=1-(w*texture.repeat.y+texture.offset.y);
        }
      }
      buf.writeUInt16LE(coord(u),o+18); buf.writeUInt16LE(coord(w),o+20);
    }
    if (!pages.has(type)) pages.set(type,[]);
    pages.get(type).push(buf);
  }
  group.traverseVisible(o=>{
    if (!o.isMesh || o.material===wordmark || o.material===mats.streetDeco || o.material===mats.motorwayDeco) return;
    const m = o.material;
    const wheel = vehicle.wheels.indexOf(o);
    const type = car ? (wheel>=0 ? 5+wheel : m.map ? 4 : o.userData.shotPart==='glass' ? 3 : 2)
      : m===mats._facadeMat ? 1 : m===mats.flat && !o.castShadow ? 9 : 0;
    for(let i=0; i<(o.isInstancedMesh ? o.count : 1);i++) {
      if(o.isInstancedMesh) {
        o.getMatrixAt(i,matrix);
        matrix.premultiply(o.matrixWorld);
      } else matrix.copy(o.matrixWorld);
      if (o.name==='trees-far') {
        const c = new THREE.Color();
        o.getColorAt(i,c);
        append(0,leaves,matrix,c.clone().multiplyScalar(.76));
        for (let j=0;j<7;j++) {
          const a=j*2.39996, h=(j-3)*.204;
          const radius=Math.sqrt(1-h*h)*.57;
          const transform=new THREE.Matrix4().makeScale(.47,.46,.48)
            .setPosition(Math.cos(a)*radius,h,Math.sin(a)*radius).premultiply(matrix);
          append(0,buds,transform,c.clone().multiplyScalar(.9+.42*h));
        }
        const [x,y,z] = v.setFromMatrixPosition(matrix).toArray();
        const h = Math.max(.5,y-terrain.heightAt(x,z));
        append(0,bark,new THREE.Matrix4().makeScale(1,h,1).setPosition(x,y-h/2,z),new THREE.Color(0x584b3e));
        continue;
      }
      if(wheel>=0) matrix.identity();
      const base = m.vertexColors ? white : m.color ?? white;
      append(type,o.geometry,matrix,base,type===1 ? atlas : m.map,type===9);
    }
  });
  for (const [type,list] of pages) parts.push([type,Buffer.concat(list)]);
}
for(let cz=-6;cz<=0;cz++) for(let cx=-4;cx<=5;cx++) {
  const group = buildChunkMeshes(city,cx,cz,mats);
  if(group) pack(group);
}
pack(vehicle.group,true);
for (const b of city.buildings) {
  if(!b.o?.some(([x,z])=>x>=left-30 && x<left+width+30 && z>=top-30 && z<top+depth+30))continue;
  if(b.t==='roof'||b._pernerShelter!=null || b.minH>2)continue;
  for(let i=0;i<b.o.length;i++) walls.push(...b.o[i],...b.o[(i+1)%b.o.length]);
}
const data=[Buffer.from('ATCWIN01')];
const ints=(...a)=>data.push(Buffer.from(new Int32Array(a).buffer));
const floats=(...a)=>data.push(Buffer.from(new Float32Array(a).buffer));
ints(left,top,width,depth);
data.push(Buffer.from(deck.buffer));
ints(walls.length/4);
data.push(Buffer.from(new Float32Array(walls).buffer));
for (const wheel of vehicle.wheels) floats(...wheel.position.toArray());
let decal;
vehicle.group.traverseVisible(o=>{if(o.material?.map) decal=o.material.map.image;});
const sticker = decal.getContext('2d').getImageData(0,0,decal.width,decal.height);
for(const img of [atlas,sticker]) {
  ints(img.width,img.height);
  if (img===atlas) for(let i=3;i<img.data.length;i+=4) img.data[i]=255;
  data.push(Buffer.from(img.data));
}
ints(parts.length);
let vertices=0;
for(const [type,buf] of parts) {
  if (buf.length%66) throw Error('Incomplete triangle');
  ints(type,buf.length/22);
  vertices+=buf.length/22;
  data.push(buf);
}
const compressed = gzipSync(Buffer.concat(data),{level:4});
writeFileSync(new URL('pardubice.atc.gz',import.meta.url),compressed);
console.log({triangles:vertices/3,batches:parts.length,walls:walls.length/4,bytes:compressed.length});
