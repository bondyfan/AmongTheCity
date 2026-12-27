import { Matrix4, Sphere, Vector3 } from 'three';
import { isGrain, isRape, isMaize, isPoppy } from './calendar.js';
import { model } from './plants.js';
import { nearSlot } from './survey.js';
import { cameraDepth } from '../view-depth.js';

const STRIDE=8, CAP=18000, PATCH=5;
const sphere=new Sphere(new Vector3(),4.9);
const bounds=new Sphere();
const presets={ultra:[6.5,30],high:[5,23],medium:[2.95,12],low:[2.5,10]};
const names=['grain','barley','rape','maize','poppy','sun','beet','pulses','wild','shoots'];
const order=[];
for(let j=-8;j<=8;j++)for(let i=-8;i<=8;i++)order.push({i,j,d:i*i+j*j});
order.sort((a,b)=>a.d-b.d);

const random=(i,j,s)=>{
  let v=Math.imul(i,374761393)^Math.imul(j,668265263)^s;
  v=Math.imul(v^(v>>>13),1274126177);
  return ((v^(v>>>16))>>>0)/4294967296;
};

export function plantType(kind){
  return isGrain(kind)?kind===3?'barley':'grain':isMaize(kind)?'maize':
    isPoppy(kind)?'poppy':isRape(kind)?'rape':kind===10?'sun':kind===11?'beet':'pulses';
}

// Groups of tillers occupy one planting site. Wider rows survive into the
// middle distance. Both rings use the same origin and never follow the eye.
const spacing={
  grain:[.30,.26,.54,.46],barley:[.30,.26,.54,.46],rape:[.32,.29,.53,.46],
  maize:[.75,.205,.75,.35],sun:[.75,.26,.75,.44],poppy:[.31,.27,.48,.41],
  pulses:[.38,.33,.51,.46],beet:[.48,.29,.58,.44],
};

