import { WORLD_SAMPLES } from './world-samples.js';
import { Color, Sphere, MathUtils } from 'three';
import { cameraDepth } from './view-depth.js';
import { bakeClouds, volumeSize, compactSize } from './cloud-shader.js';

// Distance to the centre is independent of head rotation. Keep the same
// compositing order through a pan, including inside the lower deck.
const descending = (a,b) => b.distance-a.distance;
const bounds = new Sphere();
const wrap = (d,period) => d-period*Math.round(d/period);

export class CloudVolumes {
  pool = [];
  visible = [];
  lit = new Color();
  shade = new Color();

  collect(field,camera,frustum,storm) {
    const {position:eye}=camera;
    const far=Math.min(camera.far*.89,field.range);
    const list=this.visible;
    list.length=0;
    for (let i=0;i<field.clusters.length;i++) {
      const cl=field.clusters[i];
      const x=wrap(cl.x-eye.x,field.period), z=wrap(cl.z-eye.z,field.period);
      const upper=cl.y>2000;
      // Use the seeded rotation and distribution already chosen for this
      // cluster. No random calls per frame and no reset on a camera change.
      const [a,b,c]=cl.puffs;
      const scale=(.94+.28*b.cr+.13*c.sr)*(upper ? .93 : 1);
      const rx=(425+111*storm)*scale, rz=(351+97*storm)*scale;
      const ry=(upper ? 103 : 199)*(1+.41*c.cr+.16*b.sr)*(1+.29*storm);
      const y=cl.y-eye.y+.68*ry-68-114*storm;
      const d=Math.sqrt(x*x+y*y+z*z);
      // The centre always fades before the nearest tiled copy can change.
      if (d>=far) continue;
      bounds.center.set(eye.x+x,eye.y+y,eye.z+z);
      bounds.radius=Math.hypot(rx,ry,rz);
      if (!frustum.intersectsSphere(bounds)) continue;
      const v=this.pool[i] ??= {};
      v.x=x;v.y=y;v.z=z;v.distance=d;
      v.rx=rx;v.ry=ry;v.rz=rz;v.cos=a.cr;v.sin=a.sr;
      v.shape=i%8;
      v.fade=(1-MathUtils.smoothstep(d,.68*far,far))*(upper ? .6 : 1);
      list.push(v);
    }
    list.sort(descending);
    return list.length;
  }

  // flight-clouds.js packs the bank dimensions and opacity in the diagonal
  // of the instance matrix. Its positions move in the aircraft's yaw frame.
  collectFlight(mesh,camera,frustum) {
    const list=this.visible, m=mesh.instanceMatrix.array;
    list.length=0;
    this.lit.copy(mesh.material.uniforms.tint.value);
    this.shade.copy(this.lit).multiplyScalar(.43);
    for(let i=0,k=0;i<mesh.count;i++,k+=16) {
      if (m[k+10]<=0) continue;
      const centre=bounds.center.fromArray(m,k+12).applyMatrix4(mesh.matrixWorld);
      bounds.radius=m[k]*.77;
      if (!frustum.intersectsSphere(bounds)) continue;
      centre.sub(camera.position);
      const v=this.pool[i] ??= {};
      v.x=centre.x;v.y=centre.y;v.z=centre.z;v.distance=centre.length();
      v.rx=m[k]*.56;v.ry=m[k+5]*.52;v.rz=m[k]*.44;
      v.cos=Math.cos(i);v.sin=Math.sin(i);v.shape=i%8;
      v.fade=m[k+10];
      list.push(v);
    }
    list.sort(descending);
    return list.length;
  }

  // Pack a rotated box and the two ends of the current lighting ramp in
  // one ordinary instance. The shader handles rays starting inside the box.
  pack(data,offset,stride,field,eye,spill) {
    for (const v of this.visible) {
      const k=offset;
      data[k]=v.x;data[k+1]=v.y;data[k+2]=v.z;data[k+3]=v.fade;
      data[k+4]=v.rx;data[k+5]=v.ry;data[k+6]=v.rz;data[k+7]=v.distance;
      data[k+8]=v.cos;data[k+9]=v.sin;data[k+10]=v.shape;
      data[k+11]=spill ? spill(v.x+eye.x,v.y+eye.y,v.z+eye.z,v.rx*.6) : 0;
      field.lit.toArray(data,k+12);
      field.shade.toArray(data,k+16);
      offset+=stride;
    }
  }
}

function programs({device,module,dataLayout},format) {
  const compute={layout:'auto',
    compute:{module:device.createShaderModule({code:bakeClouds}),entryPoint:'bake'}};
  const visibility=GPUShaderStage.FRAGMENT;
  const layout=device.createBindGroupLayout({entries:[
    {binding:3,visibility,sampler:{}},{binding:23,visibility,texture:{viewDimension:'3d'}},
  ]});
  const render={
    label:'Cloud volumes',layout:device.createPipelineLayout({bindGroupLayouts:[dataLayout,layout]}),
    vertex:{module,entryPoint:'cloudVertex'},
    fragment:{module,entryPoint:'cloudFragment',targets:[{format,blend:{
      color:{srcFactor:'one',dstFactor:'one-minus-src-alpha'},
      alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'},
    }}]},
    primitive:{cullMode:'front'},multisample:{count:WORLD_SAMPLES},
    depthStencil:{format:cameraDepth,depthWriteEnabled:false,depthCompare:'greater-equal'},
  };
  return {layout,compute,render};
}

// The chase camera can bring the first cloud into view as the door closes.
// Prepare only its programs while boarding. A normal draw always wins a race
// with either promise, and the density texture stays lazy.
export function warmClouds(world,format) {
  const {device}=world;
  const p=world.cloudPrograms=programs(world,format);
  device.createComputePipelineAsync(p.compute).then(bake=>{ p.bake??=bake; },()=>{});
  device.createRenderPipelineAsync(p.render).then(pipeline=>{ p.pipeline??=pipeline; },()=>{});
}

// Both atlas sizes use the same programs and the same private layout.
function createVolumePass(world,format,compact) {
  const {device,textures}=world;
  const p=world.cloudPrograms??=programs(world,format);
  const {layout}=p;
  const bake=p.bake??=device.createComputePipeline(p.compute);
  const pipeline=p.pipeline??=device.createRenderPipeline(p.render);
  const size=compact ? compactSize : volumeSize;
  const volume=device.createTexture({
    label:'Cloud density',size,dimension:'3d',format:'rgba8unorm',
    usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING,
  });
  const view=volume.createView();
  const encoder=device.createCommandEncoder();
  const pass=encoder.beginComputePass();
  pass.setPipeline(bake);
  pass.setBindGroup(0,device.createBindGroup({layout:bake.getBindGroupLayout(0),entries:[{binding:0,resource:view}]}));
  pass.dispatchWorkgroups(...size.map(n=>n/4));
  pass.end();
  device.queue.submit([encoder.finish()]);
  const group=device.createBindGroup({layout,entries:[
    {binding:3,resource:textures.clamp},{binding:23,resource:view},
  ]});
  return {volume,pipeline,group,compact};
}

export function drawClouds(pass,world,draw,format) {
  if (!world.cloudPass || world.cloudPass.compact!==draw.compact) {
    world.cloudPass?.volume.destroy();
    world.cloudPass=createVolumePass(world,format,draw.compact);
  }
  const clouds=world.cloudPass;
  pass.setPipeline(clouds.pipeline);
  pass.setBindGroup(0,world.group);
  pass.setBindGroup(1,clouds.group);
  pass.draw(36,draw.count,0,draw.first);
  pass.setBindGroup(1,world.lights);
}
