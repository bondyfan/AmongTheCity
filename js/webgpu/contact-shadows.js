// The two existing translucent batches carry all their contact data in
// the normal 40-float item. No depth write, texture upload or extra draw.
export function packSoles(out,k,rows,i,strength) {
  const t=i*20;
  out[k+24]=rows[t+7]*strength;
  out[k+25]=rows[t+3];
  out[k+26]=rows[t+6];
  out[k+27]=6;
  // Two heel-to-toe segments in ground XZ, plus the four support heights.
  for (let j=0;j<4;j++) {
    const p=t+8+j*3;
    out[k+16+j*2]=rows[p];
    out[k+17+j*2]=rows[p+1];
    out[k+28+j]=rows[p+2];
  }
}

function copy4(out,k,a,i) {
  out[k]=a.getX(i); out[k+1]=a.getY(i);
  out[k+2]=a.getZ(i); out[k+3]=a.getW(i);
}

export function packTyres(out,k,attributes,i,opacity) {
  const {front,rear,chassis,travel}=attributes;
  out[k+24]=opacity;
  out[k+27]=5;
  copy4(out,k+36,chassis,i);
  copy4(out,k+28,travel,i);
  if (out[k+39]>0) {
    copy4(out,k+16,front,i);
    copy4(out,k+20,rear,i);
  }
}

export const contactShadows = /* wgsl */ `
struct Contact {
  @builtin(position) clip:vec4f,
  @location(0) offset:vec2f,
  @location(1) @interpolate(flat) index:u32,
  @location(2) @interpolate(flat) strength:f32,
}
@vertex fn contactVertex(v:Vertex) -> Contact {
  let item=items[v.index];
  let world=item.model*vec4f(v.position.xyz,1.);
  var clip=project(frame.view*world);
  clip.z=surfaceDepth(clip,item.flags.z);
  let offset=select(v.position.xz*item.more.xy,world.xz-item.model[3].xz,item.surface.w==6.);
  let fade=1.-smoothstep(42.,62.,length(item.model[3].xyz));
  return Contact(clip,offset,v.index,item.surface.x*fade);
}

fn soleShadow(p:vec2f,ends:vec4f,heights:vec2f,scale:f32) -> f32 {
  let axis=ends.zw-ends.xy;
  let t=clamp(dot(p-ends.xy,axis)/max(.0001,dot(axis,axis)),0.,1.);
  let lift=smoothstep(.018,.14,mix(heights.x,heights.y,t));
  let q=(p-ends.xy-t*axis)/max(.01,scale);
  let r2=dot(q,q);
  return (1.-lift)*(.47*exp2(-r2/(.005+lift*.012))+.19*exp2(-r2/.025));
}
fn personShadow(item:Item,p:vec2f) -> f32 {
  let scale=item.surface.y;
  let detail=item.surface.z;
  let base=exp2(-dot(p,p)/max(.001,.066*scale*scale));
  if (detail<=0.) { return .25*base; }
  let left=soleShadow(p,item.color,item.uv.xy,scale);
  let right=soleShadow(p,item.glow,item.uv.zw,scale);
  let soft=mix(.25,.095,detail)*base;
  return soft+(1.-soft)*max(left,right)*detail;
}

fn tyreShadow(p:vec2f,axis:vec2f,radius:f32) -> f32 {
  let d=vec2f(dot(p,axis),dot(p,vec2f(-axis.y,axis.x)))/radius;
  let r=dot(d*d,vec2f(4.5,2.7));
  return .54*exp2(-r)+.24*exp2(-.33*r);
}
fn vehicleShadow(item:Item,p:vec2f) -> f32 {
  let chassis=item.more;
  let travel=item.uv;
  let q=abs(p)/max(vec2f(.001),chassis.xy);
  let r=length(max(q-vec2f(.13,.21),vec2f(0.))*vec2f(2.78,3.55));
  let compression=clamp(travel.z-travel.y*p.x+travel.x*p.y,-.11,.16);
  let body=(.43+.75*compression)*(1.-smoothstep(.24,1.,r));
  if (chassis.w<=0.) { return body; }
  let front=vec2f(cos(chassis.z),-sin(chassis.z));
  let rear=vec2f(1.,0.);
  let f=max(tyreShadow(p-item.color.xy,front,travel.w),tyreShadow(p-item.color.zw,front,travel.w));
  let b=max(tyreShadow(p-item.glow.xy,rear,travel.w),tyreShadow(p-item.glow.zw,rear,travel.w));
  return min(.82,body+(1.-body)*max(f,b)*chassis.w);
}
@fragment fn contactFragment(v:Contact) -> @location(0) vec4f {
  let item=items[v.index];
  var opacity=0.;
  if (item.surface.w==6.) { opacity=personShadow(item,v.offset); }
  else { opacity=vehicleShadow(item,v.offset); }
  return vec4f(0.,0.,0.,opacity*v.strength);
}
`;
