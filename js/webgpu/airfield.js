import { WORLD_SAMPLES } from './world-samples.js';
import { TREE_U, IMP_COLS, IMP_ROWS, IMP_LEAF0, IMP_AO_MAX } from '../treeshader.js';
import { cameraDepth } from './view-depth.js';
import { upload } from './geometry.js';

// The airport survey uses THREE.InstancedBufferGeometry, not an
// InstancedMesh. Upload one compact record per stand, not four vertices.
export function drawAirfield(pass,world,format) {
  const {device,module,cache,layout,crowns}=world;
  const mesh=world.draws.airfield;
  if (!mesh || !crowns.group) return;
  const g=mesh.geometry, entry=cache.get(g);
  if (!entry.vertices) {
    const {aPlace:p,aShape:s,aTint:t}=g.attributes;
    const pos=mesh.matrixWorld.elements;
    const data=new Float32Array(g.instanceCount*10);
    for(let i=0,k=0;i<g.instanceCount;i++,k+=10) {
      data[k]=pos[12]+p.getX(i);
      data[k+1]=pos[13]+p.getY(i);
      data[k+2]=pos[14]+p.getZ(i);
      data[k+3]=p.getW(i);
      data[k+4]=s.getX(i)*TREE_U.uTreeImpCell.value[s.getY(i)].x;
      data[k+5]=s.getY(i);
      data[k+6]=s.getZ(i);
      data[k+7]=t.getX(i);
      data[k+8]=t.getY(i);
      data[k+9]=t.getZ(i);
    }
    entry.vertices=upload(device,null,data,GPUBufferUsage.VERTEX);
  }
  world.airfield ??= device.createRenderPipeline({
    label:'Airfield tree line',layout,
    vertex:{module,entryPoint:'standVertex',buffers:[{stepMode:'instance',arrayStride:40,attributes:[
      {shaderLocation:0,offset:0,format:'float32x4'},{shaderLocation:1,offset:16,format:'float32x3'},
      {shaderLocation:2,offset:28,format:'float32x3'},
    ]}]},
    fragment:{module,entryPoint:'standFragment',targets:[{format}]},
    multisample:{count:WORLD_SAMPLES,alphaToCoverageEnabled:WORLD_SAMPLES>1},
    depthStencil:{format:cameraDepth,depthWriteEnabled:true,depthCompare:'greater-equal'},
  });
  pass.setPipeline(world.airfield);
  pass.setBindGroup(0,world.group);
  pass.setBindGroup(2,crowns.group);
  pass.setVertexBuffer(0,entry.vertices);
  pass.draw(6,g.instanceCount);
}

export const standShader = /* wgsl */ `
struct Stand {
  @builtin(position) clip:vec4f,
  @location(0) st:vec4f,
  @location(1) tint:vec4f,
  @location(2) p:vec3f,
}
@vertex fn standVertex(@location(0) point:vec4f,@location(1) shape:vec3f,
    @location(2) tint:vec3f,@builtin(vertex_index) id:u32) -> Stand {
  let st=array<vec2f,6>(vec2f(0.,1.),vec2f(1.),vec2f(0.),vec2f(0.),vec2f(1.),vec2f(1.,0.))[id];
  let p=point.xyz-frame.eye.xyz;
  let d=length(p.xz);
  let edge=max(abs(p.x),abs(p.z));
  let band=frame.airfield;
  let share=smoothstep(band.x,band.y,edge)*(1.-smoothstep(.82*band.z,band.z,d));
  var clip=project(frame.view*vec4f(p,1.));
  let scale=sqrt(frame.eye.w)*vec2f(1.,frame.weather.z/frame.weather.w);
  let size=vec2f((st.x*2.-1.)*shape.x,(st.y*1.56-.39)*point.w);
  clip+=vec4f(size*scale,0.,0.);
  if (share<.001) { clip=vec4f(2.,2.,2.,1.); }
  let grid=vec2f(${IMP_COLS}.,${IMP_ROWS}.);
  let uv=(vec2f(shape.y%grid.x,floor(shape.y/grid.x))+st)/grid;
  let leaf=mix(tint,tint.g*vec3f(1.35,.76,.14),frame.season.z*shape.z);
  return Stand(clip,vec4f(uv,st),vec4f(leaf,share),p);
}
@fragment fn standFragment(v:Stand) -> @location(0) vec4f {
  let dims=vec2f(textureDimensions(albedo));
  let span=fwidth(v.st.xy)*dims;
  let lod=clamp(log2(max(.01,max(span.x,span.y)*.65)),0.,log2(dims.x/${IMP_COLS}.)-4.);
  let cell=textureSampleLevel(albedo,texSampler,v.st.xy,lod);
  let foot=(1.-smoothstep(.21,.49,v.st.w))*(1.-smoothstep(.18,.34,abs(v.st.z-.5)));
  let cover=saturate(max(cell.a*(1.+.18*lod),foot)*v.tint.w);
  if (cover<.1 || (worldSamples==1u && cover<=treeNoise(v.clip.xy))) { discard; }
  let data=cell.rgb/max(.004,cell.a);
  let normal=clamp(data.rg*2.-1.,vec2f(-1.),vec2f(1.));
  let density=max(0.,data.b-${IMP_LEAF0})*${IMP_AO_MAX/(1-IMP_LEAF0)};
  let light=mix(clamp(density,.48,1.3),.43,foot)*mix(.48,1.09,smoothstep(.12,.79,v.st.w));
  let n=normalize(-normalize(v.p)+vec3f(normal.x,.5+normal.y,0.));
  let sun=frame.sunlight.rgb*max(0.,dot(n,frame.sun.xyz));
  let rgb=v.tint.rgb*light*(frame.ambient.rgb+sun)*.31831;
  return vec4f(throughAir(rgb,length(v.p)*frame.airfield.w,1.),cover);
}
`;
