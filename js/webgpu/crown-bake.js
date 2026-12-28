import { SP, SPECIES } from '../treeshapes.js';
import { shrubModel } from '../treemodels.js';
import { impostorFrame } from '../treeimpostor.js';
import { TREE_U, IMP_COLS, IMP_ROWS, IMP_AO_MAX, IMP_LEAF0, IMP_WOOD1, leafNoise } from '../treeshader.js';
import { region } from '../regions.js';
import { geometryBuffers, vertexLayout } from './geometry.js';

// The far shader consumes premultiplied normal, canopy light and coverage.
// Render the actual near models side-on. The lower edge of the tree is row 0.
const shader = /* wgsl */ `
struct Cell { box:vec4f, flags:vec4f, edge:vec4f, scale:vec4f }
@group(0) @binding(0) var<storage,read> cells:array<Cell>;
@group(0) @binding(1) var leaves:texture_3d<f32>;
@group(0) @binding(2) var linear:sampler;
struct Point {
  @builtin(position) clip:vec4f,
  @location(0) p:vec3f,
  @location(1) normal:vec3f,
  @location(2) face:vec3f,
  @location(3) detail:vec2f,
  @location(4) @interpolate(flat) id:u32,
}
@vertex fn vertex(@location(0) p:vec4f,@location(1) n:vec4f,@location(2) c:vec4f,
                  @location(3) uv:vec2f,@location(5) face:vec4u,@builtin(instance_index) id:u32) -> Point {
  let box=cells[id].box;
  let xy=(p.xy-box.xy)*vec2f(1.,-1.)/box.z;
  return Point(vec4f(xy,.5-.05*p.z,1.),p.xyz,n.xyz,vec3f(face.xyz)/127.5-1.,vec2f(c.g,uv.y),id);
}
@fragment fn shade(v:Point) -> @location(0) vec4f {
  let cell=cells[v.id];
  let p=v.p*3.6+f32(v.id)*vec3f(3.1,1.7,2.3);
  let a=textureSampleLevel(leaves,linear,p*cell.scale.x,0.).rg;
  let leaf=textureSampleLevel(leaves,linear,p*cell.scale.y+.37,0.);
  let b=leaf.rg;
  let geo=normalize(v.face*vec3f(1.,cell.flags.x,1.));
  if(v.detail.y<.5) {
    if(v.p.y<cell.box.w) { discard; }
    let cracks=.48*(a.g-.5)+.36*(b.r-.4);
    let wood=smoothstep(.16,.37,geo.y)*smoothstep(.19,.51,geo.y+cracks);
    return vec4f(geo.xy*.5+.5,${IMP_WOOD1}*wood,1.);
  }
  var n=normalize(v.normal);
  let edge=abs(geo.z)-(cell.edge.z+cell.edge.w*(1.-b.r)*(.5+.5*a.g));
  if(cell.flags.w<.5 && edge<0.) { discard; }
  var ao=v.detail.x*1.15*(1.+cell.scale.z*(a.r-.42))*(1.+cell.scale.w*(b.r-.4));
  if(cell.flags.z>.5) {
    let grain=textureSampleLevel(leaves,linear,p*2.35,0.).rg;
    let cut=.87*grain.r+.27*grain.g+.42*b.g+.32*a.r+.26*(smoothstep(.2,.54,b.r)-.16);
    if(min(edge+.31*(cut-.94)-.13,cut-.64)<0.) { discard; }
    ao*=1.+clamp(1.7*(cut-.90),-.53,.70);
  }
  if(cell.flags.y>.5) { ao*=mix(.84,1.,saturate(abs(n.x)/.88)); }
  if(cell.flags.w<.5) {
    let up=select(geo.y,n.y,cell.flags.y>.5);
    let scatter=.66*(a.r-.4)+.32*(a.g-.5)+.42*(b.r-.4)+.19*(b.g-.5);
    n.y=clamp(up+scatter*smoothstep(-.16,.16,up),-1.,1.);
  }
  if(cell.flags.z>.5) { n=normalize(n+vec3f(.91*(leaf.ba-.5),0.)); }
  return vec4f(n.xy*.5+.5,mix(${IMP_LEAF0},1.,saturate(ao/${IMP_AO_MAX})),1.);
}`;

