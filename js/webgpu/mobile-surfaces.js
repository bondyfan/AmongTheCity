// A single-sample surface has the same fragment program for opaque,
// blended, cutout and tree draws. Keep depth, culling and hardware blending
// on the pipeline. Only the four shader switches travel as a uniform.
export class MobileSurfaces {
  groups = new Map();
  modes = new WeakMap();

  constructor(device, layouts) {
    this.device = device;
    this.flags = device.createBindGroupLayout({entries:[
      {binding:0, visibility:GPUShaderStage.FRAGMENT, buffer:{type:'uniform'}},
    ]});
    this.layout = device.createPipelineLayout({bindGroupLayouts:[...layouts, this.flags]});
  }

  register(pipeline, alphaTest, blendMode, coverage, tree) {
    const key = Number(alphaTest) | (blendMode ? 2 : 0) | (coverage && !tree ? 4 : 0) | (tree ? 8 : 0);
    if (!this.groups.has(key)) {
      const buffer = this.device.createBuffer({size:16, usage:GPUBufferUsage.UNIFORM, mappedAtCreation:true});
      new Uint32Array(buffer.getMappedRange()).set([key & 1, key & 2, key & 4, key & 8]);
      buffer.unmap();
      this.groups.set(key, this.device.createBindGroup({layout:this.flags, entries:[{binding:0, resource:{buffer}}]}));
    }
    this.modes.set(pipeline, this.groups.get(key));
  }

  // Use the renderer's bounded startup queue. The first turn out of the
  // station reveals both venue passes and front-culled translucent faces.
  prepare(world, jobs, garment, venue) {
    const warm = (cull, write, mode, cut=false, kind=-1, tree=false) => {
      jobs.push(() => world.pipeline(cull,write,true,mode,cut,false,kind,tree,true));
    };
    for (const cull of ['back','none']) {
      warm(cull,false,2);
      warm(cull,true,0,true,garment);
    }
    warm('back',true,0,true,-1,true);
    warm('back',true,0,true);
    warm('back',true,1); // First view inside the apartment.
    warm('back',true,0,false,venue);
    warm('none',true,0,false,venue);
    warm('none',false,1,false,venue);
    warm('front',false,1);
  }
}
