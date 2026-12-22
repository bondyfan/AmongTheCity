import * as T from 'three';
import { CHUNK } from './config.js';
import { rnd } from './treeshapes.js';
import { inBand } from './levelsep.js';
import { climate } from './climate.js';
import { brushMaterial, brushModel, eachBrush } from './forest-brush.js';
import { WoodlandMap } from './forest-litter.js';
import { forestSites, woodMask } from './forest-sites.js';
import { rockMaterial, rockModel, fernMaterial, fernModel, shadowMaterial } from './forest-models.js';

const REACH=158, STEP=6, SOLID=.35;
const grey=[0x868379,0x897d6d,0x737676,0x70695e,0x989087,0x818380];
const colour=new T.Color(), matrix=new T.Matrix4(), inverse=new T.Matrix4();
const ray=new T.Ray(), a=new T.Vector3(), b=new T.Vector3(), c=new T.Vector3(), at=new T.Vector3();

// Orient the long axis along bedding and shear the contact plane with the
// terrain. Scale along the vertical remains independent of the slope.
function matrixOf(m,o,s=1,y=o.y,h=o.h) {
  const co=Math.cos(o.yaw), si=Math.sin(o.yaw);
  const ax=o.r*s*co, az=-o.r*s*si, bx=o.depth*s*si, bz=o.depth*s*co;
  return m.set(ax,0,bx,o.x,
    ax*o.sx+az*o.sz,h,bx*o.sx+bz*o.sz,y,
    az,0,bz,o.z,
    0,0,0,1);
}

function batch(scene,geometry,material,name,shadow=false) {
  const mesh=new T.InstancedMesh(geometry,material,64);
  mesh.name='forest-'+name;
  mesh.castShadow=shadow;
  mesh.receiveShadow=true;
  mesh.count=0;
  mesh.visible=false;
  scene.add(mesh);
  return mesh;
}

function instance(mesh,m,tint) {
  const i=mesh.count;
  if (i===mesh.instanceMatrix.count) {
    // Replace GPU buffers only when the high-water mark grows. No hard
    // cap that could drop a boulder but keep its collider in a dense wood.
    mesh.dispose();
    const transform=new T.InstancedBufferAttribute(new Float32Array(i*32),16);
    transform.array.set(mesh.instanceMatrix.array);
    mesh.instanceMatrix=transform;
    if (mesh.instanceColor) {
      const col=new T.InstancedBufferAttribute(new Float32Array(i*6),3);
      col.array.set(mesh.instanceColor.array);
      mesh.instanceColor=col;
    }
  }
  mesh.setMatrixAt(i,m);
  if (tint) mesh.setColorAt(i,tint);
  mesh.count++;
}

function upload(mesh) {
  mesh.visible=mesh.count>0;
  if (!mesh.visible) return;
  for (const data of [mesh.instanceMatrix,mesh.instanceColor]) {
    if (!data) continue;
    data.clearUpdateRanges();
    data.addUpdateRange(0,mesh.count*data.itemSize);
    data.needsUpdate=true;
  }
  mesh.computeBoundingSphere();
}

// Read only loaded cells and use the same set of rocks for the scene,
// vehicles, walking, and fire. A new group replaces the previous plan
// whenever a streamed tile brings in more accurate heights or roads.
export class ForestFloor {
  constructor(scene,world) {
    this.scene=scene;
    this.world=world;
    this.cells=new Map();
    this.woodland=new WoodlandMap();
    this.rocks=[];
    this.batches=[];
    this.x=this.z=Infinity;
  }

  init() {
    const mat=rockMaterial();
    for (let k=0;k<4;k++) this.batches.push(batch(this.scene,rockModel(k),mat,'slab-'+k,k!==0));
    this.ferns=batch(this.scene,fernModel(),fernMaterial(),'ferns');
    this.shade=batch(this.scene,new T.CircleGeometry(1,12).rotateX(-Math.PI/2),shadowMaterial(),'shade');
    this.batches.push(this.ferns,this.shade);
  }