export function roots(i,j,tier,atlas,terrain){
  const x0=i*PATCH,z0=j*PATCH;
  const tags=new Set(),out=new Map();
  for(let z=z0+.25;z<z0+PATCH;z+=.5)for(let x=x0+.25;x<x0+PATCH;x+=.5){
    const tag=atlas.read(x,z);
    if(tag)tags.add(tag);
  }
  for(const tag of tags){
    const id=tag&255,kind=id>>3;
    const type=plantType(kind),profile=spacing[type];
    const stubble=atlas.table[id*16+3]>0;
    if(!atlas.table[id*16] || (stubble&&tier===0))continue;
    const row=profile[2*tier],gap=profile[2*tier+1];
    const angle=((tag>>8)&255)*Math.PI/256,dx=Math.cos(angle),dz=Math.sin(angle);
    const cx=x0+PATCH/2,cz=z0+PATCH/2;
    const along=cx*dx+cz*dz,across=cz*dx-cx*dz;
    const dist=(Math.abs(dx)+Math.abs(dz))*PATCH/2+.5;
    const rows=Math.floor((across+dist)/row),cols=Math.floor((along+dist)/gap);
    const fine=isGrain(kind),sown=isMaize(kind)||kind===10||kind===11;
    const wild=fine && atlas.table[id*16+11]>.01;
    const named=stubble?'straw':fine && atlas.table[id*16+7]<.65?'shoots':type;
    const instances=out.get(named)??[];
    out.set(named,instances);
    for(let b=Math.floor((across-dist)/row);b<=rows;b++){
      for(let a=Math.floor((along-dist)/gap);a<=cols;a++){
        const seed=tag>>>16;
        const u=(a+.72*random(a,b,seed))*gap;
        const v=(b+(sown?.13:.63)*(random(a,b,seed+972)-.5))*row;
        const x=u*dx-v*dz,z=u*dz+v*dx;
        if(x<x0||z<z0||x>=x0+PATCH||z>=z0+PATCH||atlas.read(x,z)!==tag) continue;
        const y=terrain.heightAt(x,z)-.023;
        const varied=random(a,b,seed+361)*2-1;
        const turn=kind===10?varied*.47:sown?angle+Math.PI*.5+varied*.49:varied*Math.PI;
        const vigor=.97+.18*(random(a,b,seed+83)-.5)+.055*Math.sin(.93*x+z*.51);
        instances.push(x,y,z,vigor,Math.cos(turn),Math.sin(turn),id,tier);
        if(wild && random(a,b,seed+647)<(tier?.26:.17)){
          const edge=atlas.read(x-2,z)!==tag||atlas.read(x+2,z)!==tag||
            atlas.read(x,z-2)!==tag||atlas.read(x,z+2)!==tag;
          const pocket=Math.sin(.57*x+.24*z)+Math.sin(.9*z-.27*x)>1.38;
          if(edge||pocket){
            const flowers=out.get('wild')??[];
            flowers.push(x+.035,y,z,1.14*vigor,Math.sin(turn),Math.cos(turn),id,tier);
            out.set('wild',flowers);
          }
        }
      }
    }
  }
  return [...out].map(([shape,data])=>[shape+tier,new Float32Array(data)]);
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
  total=0;
  count=0;
  init({device,module,dataLayout,lightLayout},format){
    const vertices=[],indices=[];
    for(const shape of [...names,'straw'])for(let tier=0;tier<2;tier++){
      if(shape==='straw'&&!tier)continue;
      const mesh=model(shape,!tier),base=vertices.length/10;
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
      multisample:{count:4},depthStencil:{format:cameraDepth,depthWriteEnabled:true,depthCompare:'greater-equal'},
    });
  }

  update(renderer,frame,atlas,format){
    const {device,draws}=renderer,eye=frame.camera.position,terrain=frame.world?.terrain;
    const distances=presets[frame.settings.preset]??presets[frame.settings.customBase]??presets.medium;
    if(!atlas.prepare(frame,distances)){
      this.count=0;this.total=0;
      return;
    }
    // Wind and wheels live in the shader. An unchanged, fully loaded view
    // needs neither another visibility scan nor another instance upload.
    if(this.count && this.version===atlas.version && this.day===atlas.day &&
       this.distances===distances && this.projection.equals(draws.projection))return;
    this.total=0;this.count=0;
    this.version=atlas.version;
    this.distances=distances;
    this.projection.copy(draws.projection);
    if(this.day!==atlas.day){this.day=atlas.day;this.cache.clear();}
    const cx=Math.floor(eye.x/PATCH),cz=Math.floor(eye.z/PATCH);
    // Keep nearby roots across a turn. Evict only patches left behind so a
    // long drive never empties the visible field in one frame.
    if(this.cache.size>380){
      for(const [key,b] of this.cache){
        if(Math.abs(b.i-cx)>8 || Math.abs(b.j-cz)>8)this.cache.delete(key);
      }
    }
    let budget=14;
    const t0=performance.now();
    for(const o of order){
      const i=cx+o.i,j=cz+o.j;
      const x=(i+.5)*PATCH,z=(j+.5)*PATCH;
      const d=Math.hypot(x-eye.x,z-eye.z);
      if(d>distances[1]+3.6)continue;
      const ix=Math.floor(x/60),iz=Math.floor(z/60),t=atlas.near[nearSlot(ix,iz)];
      if(!t?.live||t.i!==ix||t.j!==iz)continue;
      if(!terrain.ready(x,z)){this.version=-1;continue;}
      sphere.center.set(x,terrain.heightAt(x,z)+1,z);
      if(!draws.cameraView.intersectsSphere(sphere)) continue;
      for(let tier=0;tier<2;tier++){
        if(tier===0 && d>distances[0]+3.6)continue;
        const key=(i+j*131072)*2+tier;
        let batch=this.cache.get(key);
        if(batch?.version!==t.version){
          if(!budget || (budget<12&&performance.now()-t0>1.8)){this.version=-1;continue;}
          batch={i,j,version:t.version,parts:roots(i,j,tier,atlas,terrain)};
          this.cache.set(key,batch);budget--;
        }
        for(const [name,part] of batch.parts){
          if(!part.length)continue;
          if(!this.pipeline)this.init(renderer,format);
          this.batches.get(name).parts.push(part);
          this.total+=part.length;
        }
      }
    }
    if(!this.total)return;
    let at=0;
    for(const b of this.batches.values()){
      b.first=at/STRIDE;
      // Only upload roots that can contribute pixels. A single patch behind
      // the camera can otherwise dispatch hundreds of detailed ears of wheat.
      const max=distances[b.tier]**2,min=b.tier&&b.shape!=='straw'?(distances[0]*.67)**2:0;
      const margin=b.shape==='maize'?.81:b.shape==='straw'?.58:.37;
      for(const p of b.parts)for(let k=0;k<p.length&&at<this.buffer.length;k+=STRIDE){
        const x=p[k],y=p[k+1],z=p[k+2];
        const dist=(x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2;
        if(dist>max || dist<min)continue;
        const half=atlas.table[p[k+6]*16]*p[k+3]*.54;
        bounds.center.set(x,y+half,z);
        bounds.radius=Math.sqrt(half*half+margin*margin)+.09;
        if(!draws.cameraView.intersectsSphere(bounds))continue;
        for(let q=0;q<STRIDE;q++)this.buffer[at++]=p[k+q];
      }
      b.count=at/STRIDE-b.first;
      b.parts.length=0;
    }
    this.total=at;
    if(!at)return;
    this.count=at/STRIDE;
    device.queue.writeBuffer(this.instances,0,this.buffer,0,at);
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
