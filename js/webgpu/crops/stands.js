import { WORLD_SAMPLES } from '../world-samples.js';
import { Matrix4, Sphere, Vector3 } from 'three';
import { isGrain, isMaize, plantType, spacing } from './calendar.js';
import { model, tuft } from './plants.js';
import { nearSlot } from './survey.js';
import { cameraDepth } from '../view-depth.js';
export { plantType } from './calendar.js';

const STRIDE=8, CAP=18000, PATCH=5, GROUP=10;
const sphere=new Sphere(new Vector3());
const bounds=new Sphere();
// The low profile starts with the row mesh, without the individual kernels.
const presets={ultra:[6.5,26,138],high:[5,23,108],medium:[2.95,19,78],low:[0,12,52]};
const rates=[6,15,62]; // metres per second when Auto changes profile
const names=['wild','grain','barley','rape','maize','poppy','sun','beet','pulses','shoots'];
function neighbourhood(n){
  const order=[];
  for(let j=-n;j<=n;j++)for(let i=-n;i<=n;i++)order.push({i,j,d:i*i+j*j});
  return order.sort((a,b)=>a.d-b.d);
}
const nearby=neighbourhood(8),distant=neighbourhood(15);

const random=(i,j,s)=>{
  let v=Math.imul(i,374761393)^Math.imul(j,668265263)^s;
  v=Math.imul(v^(v>>>13),1274126177);
  return ((v^(v>>>16))>>>0)/4294967296;
};

export function roots(i,j,tier,atlas,terrain){
  const far=tier===2,size=far?GROUP:PATCH;
  const x0=i*size,z0=j*size;
  const tags=new Set(),out=new Map();
  for(let z=z0+.25;z<z0+size;z+=.5)for(let x=x0+.25;x<x0+size;x+=.5){
    const tag=atlas.read(x,z);
    if(tag)tags.add(tag);
  }
  for(const tag of tags){
    const id=tag&255,kind=id>>3,stubble=atlas.table[id*16+3]>0;
    if(!atlas.table[id*16] || (stubble&&tier!==1))continue;
    const type=plantType(kind);
    const crop=stubble?'straw':isGrain(kind) && atlas.table[id*16+7]<.65?'shoots':type;
    sow(tag,kind,spacing[type],crop);
    if(!stubble && isGrain(kind) && atlas.table[id*16+11]>.01)sow(tag,kind,spacing[type],'wild');
  }
  return [...out].map(([shape,data])=>[shape+tier,new Float32Array(data)]);

  // The sparse wildflowers use one fixed lattice at every distance, even
  // where the surrounding ears switch to denser rows or grouped tufts.
  function sow(tag,kind,profile,named){
    const wild=named==='wild',id=tag&255;
    const offset=tier||wild?2:0,row=profile[offset],gap=profile[offset+1];
    const left=Math.floor(x0/60)*60,top=Math.floor(z0/60)*60;
    const angle=((tag>>8)&255)*Math.PI/256,dx=Math.cos(angle),dz=Math.sin(angle);
    const cx=x0+size/2,cz=z0+size/2;
    const along=cx*dx+cz*dz,across=cz*dx-cx*dz;
    const dist=(Math.abs(dx)+Math.abs(dz))*size/2+.5;
    const rows=Math.floor((across+dist)/row),cols=Math.floor((along+dist)/gap);
    const sown=isMaize(kind)||kind===10||kind===11;
    const instances=out.get(named)??[];
    out.set(named,instances);
    const seed=tag>>>16,step=far&&!wild?(kind===10?2:3):1;
    const start=Math.floor((along-dist)/gap);
    for(let b=Math.floor((across-dist)/row);b<=rows;b++){
      const phase=step>1?Math.floor(random(b,seed,511)*step):0;
      const first=step>1?start+((phase-start)%step+step)%step:start;
      for(let a=first;a<=cols;a+=step){
        if(wild && random(a,b,seed+647)>=.26)continue;
        const u=(a+.72*random(a,b,seed))*gap;
        const v=(b+(sown?.13:.63)*(random(a,b,seed+972)-.5))*row;
        const x=u*dx-v*dz+(wild?.035:0),z=u*dz+v*dx;
        if(x<x0||z<z0||x>=x0+size||z>=z0+size||atlas.read(x,z)!==tag) continue;
        if(wild){
          const pocket=Math.sin(.57*x+.24*z)+Math.sin(.9*z-.27*x)>1.38;
          // A neighbouring mask may still be streaming. Only use edges
          // from this patch's own 60 m cell, whose version keys the cache.
          const edge=(x>=left+2 && atlas.read(x-2,z)!==tag) ||
            (x<left+58 && atlas.read(x+2,z)!==tag) ||
            (z>=top+2 && atlas.read(x,z-2)!==tag) ||
            (z<top+58 && atlas.read(x,z+2)!==tag);
          if(!pocket && !edge)continue;
        }
        let vigor=.97+.18*(random(a,b,seed+83)-.5)+.055*Math.sin(.93*x+z*.51);
        if(wild){
          // Match the shader's f32 flowering threshold before upload.
          vigor=Math.fround(1.18*vigor);
          if(Math.fround(vigor*43)%1>=atlas.table[id*16+11])continue;
        }
        const y=terrain.heightAt(x,z)-.023;
        const varied=random(a,b,seed+361)*2-1;
        const turn=kind===10?varied*.47:sown?angle+Math.PI*.5+varied*.49:varied*Math.PI;
        // Pack the tier in the integral part, its relative cutoff in the
        // fraction. Both the CPU and shader use the same cached float.
        // More tufts finish early than late, limiting work at long range.
        const r=random(a,b,seed+511);
        const reach=Math.min(.99999,far?.44+.56*r*r:tier?.68+.32*r:.84+.16*r);
        const lod=tier+reach;
        if(wild)instances.push(x,y,z,vigor,Math.sin(turn),Math.cos(turn),id,lod);
        else instances.push(x,y,z,vigor,Math.cos(turn),Math.sin(turn),id,lod);
      }
    }
  }
}