// Scratch colour and depth belong to one cell. Each resolve is already
// premultiplied by sample coverage and copied on the same GPU timeline.
export function bakeCrowns({cell,model},textures) {
  const {device}=textures, format='rgba8unorm';
  const module=device.createShaderModule({label:'Tree crowns',code:shader});
  const pipeline=device.createRenderPipeline({layout:'auto',
    vertex:{module,entryPoint:'vertex',buffers:[vertexLayout]},
    fragment:{module,entryPoint:'shade',targets:[{format}]},
    primitive:{frontFace:'cw',cullMode:'back'},
    multisample:{count:4},depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'},
  });
  const result=textures.create(IMP_COLS*cell,IMP_ROWS*cell);
  const temporary=[];
  const keep=obj=>{temporary.push(obj);return obj;};
  try {
    const msaa={size:[cell,cell],usage:GPUTextureUsage.RENDER_ATTACHMENT,sampleCount:4};
    const view=keep(device.createTexture({...msaa,format})).createView();
    const depth=keep(device.createTexture({...msaa,format:'depth24plus'})).createView();
    const tile=keep(device.createTexture({size:[cell,cell],format,
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC}));
    const resolveTarget=tile.createView();
    const {width,height,depth:layers,data}=leafNoise().image;
    const size=[width,height,layers];
    const noise=keep(device.createTexture({format,size,dimension:'3d',
      usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING}));
    device.queue.writeTexture({texture:noise},data,{bytesPerRow:width*4,rowsPerImage:height},size);
    const sampler=device.createSampler({addressModeU:'repeat',addressModeV:'repeat',addressModeW:'repeat',
      minFilter:'linear',magFilter:'linear'});
    const values=new Float32Array(16*IMP_COLS*IMP_ROWS);
    const buffer=keep(device.createBuffer({size:values.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}));
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer}},{binding:1,resource:noise.createView()},{binding:2,resource:sampler},
    ]});
    const encoder=device.createCommandEncoder();
    for(let id=0;id<SPECIES.length*2;id++){
      const sp=id>>1, variant=id&1;
      const geo=sp===SP.SHRUB ? shrubModel(variant) : model(sp,variant);
      if(!geo)continue;
      const f=impostorFrame(geo);
      TREE_U.uTreeImpCell.value[id].set(f.half,f.yc,0,0);
      const [a,b]=SPECIES[sp].a;
      const broad=region().id==='cz' && ![SP.SPRUCE,SP.PINE,SP.PALM,SP.SHRUB].includes(sp);
      values.set([f.xc??0,f.yc,f.half,f.foot,(a+b)*.5,+(sp===SP.SPRUCE),+broad,+(region().id==='mahe' && sp===SP.PALM)],16*id);
      TREE_U.uTreeK.value.toArray(values,16*id+8);
      TREE_U.uTreeK2.value.toArray(values,16*id+12);
      const mesh=geometryBuffers(device,{},geo);
      keep(mesh.vertices);
      const pass=encoder.beginRenderPass({
        colorAttachments:[{view,resolveTarget,loadOp:'clear',storeOp:'discard',clearValue:[0,0,0,0]}],
        depthStencilAttachment:{view:depth,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'discard'},
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,group);
      pass.setVertexBuffer(0,mesh.vertices);
      if(mesh.indices){
        pass.setIndexBuffer(keep(mesh.indices),mesh.format);
        pass.drawIndexed(mesh.index.count,1,0,0,id);
      }else pass.draw(geo.attributes.position.count,1,0,id);
      pass.end();
      const origin=[id%IMP_COLS*cell,Math.floor(id/IMP_COLS)*cell];
      encoder.copyTextureToTexture({texture:tile},{texture:result,origin},[cell,cell]);
    }
    device.queue.writeBuffer(buffer,0,values);
    device.queue.submit([encoder.finish()]);
    textures.mips.generate(result);
    return result;
  }catch(error){
    result.destroy();
    throw error;
  }finally{
    for(const object of temporary)object.destroy();
  }
}
