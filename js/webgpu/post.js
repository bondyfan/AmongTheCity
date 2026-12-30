import { packDepth } from './view-depth.js';
import { MathUtils, Vector3 } from 'three';
import { postShader } from './post-shader.js';
import { contactSun } from '../day-contact.js';
import { clearDaylight } from './atmosphere.js';

export const HDR = 'rgba16float';
const clearValue = [0,0,0,1];
const point = new Vector3();

// Use the same warmth as the colour pass, including cloud and seasonal changes.
// The two ramps take Vibrant from daylight to 60% in early evening,
// 50% as the sun nears the rooftops and 40% through the afterglow.
function automaticGrade(sky,climate,outside,daylight,inVehicle) {
  const { smoothstep }=MathUtils;
  const evening=.4*smoothstep(sky.warm,.22,.76)+.2*smoothstep(sky.warm,.85,.92);
  const nightOrRain=Math.max(smoothstep(sky.nightK,.5,.96),climate.rain ?? 0);
  const reduction=evening+(.5-evening)*nightOrRain;
  const strength=1-reduction*smoothstep(outside,.55,1);
  // Keep the daylight ceiling through a drive into a garage. On foot the
  // daylight meter fades it out under trees and in rooms. Dusk stays intact.
  const ceiling=inVehicle ? .9 : 1-.1*smoothstep(daylight,.1,1);
  return Math.min(strength,ceiling);
}

export class Post {
  data = new Float32Array(80);

  constructor(device,format,prepare) {
    this.device = device;
    const module = device.createShaderModule({label:'City lighting composite',code:postShader});
    const pipeline = (entryPoint,target) => prepare(this,entryPoint,{
      layout:'auto', vertex:{module,entryPoint:'vertex'}, fragment:{module,entryPoint,targets:[{format:target}]},
    });
    pipeline('soften',HDR);
    pipeline('compose',format);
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

  render(encoder,target,{camera,sky,renderer,settings:s,grade,blur,vertical,flare,canopy,climate,player,opening},world) {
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
    // The station orbit hands this very camera back to the player. Keep
    // the same grade even on the first frame under the fading boot cover.
    const grading=s.colorGrading && (opening || (!document.body.classList.contains('story-cinema') &&
      !document.getElementById('enter-overlay')));
    u[74]=grading ? automaticGrade(sky,climate,outside,u[73],player?.inCar) : 0;
    // Follow the existing iris continuously, including on the way out of a garage.
    u[75]=outside*(1-sky.nightK)*(1-.55*forest.strength);
    // Warmth already accounts for cloud cover. Let it peak near sunset and
    // fade as the moon takes over, even on a clear night when warm stays high.
    u[76]=sky.warm*(1-sky.nightK**2)*outside;
    u[77]=sky.nightK*outside;
    u[78]=(climate.rain ?? 0)*outside;
    u[79]=outside;
    this.device.queue.writeBuffer(this.buffer,0,u);
    if (u[8]+u[9]+strength>0) this.draw(encoder,this.halfView,this.soften,this.halfGroup);
    const focus = opening && camera.userData.pursuitFocus;
    const group = focus?.resolve?.(this,encoder) ?? this.fullGroup;
    this.draw(encoder,target,this.compose,group);
  }

  draw(encoder,view,pipeline,group) {
    const pass=encoder.beginRenderPass({colorAttachments:[{view,clearValue,loadOp:'clear',storeOp:'store'}]});
    pass.setPipeline(pipeline);
    pass.setBindGroup(0,group);
    pass.draw(3);
    pass.end();
  }
}
