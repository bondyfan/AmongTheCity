import { BufferAttribute, BufferGeometry, DataTexture, Mesh, MeshStandardMaterial, RedFormat } from 'three';
import { drawdown, rainPool, POOL_SIZE } from '../rain-pools.js';

const meshes = new WeakMap();

// Store full levels relative to the site for precision far from Pardubice.
// Lower the whole sheet in the draw transform as the rain eases. The depth
// buffer cuts the retreating edge and leaves grass tips above water.
export function poolMesh(pool) {
  if (meshes.has(pool)) return meshes.get(pool);
  const {n,step,left,top,beds,capacities,grass,source}=pool;
  const size=(n+1)/2;
  // Signed metres in a single channel, quantisation error below 0.8 mm.
  const bytes=Uint8Array.from(source,d=>Math.round((d+.08)*255/.38));
  const map=new DataTexture(bytes,size,size,RedFormat);
  map.needsUpdate=true;
  const material=new MeshStandardMaterial({map});
  material.userData.rainPool=true;
  const points=new Float32Array(3*n*n);
  const uv=new Float32Array(2*n*n);
  const grid=new Float32Array(2*n*n);
  const indices=[];
  for (let j=0,k=0; j<n; j++) for (let i=0; i<n; i++,k++) {
    points[3*k]=i*step;
    points[3*k+1]=beds[k]+capacities[k];
    points[3*k+2]=j*step;
    uv[2*k]=grass[k];
    uv[2*k+1]=capacities[k];
    grid[2*k]=i*.5;
    grid[2*k+1]=j*.5;
    if (i===n-1 || j===n-1) continue;
    if (Math.max(capacities[k],capacities[k+1],capacities[k+n],capacities[k+n+1])>0)
      indices.push(k,k+n,k+1, k+1,k+n,k+n+1);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(points,3));
  geometry.setAttribute('uv',new BufferAttribute(uv,2));
  geometry.setAttribute('uv1',new BufferAttribute(grid,2));
  geometry.setIndex(indices);
  const mesh=new Mesh(geometry,material);
  // Blend over the finished street but still write depth before glass,
  // headlight flares and spray. The solid queue sorts by renderOrder.
  mesh.renderOrder=1000;
  mesh.position.set(left,0,top);
  mesh.receiveShadow=true;
  meshes.set(pool,mesh);
  return mesh;
}

const order=[];
for(let j=-4;j<=4;j++) for(let i=-4;i<=4;i++) order.push({i,j,d:i*i+j*j});
order.sort((a,b)=>a.d-b.d);

export function collectRainPools(draws,device,cache,world,camera,climate) {
  if (!climate || !world?.terrain?.heightAt || !world.built) return;
  const loss=drawdown(climate);
  if (loss>=.30) return;
  const eye=camera.position;
  if (eye.y-world.terrain.heightAt(eye.x,eye.z)>90) return;
  const cx=Math.floor(eye.x/POOL_SIZE), cz=Math.floor(eye.z/POOL_SIZE);
  let budget=2;
  for (const o of order) {
    const i=cx+o.i, j=cz+o.j;
    let pool=rainPool(world,i,j,false);
    if (pool===undefined && budget) {
      pool=rainPool(world,i,j);
      budget--;
    }
    if (!pool || pool.peak<=loss+.004) continue;
    const mesh=poolMesh(pool);
    mesh.position.y=-loss;
    mesh.updateMatrixWorld();
    if (draws.cameraView.intersectsObject(mesh))
      draws.collect(device,cache,mesh,mesh.geometry,mesh.material,null,camera,true,false);
  }
}
