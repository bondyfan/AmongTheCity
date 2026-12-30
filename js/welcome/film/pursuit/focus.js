import { WORLD_SAMPLES } from '../../../webgpu/world-samples.js';

// A signed circle of confusion in HDR, before the ordinary city grade.
// The world stores reversed Z. Its reciprocal depth is affine in the raw
// value, so each gather tap needs only a multiply and add. Keep the centre
// material tag for the game's wet-road and car-paint reflection resolve.
const code = /* wgsl */ `
@group(0) @binding(0) var<uniform> lens:vec4f;
@group(0) @binding(1) var linearFilter:sampler;
@group(0) @binding(2) var scene:texture_2d<f32>;
@group(0) @binding(3) var depth:${WORLD_SAMPLES===1 ? 'texture_depth_2d' : 'texture_depth_multisampled_2d'};

@vertex fn vertex(@builtin(vertex_index) id:u32) -> @builtin(position) vec4f {
  let p=vec2f(f32((id<<1u)&2u),f32(id&2u));
  return vec4f(2.*p-1.,0.,1.);
}

fn circle(pixel:vec2f) -> f32 {
  let q=clamp(vec2i(pixel),vec2i(0),vec2i(textureDimensions(depth))-1);
  return textureLoad(depth,q,0)*lens.x+lens.y;
}

@fragment fn focus(@builtin(position) p:vec4f) -> @location(0) vec4f {
  let pixel=textureLoad(scene,vec2i(p.xy),0);
  let coc=circle(p.xy);
  let radius=min(abs(coc),lens.z);
  if (radius<.65) { return pixel; }
  let inv=1./vec2f(textureDimensions(scene));
  var dir=vec2f(1.,0.);
  var rgb=pixel.rgb;
  var weight=1.;
  // The lens disc may reach across a silhouette. Reject taps whose own
  // footprint cannot reach us, especially in-focus car paint against sky.
  for (var i=0.;i<lens.w;i+=1.) {
    let span=radius*sqrt((i+.5)/lens.w);
    let at=p.xy+span*dir;
    let other=circle(at);
    let k=smoothstep(span-.55,span+.45,abs(other))*
      (1.-smoothstep(.5,2.,abs(other-coc)-abs(coc)));
    rgb+=k*textureSampleLevel(scene,linearFilter,at*inv,0.).rgb;
    weight+=k;
    dir=mat2x2f(-.73737,.67549,-.67549,-.73737)*dir;
  }
  return vec4f(mix(pixel.rgb,rgb/weight,smoothstep(.65,1.45,radius)),pixel.a);
}
`;

// The actor owns the GPU allocation. Hide during another set's rehearsal,
// release on skip and recreate only the view-dependent bindings on resize.
export function pursuitFocus(camera, root, mobile) {
  const params = new Float32Array(4);
  const data = camera.userData;
  let device, pipeline, uniform, target, source, view, inputs, output;
  function releaseTarget() {
    target?.destroy();
    target = source = view = inputs = output = null;
  }
  function release() {
    releaseTarget();
    uniform?.destroy();
    device = pipeline = uniform = null;
  }
  function bind(post) {
    if (device !== post.device) {
      release();
      device = post.device;
      const module = device.createShaderModule({label:'Pursuit depth of field',code});
      pipeline = device.createRenderPipeline({
        layout:'auto',vertex:{module,entryPoint:'vertex'},
        fragment:{module,entryPoint:'focus',targets:[{format:post.scene.format}]},
      });
      uniform = device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    }
    if (source === post.sceneView) return;
    releaseTarget();
    const {width,height,format} = post.scene;
    target = device.createTexture({label:'Pursuit focus',size:[width,height],format,
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
    view = target.createView();
    const group = (pass,resources) => device.createBindGroup({layout:pass.getBindGroupLayout(0),
      entries:resources.map((resource,binding)=>({binding,resource}))});
    source = post.sceneView;
    inputs = group(pipeline,[{buffer:uniform},post.linear,source,post.inputs[3]]);
    output = group(post.compose,[post.inputs[0],post.linear,view,post.inputs[3],post.halfView]);
  }
  function resolve(post,encoder) {
    if (!root.visible) {
      // Rehearsal hides this set without disposing it. Keep the pipeline
      // warm but leave the full-size HDR allocation to the next live shot.
      set(null);
      releaseTarget();
      return;
    }
    bind(post);
    const {distance,mm,stop} = state;
    const focal = mm/1000;
    // Thin lens: pupil diameter f/N, image scale in pixels per metre.
    const scale = post.data[4]*focal/(2*stop*(distance-focal));
    params[0] = -scale*distance/post.data[2];
    params[1] = scale + params[0]*post.data[3];
    params[2] = Math.min(mobile ? 5 : 10,post.scene.height*.013);
    params[3] = mobile ? 10 : 20;
    device.queue.writeBuffer(uniform,0,params);
    post.draw(encoder,view,pipeline,inputs);
    return output;
  }
  const state = { resolve };
  function set(focus) {
    if (focus) data.pursuitFocus = Object.assign(state,focus);
    else if (data.pursuitFocus === state) delete data.pursuitFocus;
  }
  return { set, dispose() { set(null); release(); } };
}
