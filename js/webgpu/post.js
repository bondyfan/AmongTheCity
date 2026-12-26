import { packDepth } from './view-depth.js';
import { Vector3 } from 'three';
import { postShader } from './post-shader.js';
import { contactSun } from '../day-contact.js';
import { clearDaylight } from './atmosphere.js';

export const HDR = 'rgba16float';
const clearValue = [0,0,0,1];
const point = new Vector3();

export class Post {
  data = new Float32Array(76);

  constructor(device,format) {
    this.device = device;
    const module = device.createShaderModule({label:'City lighting composite',code:postShader});
    const pipeline = (entryPoint,target) => device.createRenderPipeline({
      layout:'auto', vertex:{module,entryPoint:'vertex'}, fragment:{module,entryPoint,targets:[{format:target}]},
    });
    this.soften = pipeline('soften',HDR);
    this.compose = pipeline('compose',format);
    this.buffer = device.createBuffer({size:this.data.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    this.linear = device.createSampler({minFilter:'linear',magFilter:'linear'});
  }

  resize(width,height,depth) {
    const make = (w,h) => this.device.createTexture({size:[w,h],format:HDR,
      usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING});
    this.scene?.destroy();
    this.filtered?.destroy();
    this.scene = make(width,height);
    this.filtered = make(Math.ceil(width/2),Math.ceil(height/2));
    this.sceneView = this.scene.createView();
    this.halfView = this.filtered.createView();
    const resources = [{buffer:this.buffer},this.linear,this.sceneView,depth.createView(),this.halfView];
    const group = (pipeline,n) => this.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:resources.slice(0,n).map((resource,binding)=>({binding,resource}))});
    this.inputs=resources.slice(0,4);
    this.shadow=null;
    this.fullGroup = group(this.compose,5);
  }

  render(encoder,target,{camera,sky,renderer,settings:s,grade,blur,vertical,flare,canopy,climate},world) {
    if (this.shadow!==world.shadow) {
      this.shadow=world.shadow;
      const resources=[...this.inputs,this.shadow.createView(),world.canopy.transmission,world.textures.pcf];
      this.halfGroup=this.device.createBindGroup({layout:this.soften.getBindGroupLayout(0),
        entries:resources.map((resource,i)=>({binding:i<4?i:i+1,resource}))});
    }
    const {width:w,height:h} = this.scene;
    const u=this.data;
    const sun=sky.sunDir;
    point.copy(camera.position).addScaledVector(sun,100).project(camera);
    const day=Math.min(1,Math.max(0,sky.sunI/1.4));
    const visible=point.z<1 && point.z>0 && Math.max(Math.abs(point.x),Math.abs(point.y))<1 && day>.02;
    u.set([1/w,1/h,0,0,
      camera.projectionMatrix.elements[5]*h*.5,renderer.toneMappingExposure,blur,vertical,
      s.ao!==false?1:0,s.bloom!==false?grade.bloom:0,s.rays!==false?day*(.32+.68*sky.warm):0,flare*day,
      point.x*.5+.5,.5-point.y*.5,+visible,day*(1.-climate.wet)]);
    packDepth(u,2,camera);
    sky.sunColor.toArray(u,16);
    const forest=world.draws.forestLight;
    u[19]=forest.strength;
    if (forest.stops>0) u[5]*=2**forest.stops;
    if (visible && forest.strength>0) {
      // The disc enters the frame gradually, even while panning through twigs.
      const border=1-Math.max(Math.abs(point.x),Math.abs(point.y));
      const t=Math.min(1,border/.13);
      const fade=1-forest.strength*(1-t*t*(3-2*t));
      u[10]*=fade;
      u[11]*=fade;
    }
    grade.lift.toArray(u,20);
    u[23]=grade.vignette;
    grade.gain.toArray(u,24);
    u[27]=grade.sat-.125*forest.strength;
    const m=camera.matrixWorld.elements;
    u.set([m[1],m[5],-m[9],0],28);
    const strength=canopy?.count && s.rays!==false && world.draws.shadows
      ? forest.air*day*(1-.64*climate.rain) : 0;
    u[31]=strength;
    if (strength>0) {
      u.set(world.frame.subarray(16,32),32);
      u.set([m[0],m[1],m[2],0,m[4],m[5],m[6],0,-m[8],-m[9],-m[10],0],48);
      u.set([canopy.cx-camera.position.x,canopy.cz-camera.position.z,1/canopy.size,climate.rain],60);
      sun.toArray(u,64);
      u[67]=clearDaylight(sky,climate);
    }
    contactSun(u,68,camera,sky,world.draws.shadows && s.ao!==false,climate);
    // Let indoor adaptation take over without a second exposure correction.
    const outside=Math.min(1,(sky.exposure ?? 1)/Math.max(.01,renderer.toneMappingExposure));
    u[72]=sky.nightK*sky.nightK*outside;
    u[73]=world.draws.outdoorDaylight;
    this.device.queue.writeBuffer(this.buffer,0,u);
    if (u[8]+u[9]+strength>0) this.draw(encoder,this.halfView,this.soften,this.halfGroup);
    this.draw(encoder,target,this.compose,this.fullGroup);
  }

  draw(encoder,view,pipeline,group) {
    const pass=encoder.beginRenderPass({colorAttachments:[{view,clearValue,loadOp:'clear',storeOp:'store'}]});
    pass.setPipeline(pipeline);
    pass.setBindGroup(0,group);
    pass.draw(3);
    pass.end();
  }
}