  update({x,z}) {
    const {built,city,terrain}=this.world;
    if (!Number.isFinite(x+z)) return;
    let changed=(this.x-x)**2+(this.z-z)**2>STEP**2 || this.bare!==climate.bare;
    this.bare=climate.bare;
    const ring=REACH+STEP;
    const x0=Math.floor((x-ring)/CHUNK), x1=Math.floor((x+ring)/CHUNK);
    const z0=Math.floor((z-ring)/CHUNK), z1=Math.floor((z+ring)/CHUNK);
    for (const [key,cell] of this.cells) {
      if (cell.cx<x0 || cell.cz<z0 || cell.cx>x1 || cell.cz>z1 ||
          cell.group!==built.get(key) || cell.loaded!==city.chunkIndex.get(key)) {
        this.cells.delete(key);
        if (cell.sites.length||cell.wood) changed=true;
      }
    }
    // Nearest missing cell first, one woodland per step. No geometry,
    // texture or instance buffers needed while playing in the city.
    let next, distance=Infinity;
    for (let cx=x0; cx<=x1; cx++) for (let cz=z0; cz<=z1; cz++) {
      const key=cx+','+cz;
      if (this.cells.has(key)) continue;
      const loaded=city.chunkIndex.get(key), group=built.get(key);
      if (!group || !loaded?.green?.length) continue;
      const px=(cx+.5)*CHUNK, pz=(cz+.5)*CHUNK;
      const d=(px-x)**2+(pz-z)**2;
      if (d>=distance || !terrain.ready(px,pz)) continue;
      if (!loaded.green.some(g=>g.t==='forest'||g.t==='wood')) {
        this.cells.set(key,{cx,cz,group,loaded,sites:[]});
        continue;
      }
      distance=d;
      next={key,cx,cz,loaded,group};
    }
    if (next) {
      next.wood=woodMask(city,next.cx,next.cz);
      next.sites=forestSites(this.world,next.cx,next.cz);
      this.cells.set(next.key,next);
      if (next.sites.length||next.wood) changed=true;
    }
    this.woodland.update(this.cells,x,z);
    if (!changed) return;
    this.x=x; this.z=z;
    this.rocks.length=0;
    for (const batch of this.batches) batch.count=0;
    for (const {sites} of this.cells.values()) for (const site of sites) {
      const d=(x-site.x)**2+(z-site.z)**2;
      if (d>REACH**2) continue;
      if (!this.batches.length) this.init();
      for (const rock of site.rocks) {
        const {r,h,seed}=rock, large=h>=SOLID;
        if (!large && d>(r<.2 ? 31 : 64)**2) continue;
        const variant=large ? 1+seed%3 : 0;
        colour.setHex(grey[seed%grey.length]).multiplyScalar(.77+.47*rnd(seed,39));
        instance(this.batches[variant],matrixOf(matrix,rock),colour);
        if (d<90**2) instance(this.shade,matrixOf(matrix,rock,1.74,rock.y+.035,1));
        if (large) {
          rock.mesh=this.batches[variant];
          rock.radius=.85*r;
          this.rocks.push(rock);
        }
      }
      if (d<44**2) for (const f of site.ferns) {
        matrix.makeRotationY(f.yaw).scale(a.setScalar(f.scale)).setPosition(f.x,f.y,f.z);
        instance(this.ferns,matrix,colour.setScalar(f.shade));
        matrix.makeScale(.72*f.scale,1,.72*f.scale).setPosition(f.x,f.y+.023,f.z);
        instance(this.shade,matrix);
      }
    }
    for (const batch of this.batches) upload(batch);
    if(this.brush)this.brush.count=0;
    if(!this.bare) eachBrush(this.cells,terrain,x,z,(site,tint)=>{
      this.brush??=batch(this.scene,brushModel(),brushMaterial(),'brush');
      instance(this.brush,matrixOf(matrix,site),colour.setScalar(tint));
    });
    if(this.brush)upload(this.brush);
  }

  append(x,z,reach,y,out,n=0) {
    for (const rock of this.rocks) {
      if ((rock.x-x)**2+(rock.z-z)**2>(reach+rock.radius)**2) continue;
      if (!inBand(y,rock.y,rock.h+.36)) continue;
      out[n*3]=rock.x;
      out[n*3+1]=rock.z;
      out[n*3+2]=rock.radius;
      n++;
    }
    return n;
  }

  collide(pos,radius,y) {
    let pushed=false;
    for (const rock of this.rocks) {
      const x=pos.x-rock.x, z=pos.z-rock.z, reach=rock.radius+radius;
      if (x*x+z*z>=(reach-.0001)**2 || !inBand(y,rock.y,rock.h+.36)) continue;
      const d=Math.hypot(x,z);
      pos.x=rock.x+reach*(d ? x/d : 1);
      pos.z=rock.z+reach*(d ? z/d : 0);
      pushed=true;
    }
    return pushed;
  }

  solid(x,y,z,pad=0) {
    for (const rock of this.rocks) {
      if ((x-rock.x)**2+(z-rock.z)**2<(rock.radius+pad)**2 &&
          y>=rock.y-.22-pad && y<rock.y+rock.h+pad) return true;
    }
    return false;
  }

  // Test actual chipped triangles after a cheap sphere reject. A sloping
  // shoulder visible through a scope can be shot over at its real height.
  trace(origin,dir,limit) {
    let hit;
    for (const o of this.rocks) {
      const bound=1.6*(o.r+o.h);
      const x=o.x-origin.x, y=o.y-origin.y, z=o.z-origin.z;
      const t=Math.max(0,Math.min(limit,x*dir.x+y*dir.y+z*dir.z));
      if ((x-dir.x*t)**2+(y-dir.y*t)**2+(z-dir.z*t)**2>bound*bound) continue;
      matrixOf(matrix,o);
      inverse.copy(matrix).invert();
      ray.origin.copy(origin);
      ray.direction.copy(dir);
      ray.applyMatrix4(inverse);
      const g=o.mesh.geometry, p=g.attributes.position;
      if (!ray.intersectsSphere(g.boundingSphere)) continue;
      for (let i=0; i<p.count; i+=3) {
        a.fromBufferAttribute(p,i);
        b.fromBufferAttribute(p,i+1);
        c.fromBufferAttribute(p,i+2);
        if (!ray.intersectTriangle(a,b,c,false,at)) continue;
        const distance=at.applyMatrix4(matrix).distanceTo(origin);
        if (distance>limit) continue;
        hit={distance,object:o};
        limit=distance;
      }
    }
    return hit;
  }

  dispose() {
    const materials=new Set();
    if(this.brush) this.batches.push(this.brush);
    this.brush=null;
    for (const mesh of this.batches) {
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
      materials.add(mesh.material);
    }
    for (const material of materials) material.dispose();
    this.batches.length=this.rocks.length=0;
    this.cells.clear();
    this.woodland.dispose();
  }
}
