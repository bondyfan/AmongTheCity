import { Frustum, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { searchlights } from '../police-searchlight.js';

// Two perspective projections share one scratch depth attachment. Keep the
// results on the GPU, alongside the 24 floats per projector. The surface
// pass already uses all 16 sampled textures on baseline devices.
const SIZE = 256, STRIDE = 24, COUNT = 2;
const target = new Vector3(), relative = new Matrix4();

export class AirShadows {
  views = Array.from({length: COUNT}, () => ({
    camera: new PerspectiveCamera(), frustum: new Frustum(), matrix: new Matrix4(), draws: [],
  }));
  params = new Float32Array(COUNT * STRIDE);
  count = 0;

  init(device, caster, prepare) {
    this.buffer = device.createBuffer({label:'Air searchlights',
      size:this.params.byteLength + COUNT * SIZE * SIZE * 4,
      usage:GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
    this.views.forEach((view, airSlot) => prepare(view, 'pipeline', {
      label:'Searchlight shadow ' + airSlot, layout:caster.layout,
      vertex:{...caster.vertex, entryPoint:'airCaster', constants:{airSlot}},
      depthStencil:{...caster.depthStencil, format:'depth32float'},
    }));
  }

  prepare(scene, eye, night) {
    if (this.count) {
      for (const view of this.views) view.draws.length = 0;
      this.count = 0;
      this.params.fill(0);
    }
    const active = searchlights.get(scene);
    if (!active || !(night > .33)) return;
    for (const light of active) {
      if (!light.lamp.parent.visible || light.position.distanceToSquared(eye) > 370 ** 2) continue;
      const {camera, frustum, matrix} = this.views[this.count];
      camera.position.copy(light.position);
      camera.up.set(0, 0, 1);
      camera.lookAt(target.copy(light.position).add(light.axis));
      camera.near = 1.25;
      camera.far = light.reach;
      camera.fov = Math.atan(light.scale.x / light.scale.y) * 360 / Math.PI;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(matrix);
      const k = this.count * STRIDE;
      relative.makeTranslation(eye.x, eye.y, eye.z).premultiply(matrix).toArray(this.params, k);
      target.subVectors(light.position, eye).toArray(this.params, k + 16);
      this.params[k+19] = light.power;
      this.params[k+20] = camera.far;
      if (++this.count === COUNT) break;
    }
  }

  intersects(o, sphere) {
    if (o.isSprite || o.userData.treePool || o.material.transparent || o.material.depthWrite === false ||
        o.material.isShaderMaterial || o.material.alphaTest > 0) return 0;
    let mask = 0;
    for (let i=0; i<this.count; i++) {
      if (!sphere || this.views[i].frustum.intersectsSphere(sphere)) mask |= 1 << i;
    }
    return mask;
  }

  collect(mask, draw) {
    for (let i=0; i<this.count; i++) if (mask & (1 << i)) this.views[i].draws.push(draw);
  }

  render(encoder, world) {
    const {device} = world;
    if (!this.count && !this.depth) return;
    device.queue.writeBuffer(this.buffer, 0, this.params);
    if (!this.count) {
      this.depth.destroy();
      this.depth = null;
      return;
    }
    this.depth ??= device.createTexture({label:'Air searchlight depth', size:[SIZE,SIZE],
      format:'depth32float', usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC});
    for (let i=0; i<this.count; i++) {
      const view = this.views[i];
      const pass = encoder.beginRenderPass({colorAttachments:[], depthStencilAttachment:{
        view:this.depth.createView(), depthClearValue:1, depthLoadOp:'clear', depthStoreOp:'store',
      }});
      world.batch(pass, view.draws, true, false, null, view);
      pass.end();
      encoder.copyTextureToBuffer({texture:this.depth, aspect:'depth-only'},
        {buffer:this.buffer, offset:this.params.byteLength + i*SIZE*SIZE*4, bytesPerRow:SIZE*4}, [SIZE,SIZE]);
    }
  }
}

export const airSearchlight = /* wgsl */ `
struct Projector {
  view:mat4x4f,
  source:vec4f,
  range:vec4f,
}
struct AirLamps {
  lamps:array<Projector,2>,
  depths:array<f32>,
}
@group(0) @binding(5) var<storage,read> patrol:AirLamps;
override airSlot:u32=0u;
const airSize = ${SIZE};
const airTint = vec3f(.81,.92,1.);

@vertex fn airCaster(v:Vertex) -> @builtin(position) vec4f {
  return sunProject(patrol.lamps[airSlot].view * plantPosition(v,pose(v)));
}

fn airDepth(id:i32, xy:vec2i) -> f32 {
  let pixel=clamp(xy,vec2i(0),vec2i(airSize-1));
  return patrol.depths[(id*airSize+pixel.y)*airSize+pixel.x];
}
fn airUV(q:vec4f) -> vec2f {
  return (q.xy/q.w*vec2f(.5,-.5)+.5)*f32(airSize);
}
fn airVisible(i:i32,q:vec4f) -> f32 {
  let uv=airUV(q)-.5;
  let xy=vec2i(floor(uv));
  let z=q.z/q.w*.5+.5;
  let taps=vec4f(airDepth(i,xy),airDepth(i,xy+vec2i(1,0)),
                 airDepth(i,xy+vec2i(0,1)),airDepth(i,xy+vec2i(1)));
  let lit=step(vec4f(z),taps);
  let f=fract(uv);
  return mix(mix(lit.x,lit.y,f.x),mix(lit.z,lit.w,f.x),f.y);
}
fn airProfile(q:vec4f,l:Projector) -> f32 {
  let r2=dot(q.xy,q.xy)/(q.w*q.w);
  return (1.-smoothstep(.06,1.,r2))*(1.-smoothstep(.84,1.,q.w/l.range.x));
}
fn patrolLight(p:vec3f,n:vec3f,ray:vec3f,rough:f32) -> Pool {
  var light=Pool(vec3f(0.),vec3f(0.));
  for (var i=0;i<2;i++) {
    let l=patrol.lamps[i];
    if (l.source.w<=0.) { break; }
    let q=l.view*vec4f(p,1.);
    if (q.w<1.3 || q.w>=l.range.x || dot(q.xy,q.xy)>=q.w*q.w) { continue; }
    let dir=normalize(l.source.xyz-p);
    let cosine=dot(dir,n);
    if (cosine<=0.) { continue; }
    let seen=airVisible(i,l.view*vec4f(p+n*.046,1.));
    let power=airTint*l.source.w*airProfile(q,l)*seen*(6.4/(1.+.000092*q.w*q.w));
    light.diffuse+=power*cosine;
    light.specular+=power*(.23-.2*rough)*pow(max(0.,dot(ray,dir)),mix(128.,12.,rough));
  }
  return light;
}

// Clip the eye ray to the four sides and both ends of the projector
// before integrating. The visible surface bounds the interval from the
// camera, while depth from the aircraft clips each sample from above.
fn airInterval(a:vec3f,b:vec3f) -> vec2f {
  let t=-a/select(b,vec3f(.000001),abs(b)<vec3f(.000001));
  let lo=select(vec3f(0.),t,b>=vec3f(0.));
  let hi=select(t,vec3f(640.),b>=vec3f(0.));
  return vec2f(max(lo.x,max(lo.y,lo.z)),min(hi.x,min(hi.y,hi.z)));
}
fn patrolMist(ray:vec3f,limit:f32) -> vec3f {
  var total=0.;
  for (var i=0;i<2;i++) {
    let l=patrol.lamps[i];
    if (l.source.w<=0.) { break; }
    let a=l.view[3];
    let d=l.view*vec4f(ray,0.);
    let x=airInterval(vec3f(a.w+a.x,a.w-a.x,a.w-1.3),vec3f(d.w+d.x,d.w-d.x,d.w));
    let y=airInterval(vec3f(a.w+a.y,a.w-a.y,l.range.x-a.w),vec3f(d.w+d.y,d.w-d.y,-d.w));
    let start=max(0.,max(x.x,y.x));
    let end=min(limit,min(x.y,y.y));
    if (start>=end) { continue; }
    var scatter=0.;
    for (var j=0;j<6;j++) {
      let q=a+d*mix(start,end,(f32(j)+.5)/6.);
      if (q.z/q.w*.5+.5<=airDepth(i,vec2i(airUV(q)))) {
        scatter+=airProfile(q,l)/(1.+.00025*q.w*q.w);
      }
    }
    total+=l.source.w*scatter*min(24.,end-start)*.0004;
  }
  return airTint*total;
}
`;
