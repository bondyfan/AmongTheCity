import { upload } from './geometry.js';

// The lamp planner, streaming tiers and overview worker already populate
// these three sets. Upload positions once per revision, not per camera step.
export const pointLayout = {
  stepMode:'instance',arrayStride:28,attributes:[
    {shaderLocation:0,offset:0,format:'float32x4'},
    {shaderLocation:1,offset:16,format:'float32x3'},
  ],
};

export function cityPoints(cache,device,source,tier) {
  const overview=tier===2;
  const pos=overview ? source.geometry.attributes.position : source.instanceMatrix;
  const color=overview ? source.geometry.attributes.color : source.instanceColor;
  const count=overview ? source.geometry.drawRange.count : source.count;
  if (!pos || !color || !count) return;
  const entry=cache.get(source.geometry);
  if (entry.pos===pos && entry.pVersion===pos.version && entry.color===color &&
      entry.cVersion===color.version && entry.count===count) return entry;
  if (!(entry.data?.length>=count*7)) entry.data=new Float32Array(count*7);
  const a=entry.data;
  for (let i=0,k=0;i<count;i++,k+=7) {
    const j=overview ? i*3 : i*16+12;
    a[k]=pos.array[j]; a[k+1]=pos.array[j+1]; a[k+2]=pos.array[j+2];
    a[k+3]=tier;
    a[k+4]=color.getX(i); a[k+5]=color.getY(i); a[k+6]=color.getZ(i);
  }
  entry.vertices=upload(device,entry.vertices,a.subarray(0,count*7),GPUBufferUsage.VERTEX);
  Object.assign(entry,{pos,color,pVersion:pos.version,cVersion:color.version,count});
  return entry;
}

export function packCityLights(data,start,sources) {
  for (let tier=0;tier<3;tier++) {
    const u=sources[tier]?.material.uniforms;
    if (!u) continue;
    if (tier===2) {
      u.uEdge.value.toArray(data,start+8);
      data.set([u.uWall.value.x,u.uWall.value.y,u.uNight.value,0],start+12);
    } else {
      data.set([u.uNear.value,u.uRange.value,u.uSize.value,u.uOn.value*u.uLevel.value],start+tier*4);
    }
  }
}

export const distantLights = /* wgsl */ `
@vertex fn cityPoint(@location(0) point:vec4f,@location(1) tint:vec3f,@builtin(vertex_index) id:u32) -> Speck {
  let st=array<vec2f,6>(vec2f(-1.,1.),vec2f(1.,1.),vec2f(-1.,-1.),vec2f(-1.,-1.),vec2f(1.,1.),vec2f(1.,-1.))[id];
  let p=point.xyz-frame.eye.xyz;
  var clip=project(frame.view*vec4f(p,1.));
  let skip=Speck(vec4f(2.,2.,2.,1.),st,vec4f(0.));
  if (clip.w<=0. || any(abs(clip.xy)>vec2f(1.05*clip.w))) { return skip; }
  let d=length(p);
  var radius=1.5;
  var energy=0.;
  if (point.w==2.) {
    // Match farlightsland.js: the same open-view boundary and fog wall.
    let edge=frame.landEdge;
    let q=abs(point.xz-edge.xy);
    let fade=smoothstep(edge.z,edge.w,max(q.x,q.y))*(1.-smoothstep(frame.wall.x,frame.wall.y,d));
    energy=.8*frame.wall.z*fade/(1.+d*d*.00000032);
  } else {
    let source=select(frame.nearTown,frame.farTown,point.w>0.);
    let start=select(smoothstep(40.,95.,d),smoothstep(.8*source.x,max(.01,source.x),clip.w),point.w>0.);
    let fade=start*(1.-smoothstep(.8*source.y,source.y,clip.w));
    let px=source.z*sqrt(frame.eye.w)*frame.weather.z*.5/clip.w;
    radius=clamp(px,1.1,14.);
    energy=source.w*fade*min(1.,3.*px*px/(radius*radius))*(1.-smoothstep(frame.haze.w,frame.zenith.w,d));
  }
  if (energy<.0005) { return skip; }
  clip+=vec4f(st*(2.*radius*clip.w)/frame.weather.zw,0.,0.);
  return Speck(clip,st,vec4f(tint*energy,point.w));
}
@fragment fn cityGlow(v:Speck) -> @location(0) vec4f {
  let d=dot(v.st,v.st);
  let profile=select(exp(-5.5*d),1.,v.tint.w>1.);
  return vec4f(v.tint.rgb*profile*(1.-smoothstep(0.,1.,d)),1.);
}
`;
