import { vertexLayout } from './geometry.js';
import { cells, probes } from './gi-grid.js';

// Equal solid angles. Advance by one voxel on the dominant axis at each
// step so a one-cell facade parallel to a grid plane cannot be skipped.
export function rayTable(count=48) {
  const values = new Float32Array(count*4);
  for (let i=0;i<count;i++) {
    const y=(i+.5)*2/count-1;
    const r=Math.sqrt(1-y*y), a=i*2.39996323;
    const x=r*Math.cos(a), z=r*Math.sin(a);
    values.set([x,y,z,1/Math.max(Math.abs(x),Math.abs(y),Math.abs(z))],i*4);
  }
  return values;
}

const entry=(binding,resource)=>({binding,resource});
const size=[probes[0],probes[1]*6,probes[2]];

export class IndirectLight {
  constructor(device,module,dataLayout,mapLayout) {
    this.device=device;
    const texture=usage=>device.createTexture({dimension:'3d',size,format:'rgba16float',usage});
    this.field=texture(GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST);
    this.view=this.field.createView();
    this.output=texture(GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.COPY_SRC);
    this.voxels=device.createBuffer({size:cells[0]*cells[1]*cells[2]*4,
      usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
    const rays=rayTable();
    this.rays=device.createBuffer({size:rays.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
    device.queue.writeBuffer(this.rays,0,rays);
    // Rasterisation only needs coverage. The atomic voxel buffer stores the
    // actual result, including triangles hidden behind the first surface.
    this.target=device.createTexture({size:[cells[0],cells[2]],format:'r8unorm',
      usage:GPUTextureUsage.RENDER_ATTACHMENT}).createView();
    const visibility=GPUShaderStage.FRAGMENT;
    this.layout=device.createBindGroupLayout({entries:[
      {binding:0,texture:{sampleType:'depth'},visibility},
      {binding:1,sampler:{type:'comparison'},visibility},
      {binding:17,buffer:{type:'storage'},visibility},
    ]});
    this.capture=device.createRenderPipeline({
      label:'Diffuse GI · surface capture',
      layout:device.createPipelineLayout({bindGroupLayouts:[dataLayout,this.layout,mapLayout]}),
      vertex:{module,entryPoint:'voxelVertex',buffers:[vertexLayout]},
      fragment:{module,entryPoint:'voxelFragment',targets:[{format:'r8unorm',writeMask:0}]},
    });
    this.solve=device.createComputePipeline({label:'Diffuse GI · propagation',
      layout:'auto',compute:{module,entryPoint:'propagate'}});
  }

  render(encoder,world) {
    const {draws,uniforms,shadow,textures}=world;
    if (!draws.grid.active) return;
    if (this.uniforms!==uniforms) {
      this.uniforms=uniforms;
      this.frame=this.device.createBindGroup({layout:this.solve.getBindGroupLayout(0),
        entries:[entry(0,{buffer:uniforms})]});
      this.resources=this.device.createBindGroup({layout:this.solve.getBindGroupLayout(1),entries:[
        entry(3,textures.wrap),entry(15,this.view),entry(18,{buffer:this.voxels}),
        entry(19,this.output.createView()),entry(20,{buffer:this.rays}),
      ]});
    }
    if (draws.grid.refresh) {
      if (this.shadow!==shadow) {
        this.shadow=shadow;
        this.surface=this.device.createBindGroup({layout:this.layout,entries:[
          entry(0,shadow.createView()),entry(1,textures.pcf),entry(17,{buffer:this.voxels}),
        ]});
      }
      encoder.clearBuffer(this.voxels);
      const pass=encoder.beginRenderPass({colorAttachments:[
        {view:this.target,loadOp:'clear',clearValue:[0,0,0,0],storeOp:'discard'},
      ]});
      pass.setPipeline(this.capture);
      pass.setBindGroup(1,this.surface);
      world.batch(pass,draws.reflectors,false,true);
      pass.end();
    }
    const compute=encoder.beginComputePass();
    compute.setPipeline(this.solve);
    compute.setBindGroup(0,this.frame);
    compute.setBindGroup(1,this.resources);
    compute.dispatchWorkgroups(probes[0]/4,probes[1]/4,probes[2]/4);
    compute.end();
    // Keep the sampled texture and the main bind group stable across frames.
    encoder.copyTextureToTexture({texture:this.output},{texture:this.field},size);
  }
}