function meshBuffer(device,values,usage){
  // An odd number of uint16 indices needs one unused half-word.
  const b=device.createBuffer({size:(values.byteLength+3)&~3,usage,mappedAtCreation:true});
  new values.constructor(b.getMappedRange()).set(values);
  b.unmap();
  return b;
}

export class Stands {
  cache=new Map();
  batches=new Map();
  projection=new Matrix4();
  buffer=new Float32Array(CAP*STRIDE);
  bins=new Uint32Array(1024);
  total=0;
  count=0;
  init({device,module,dataLayout,lightLayout},format){
    const vertices=[],indices=[];
    for(let tier=0;tier<=2;tier++)for(const shape of [...names,'straw']){
      if(shape==='straw'&&tier!==1)continue;
      const mesh=tier===2?tuft(shape):model(shape,!tier),base=vertices.length/10;
      this.batches.set(shape+tier,{start:indices.length,n:mesh.triangles.length,parts:[],count:0,tier,shape});
      vertices.push(...mesh.vertices);
      for(const v of mesh.triangles)indices.push(base+v);
    }
    this.vert=meshBuffer(device,new Float32Array(vertices),GPUBufferUsage.VERTEX);
    this.index=meshBuffer(device,new Uint16Array(indices),GPUBufferUsage.INDEX);
    this.instances=device.createBuffer({size:this.buffer.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
    const attr=(shaderLocation,offset,format='float32x4')=>({shaderLocation,offset,format});
    this.pipeline=device.createRenderPipeline({
      label:'LPIS crops',layout:device.createPipelineLayout({bindGroupLayouts:[dataLayout,lightLayout]}),
      vertex:{module,entryPoint:'cropVertex',buffers:[
        {arrayStride:40,attributes:[attr(0,0),attr(1,16),attr(2,32,'float32x2')]},
        {arrayStride:32,stepMode:'instance',attributes:[attr(3,0),attr(4,16)]}
      ]},
      fragment:{module,entryPoint:'cropFragment',targets:[{format}]},
      multisample:{count:WORLD_SAMPLES},depthStencil:{format:cameraDepth,depthWriteEnabled:true,depthCompare:'greater-equal'},
    });
  }

  ranges(settings,now){
    const target=presets[settings.preset]??presets[settings.customBase]??presets.medium;
    const dt=Math.min(.06,(now-this.last)/1000);
    this.last=now;
    if(!this.count || this.distances===target)return target;
    const next=target.map((d,i)=>{
      const old=this.distances[i],step=rates[i]*dt;
      return Math.max(old-step,Math.min(old+step,d));
    });
    return next.every((d,i)=>d===target[i])?target:next;
  }

  update(renderer,frame,atlas,format){
    const {device,draws}=renderer,eye=frame.camera.position;
    const start=performance.now(),distances=this.ranges(frame.settings,start);
    if(!atlas.prepare(frame,distances)){
      this.count=0;this.total=0;this.version=-1;
      return;
    }
    // Wind and wheels live in the shader. An unchanged, fully loaded view
    // needs neither another visibility scan nor another instance upload.
    if(this.version===atlas.version && this.day===atlas.day &&
       this.distances===distances && this.projection.equals(draws.projection)){
      if(this.preloading)this.preload(renderer,frame,atlas,start);
      return;
    }
    this.total=0;this.count=0;
    this.version=atlas.version;
    this.distances=distances;
    this.projection.copy(draws.projection);
    if(this.day!==atlas.day){this.day=atlas.day;this.cache.clear();}
    if(this.cache.size>1060){
      for(const [key,b] of this.cache){
        const keep=b.far?165:40;
        if(Math.abs(b.x-eye.x)>keep || Math.abs(b.z-eye.z)>keep)this.cache.delete(key);
      }
    }
    this.collect(renderer,frame,atlas,format,false,start);
    this.collect(renderer,frame,atlas,format,true,start);
    if(this.version===atlas.version)this.preload(renderer,frame,atlas,start);
    if(!this.total)return;
    this.bins.fill(0);
    let at=this.pack(eye,draws.cameraView,atlas);
    if(at>this.buffer.length){
      // Avoid losing a whole species (or one side of a parcel) to batch
      // order. Keep the inner rows and the longest-lived distant tufts.
      // Only a saturated view needs a second pass over the far candidates.
      let first=0;
      for(const b of this.batches.values())if(b.tier<2)first+=b.count;
      let bin=0,left=CAP-first;
      while(bin<this.bins.length && left>=this.bins[bin])left-=this.bins[bin++];
      at=this.pack(eye,draws.cameraView,atlas,first*STRIDE,bin/this.bins.length);
    }
    for(const b of this.batches.values())b.parts.length=0;
    this.total=at;
    if(!at)return;
    this.count=at/STRIDE;
    device.queue.writeBuffer(this.instances,0,this.buffer,0,at);
  }

  pack(eye,view,atlas,at=0,budget=1){
    const distances=this.distances;
    const inner=distances[1]**2;
    for(const b of this.batches.values()){
      const far=b.tier===2;
      if(budget<1 && !far)continue;
      b.first=at/STRIDE;
      // Only upload roots that can contribute pixels. A single patch behind
      // the camera can otherwise dispatch hundreds of detailed ears of wheat.
      const max=distances[b.tier]**2;
      const min=far?(distances[1]*.48)**2:b.tier&&b.shape!=='straw'?(distances[0]*.55)**2:0;
      const margin=b.shape==='maize'?.81:b.shape==='straw'?.58:far?.49:.37;
      for(const p of b.parts)for(let k=0;k<p.length;k+=STRIDE){
        const x=p[k],y=p[k+1],z=p[k+2];
        const dist=(x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2;
        const cutoff=p[k+7]-b.tier,limit=max*cutoff*cutoff;
        if(dist>=limit || dist<min)continue;
        if(!far || p.edge){
          const half=atlas.table[p[k+6]*16]*p[k+3]*.54;
          bounds.center.set(x,y+half,z);
          bounds.radius=Math.sqrt(half*half+margin*margin)+.12;
          if(!view.intersectsSphere(bounds))continue;
        }
        let reduction=0;
        if(far){
          const weight=(1-cutoff)/.56;
          const score=Math.max(0,dist-inner)/(limit-inner)*weight;
          if(budget===1)this.bins[Math.floor(score*this.bins.length)]++;
          else {
            if(score>=budget)continue;
            // Fraction of the ID shortens the outer fade only. The original
            // cutoff still identifies the matching middle mesh in the shader.
            const end=inner+(limit-inner)*Math.min(1,budget/weight);
            reduction=1-Math.sqrt(end/limit);
          }
        }
        if(at>=this.buffer.length){at+=STRIDE;continue;}
        for(let q=0;q<STRIDE;q++)this.buffer[at++]=p[k+q];
        this.buffer[at-2]+=reduction;
      }
      b.count=at/STRIDE-b.first;
    }
    return at;
  }
  // Fill the rear and side patches with spare time only. On a quick turn
  // these roots are ready before the first frame in the new direction.
  preload(renderer,frame,atlas,start){
    const eye=frame.camera.position;
    if(this.warm && this.warm.version===atlas.version && this.warm.day===atlas.day &&
       this.warm.distances===this.distances && (this.warm.x-eye.x)**2+(this.warm.z-eye.z)**2<25)return;
    this.warm=null;
    this.preloading=true;
    if(performance.now()-start>1.3)return;
    if(this.collect(renderer,frame,atlas,null,false,start,true) &&
       this.collect(renderer,frame,atlas,null,true,start,true)){
      this.warm={x:eye.x,z:eye.z,day:atlas.day,version:atlas.version,distances:this.distances};
      this.preloading=false;
    }
  }

  collect(renderer,frame,atlas,format,far,start,preload=false){
    const {draws}=renderer,eye=frame.camera.position,terrain=frame.world.terrain;
    const distances=this.distances,size=far?GROUP:PATCH;
    const cx=Math.floor(eye.x/size),cz=Math.floor(eye.z/size);
    const reach=distances[far?2:1]+size*.71;
    const last=(reach/size+.71)**2;
    sphere.radius=size*.71+1.4;
    let budget=preload?4:far?10:14;
    for(const o of far?distant:nearby){
      if(o.d>last)break;
      const i=cx+o.i,j=cz+o.j;
      const x=(i+.5)*size,z=(j+.5)*size;
      const d=(x-eye.x)**2+(z-eye.z)**2;
      if(d>reach*reach)continue;
      const ix=Math.floor(x/60),iz=Math.floor(z/60),t=atlas.near[nearSlot(ix,iz)];
      if(!t?.live||t.i!==ix||t.j!==iz)continue;
      if(!terrain.ready(x,z)){if(!preload)this.version=-1;continue;}
      let edge=false;
      if(!preload){
        sphere.center.set(x,terrain.heightAt(x,z)+1,z);
        if(!draws.cameraView.intersectsSphere(sphere))continue;
        if(far)for(const plane of draws.cameraView.planes){
          if(plane.distanceToPoint(sphere.center)<sphere.radius){edge=true;break;}
        }
      }
      for(let tier=far?2:0;tier<=(far?2:1);tier++){
        if(tier===0 && (!distances[0] || d>(distances[0]+3.6)**2))continue;
        const key=(i+j*262144)*3+tier;
        let batch=this.cache.get(key);
        if(batch?.version!==t.version){
          if(preload && (!budget || performance.now()-start>1.6))return false;
          if(!budget || (budget<(far?10:12)&&performance.now()-start>1.8)){this.version=-1;continue;}
          batch={x,z,far,version:t.version,parts:roots(i,j,tier,atlas,terrain)};
          this.cache.set(key,batch);budget--;
        }
        if(preload)continue;
        for(const [name,part] of batch.parts){
          if(!part.length)continue;
          if(!this.pipeline)this.init(renderer,format);
          if(far)part.edge=edge;
          this.batches.get(name).parts.push(part);
          this.total+=part.length;
        }
      }
    }
    return true;
  }

  draw(pass,renderer){
    if(!this.total)return;
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0,renderer.group);
    pass.setBindGroup(1,renderer.lights);
    pass.setVertexBuffer(0,this.vert);
    pass.setVertexBuffer(1,this.instances);
    pass.setIndexBuffer(this.index,'uint16');
    for(const b of this.batches.values())if(b.count)pass.drawIndexed(b.n,b.count,b.start,0,b.first);
  }
}
