import * as T from 'three';
import { ground } from './flame-sites.js';

// One broad emitter per fire feeds the WebGPU local-light grid. Prefer
// the lower, central seats without projecting a roof fire onto the road.
export function fireSource({sites,face:f},hit) {
  let x=0, y=0, z=0, weight=0;
  for (const s of sites) {
    const d2=(s.x-hit.x)**2+(s.z-hit.z)**2+(s.y-hit.groundY)**2;
    const w=s.width/(1+.08*d2);
    x+=s.x*w;
    y+=(s.y+Math.min(1.25,(s.headroom ?? Infinity)*.55))*w;
    z+=s.z*w;
    weight+=w;
  }
  if (!weight) return null;
  const nx=f.free ? 0 : f.nx, nz=f.free ? 0 : f.nz;
  x=x/weight+.57*nx;
  z=z/weight+.57*nz;
  const offset=f.free ? 1 : (x-f.x)*nx+(z-f.z)*nz;
  const size=Math.min(1,.34+.06*hit.radius+.08*weight);
  return {x,y:y/weight,z,nx,nz,offset,range:10+12*size,strength:118*size,power:0,amber:0};
}

// Keep the contact glow at each individual vent and across distant debris.
// Bake falloff on the receiving surfaces only when they change.
function batch(name,origin) {
  const pos=[], colors=[], index=[];
  function vertex(x,y,z,gain,amber=1) {
    pos.push(x-origin.x,y-origin.y,z-origin.z);
    colors.push(1,amber,amber*amber,Math.min(1,gain));
    return pos.length/3-1;
  }
  function cell(i,width) {
    index.push(i-width-1,i-1,i,i-width-1,i,i-width);
  }
  function finish() {
    if (!index.length) return null;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,4));
    g.setIndex(index);
    const mesh=new T.Mesh(g,new T.MeshBasicMaterial({
      vertexColors:true,transparent:true,blending:T.AdditiveBlending,side:T.DoubleSide,
      depthWrite:false,polygonOffset:true,polygonOffsetUnits:-1,
    }));
    mesh.name=name;
    mesh.renderOrder=-2;
    return mesh;
  }
  return {vertex,cell,index,finish};
}

function lightAt(sites,x,y,z) {
  let sum=0;
  for (const s of sites) {
    const d2=(s.x-x)**2+(s.y+.91-y)**2+(s.z-z)**2;
    if (d2<81) sum+=(.45+.65*s.width)*(1-d2/81)**2/(1+.34*d2);
  }
  return 1-1/(1+sum);
}

// A fallen wall scatters a skirt of smaller shards outside the plate pile.
// Include just the exposed upper faces of nearby, settled fragments.
function lightShards(light,model,sites,f) {
  const chips=model?._wreck?.chips;
  if (!chips || model._wreck.moving.length) return;
  const {index,attributes:{position,normal}}=chips.geometry;
  const matrix=new T.Matrix4(), v=new T.Vector3(), a=chips.instanceMatrix.array;
  let left=320;
  for (let i=0;i<chips.count && left>0;i++) {
    const k=16*i, x=a[k+12], y=a[k+13], z=a[k+14];
    if (!f.free && (x-f.x)*f.nx+(z-f.z)*f.nz<-.15) continue;
    const gain=lightAt(sites,x,y,z);
    if (gain<.04) continue;
    left--;
    chips.getMatrixAt(i,matrix);
    for (let j=0;j<index.count;j+=3) {
      v.fromBufferAttribute(normal,index.getX(j)).transformDirection(matrix);
      if (v.y<-.12) continue;
      const falloff=(.19+.44*v.y)*gain;
      for (let c=0;c<3;c++) {
        v.fromBufferAttribute(position,index.getX(j+c)).applyMatrix4(matrix);
        light.index.push(light.vertex(v.x,v.y+.003,v.z,falloff,.71));
      }
    }
  }
}

export function reflectedLight(world,model,hit,origin,{sites,face:f,walls},heights) {
  const light=batch('Firelight on street and masonry',origin);
  for (const p of walls) {
    if (!lightAt(sites,p.x,p.y,p.z)) continue;
    const c=Math.cos(p.yaw), s=Math.sin(p.yaw);
    const depth=Math.sign(s*f.nx+c*f.nz)*(p.hz+.005);
    const cols=Math.min(6,Math.ceil(p.hx*2)), rows=Math.min(6,Math.ceil(p.hy*2));
    for (let j=0;j<=rows;j++) for (let i=0;i<=cols;i++) {
      const u=p.hx*(2*i/cols-1), y=p.y+p.hy*(2*j/rows-1);
      const x=p.x+c*u+s*depth, z=p.z-s*u+c*depth;
      const gain=lightAt(sites,x,y,z);
      const v=light.vertex(x,y,z,gain,.7+.3*gain);
      if (i && j) light.cell(v,cols+1);
    }
  }
  if (sites.some(s=>s.y-hit.groundY<5)) {
    // Clip to the street side. Reuse height samples through collapse waves,
    // and don't interpolate across a retaining wall or bridge edge.
    const cols=12, rows=8, span=Math.min(12,hit.radius+5);
    for (let j=0,k=0;j<=rows;j++) for (let i=0;i<=cols;i++,k++) {
      const u=span*(2*i/cols-1), n=f.free ? span*(2*j/rows-1) : j*1.25;
      const x=f.x+u*f.ux+n*f.nx, z=f.z+u*f.uz+n*f.nz;
      const y=heights[k] ??= ground(world,hit,x,z);
      const edge=!j && !f.free ? 1 : Math.min(1,j,rows-j);
      const gain=edge*Math.min(1,i,cols-i)*lightAt(sites,x,y,z)*.74;
      const v=light.vertex(x,y+.023,z,gain,.82);
      if (i && j && Math.abs(y-heights[k-1])<.46 && Math.abs(y-heights[k-cols-1])<.46
          && Math.abs(y-heights[k-cols-2])<.6) light.cell(v,cols+1);
    }
  }
  lightShards(light,model,sites,f);
  return light.finish();
}

export function glowingRubble(model,origin,{sites,rubble}) {
  if (!rubble.length) return null;
  const glow=batch('Hot rubble seams',origin);
  const mesh=model._rubble, a=mesh.geometry.attributes.position;
  const mat=new T.Matrix4(), p=new T.Vector3();
  // Follow the irregular triangle fan of the actual fractured plates, with
  // thin hotter edges on the exposed aggregate. Never tint shared debris.
  for (const slab of rubble.slice(0,80)) {
    const gain=lightAt(sites,slab.x,slab.y,slab.z);
    if (gain<.03) continue;
    mesh.getMatrixAt(slab.slot,mat);
    for (let j=0;j<a.count;j+=3) {
      const heat=.5+.5*Math.sin(j*23+slab.slot*47);
      for (let i=j;i<j+3;i++) {
        p.fromBufferAttribute(a,i);
        const rim=p.y>0 && Math.abs(p.x)+Math.abs(p.z)>.1;
        const k=rim ? .29+heat*.86 : .05;
        p.applyMatrix4(mat);
        glow.index.push(glow.vertex(p.x,p.y+.006,p.z,k*gain,.21+.79*k));
      }
    }
  }
  return glow.finish();
}
