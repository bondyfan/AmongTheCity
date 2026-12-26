import { upload } from './geometry.js';

// The moving patch comes from Trees. Multiply sky transmission and accumulate
// weighted heights in one draw, only when Trees publishes new footprints.
const code = /* wgsl */ `
@group(0) @binding(0) var<uniform> region: vec4f;
struct Crown {
  @builtin(position) clip:vec4f,
  @location(0) centre:vec2f,
  @location(1) foot:vec2f,
  @location(2) height:vec4f,
}
@vertex fn vertex(@builtin(vertex_index) i:u32, @location(0) disc:vec4f, @location(1) shape:vec4f) -> Crown {
  let corner = vec2f(f32(i&1u),f32(i>>1u))*2.-1.;
  let reach = min(2.6+shape.z*.64+.95*disc.z,21.);
  let delta = corner*reach;
  let clip = ((disc.xy-region.xy)+delta)*region.z*vec2f(1.,-1.);
  let foot = (delta-shape.xy)/clamp(.72+.19*disc.z,.85,1.85);
  let weight = smoothstep(1.,10.,shape.z)*shape.w;
  return Crown(vec4f(clip,0.,1.),corner,foot,vec4f(disc.w,shape.z,weight,reach/max(.1,disc.z*1.2)));
}
struct Maps { @location(0) transmission:vec4f, @location(1) heights:vec4f }
@fragment fn fragment(c:Crown) -> Maps {
  let r = length(c.centre);
  if (r>=1.) { discard; }
  let k = 1.-smoothstep(0.,1.,r);
  let overhead = .55*(1.-smoothstep(.2,1.,r*c.height.w));
  let sky = .27*c.height.z*k;
  let contact = .48*smoothstep(1.,5.,c.height.y)*(1.-smoothstep(.08,1.,length(c.foot)));
  let weight = k*k*max(.08,c.height.z);
  return Maps(vec4f(1.-vec3f(overhead,sky,contact),1.),vec4f(c.height.xy,1.,0.)*weight);
}
`;

export class Canopy {
  constructor(device) {
    this.device = device;
    const module = device.createShaderModule({label:'Tree canopy',code});
    // Two independently blended layers, one sampled texture. This keeps
    // the world pass within WebGPU's base limit of 16 sampled textures.
    const layers=device.createTexture({size:[512,512,2],format:'rgba16float',
      usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING});
    this.maps=layers.createView();
    const layer=baseArrayLayer=>layers.createView({dimension:'2d',baseArrayLayer,arrayLayerCount:1});
    this.transmission=layer(0);
    this.heights=layer(1);
    this.pipeline=device.createRenderPipeline({
      layout:'auto',
      vertex:{module,entryPoint:'vertex',buffers:[0,1].map(shaderLocation=>({
        arrayStride:16,stepMode:'instance',attributes:[{shaderLocation,offset:0,format:'float32x4'}],
      }))},
      primitive:{topology:'triangle-strip'},
      fragment:{module,entryPoint:'fragment',targets:[
        {format:'rgba16float',blend:{color:{operation:'add',srcFactor:'dst',dstFactor:'zero'},alpha:{}}},
        {format:'rgba16float',blend:{color:{operation:'add',srcFactor:'one',dstFactor:'one'},alpha:{}}},
      ]},
    });
    this.params=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    this.group=device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),
      entries:[{binding:0,resource:{buffer:this.params}}]});
  }
  render(encoder,patch) {
    if (!patch?.count) return;
    const {disc,shape,count,cx,cz,size}=patch;
    if (disc===this.source && this.version===disc.version && this.shapeVersion===shape.version) return;
    this.source=disc;
    this.version=disc.version;
    this.shapeVersion=shape.version;
    this.device.queue.writeBuffer(this.params,0,new Float32Array([cx,cz,2/size,0]));
    this.discs=upload(this.device,this.discs,disc.array.subarray(0,count*4),GPUBufferUsage.VERTEX);
    this.shapes=upload(this.device,this.shapes,shape.array.subarray(0,count*4),GPUBufferUsage.VERTEX);
    const pass=encoder.beginRenderPass({colorAttachments:[
      {view:this.transmission,loadOp:'clear',clearValue:[1,1,1,1],storeOp:'store'},
      {view:this.heights,loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'},
    ]});
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0,this.group);
    pass.setVertexBuffer(0,this.discs);
    pass.setVertexBuffer(1,this.shapes);
    pass.draw(4,count);
    pass.end();
  }
}
