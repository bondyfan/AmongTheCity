// The same travelling grid, two-channel survey and water clock as mahe/sea.
// Neither the sea nor the runway needs a branch in the common pixel shader.
export function packOcean(out,k,m,eye) {
  const u=m.uniforms, box=u.uBox.value;
  const chart=u.uHas.value && u.uMap.value;
  out[k+16]=box.x-eye.x;
  out[k+17]=box.y-eye.z;
  out[k+18]=chart ? 1/box.z : 0;
  out[k+19]=chart ? 1/box.w : 0;
  out[k+24]=u.uWind.value;
  out[k+25]=u.uTime.value;
  out[k+26]=u.uQuality.value;
  out[k+27]=81;
  for (const [j,key] of [[20,'uContact'],[28,'uPassing'],[36,'uImpact']]) {
    const v=u[key].value;
    out[k+j]=v.x-eye.x;
    out[k+j+1]=v.y-eye.z;
    out[k+j+2]=v.z;
    out[k+j+3]=v.w;
  }
  out[k+32]=u.uCloud.value;
  // Only wave phases use these coordinates. Keep the 96 km region offset
  // out of float32 interpolation and keep them stable across grid snaps.
  out[k+33]=eye.x;
  out[k+34]=eye.z+(m.defines.ATLANTIC ? 192000 : 96000);
  return m.defines.ATLANTIC ? 2 : 1;
}

export const oceanShader = /* wgsl */ `
struct SeaPoint {
  @builtin(position) clip:vec4f,
  @location(0) relative:vec3f,
  @location(1) @interpolate(flat) index:u32,
}
fn lagoon(p:vec2f,box:vec4f) -> vec2f {
  let st=(p-box.xy)*box.zw;
  if (box.z<=0. || any(abs(st-.5)>vec2f(.5)) || textureDimensions(emission).x==1u) {
    return vec2f(36.,0.);
  }
  // The wave sampler repeats. Stop the survey at the outer texel centres.
  let halfCell=.5/vec2f(textureDimensions(emission));
  return textureSampleLevel(emission,texSampler,clamp(st,halfCell,1.-halfCell),0.).rg*vec2f(25.5,1.);
}
fn oceanPhase(q:vec2f,t:f32) -> vec2f {
  return vec2f(dot(q,vec2f(-.121,-.078)),dot(q,vec2f(-.084,-.217)))-t*vec2f(1.19,1.51);
}
fn swell(water:f32,wind:f32) -> f32 {
  return (.16*smoothstep(.2,2.,water)+.84*smoothstep(2.,11.,water))*wind;
}
@vertex fn oceanVertex(v:Vertex) -> SeaPoint {
  let item=items[v.index];
  var p=item.model*vec4f(v.position.xyz,1.);
  let amount=1.-smoothstep(87.,150.,length(p.xyz));
  if (amount>0. && item.surface.z>.5) {
    let water=lagoon(p.xz,item.color).x;
    let phase=oceanPhase(p.xz+item.flags.yz,item.surface.y);
    p.y+=dot(sin(phase),vec2f(.215,.096))*amount*swell(water,item.surface.x);
  }
  return SeaPoint(project(frame.view*p),p.xyz,v.index);
}
@fragment fn oceanFragment(v:SeaPoint) -> @location(0) vec4f {
  let item=items[v.index];
  let p=v.relative.xz;
  let q=p+item.flags.yz;
  let t=item.surface.y;
  let dist=length(v.relative);
  let pixel=max(length(dpdx(p)),length(dpdy(p)));
  let wind=item.surface.x;
  let chart=lagoon(p,item.color);
  let water=chart.x;
  let reef=chart.y;
  let atlantic=frame.aerial.w>1.5;
  let turn=mat2x2f(.69,-.724,.724,.69);
  let broad=textureSample(albedo,texSampler,q*.00118+vec2f(.004,.002)*t);
  let warp=textureSample(albedo,texSampler,q*.0041).ba-.5;
  let chop=textureSample(albedo,texSampler,turn*q*.023+vec2f(.044,.018)*t+warp*.032);
  let fine=textureSample(albedo,texSampler,q*.137+vec2f(.082,.043)*t);
  let far=smoothstep(105.,365.,dist);
  let wave=oceanPhase(q,t)+far*4.5*(broad.ba-.5);
  let shoal=1.-smoothstep(2.4,8.,water);
  var slope=(cos(wave.x)*vec2f(-.026,-.0168)+cos(wave.y)*vec2f(-.008,-.0208))
    *swell(water,wind)*(1.-.53*far)*(1.-smoothstep(2.,11.,pixel));
  slope+=((chop.rg-.5)*turn*.254+(fine.rg-.5)*.167)*wind*(1.-.41*shoal)*(1.+.47*warp.y);
  if (frame.ground.w>.0 && pixel<.043) { slope+=ring(q,t,pixel)*frame.ground.w; }
  var contact=wake(p,item.glow,t,fine.b)+wake(p,item.uv,t,fine.b);
  if (item.more.w>0.) {
    let delta=p-item.more.xy;
    let r=length(delta);
    let wavefront=r-(.4+2.7*item.more.z)*item.more.w;
    let amount=exp(-wavefront*wavefront*13.)*item.more.w;
    contact+=vec3f(delta/max(.01,r)*.31,1.)*amount;
  }
  let n=normalize(vec3f(contact.x-slope.x,1.,contact.y-slope.y));
  let eye=normalize(-v.relative);
  let under=refract(-eye,n,.7502);
  let path=water/max(.4,-under.y);
  let bed=q+under.xz*path+3.*warp;
  let patches=.69*textureSample(albedo,texSampler,bed*.0065).a+.31*textureSample(albedo,texSampler,turn*bed*.029).a;
  // The survey's zero contour is dry land. Close up the actual terrain
  // defines the wet line, including rocks, beaches and harbour walls.
  if (water<=.001 || (atlantic && water<smoothstep(180.,420.,dist)*(.18+.14*patches))) { discard; }
  let day=1.-frame.ambient.w;
  let coral=smoothstep(.47,.78,patches)*smoothstep(.5,1.3,water);
  let bottom=mix(vec3f(.55,.65,.489),vec3f(.039,.145,.093),max(coral,reef*.87));
  let volume=mix(vec3f(.002,.063,.197),vec3f(.003,.62,.62),exp(-vec3f(.32,.154,.095)*path));
  var col=mix(volume,bottom,exp(-vec3f(1.48,.46,.39)*path));
  if (atlantic) {
    let shelf=mix(vec3f(.045,.215,.228),vec3f(.008,.045,.099),smoothstep(.6,19.,path));
    col=mix(vec3f(.083,.138,.093),shelf,smoothstep(1.4,4.,water));
  }
  col*=(.73+.49*patches+.92*slope.y)*(.022+.978*day)*(1.-.55*item.flags.x);
  let fres=.022+.978*pow(1.-saturate(dot(eye,n)),5.);
  let ray=reflect(-eye,n);
  let sky=mix(frame.haze.rgb,frame.zenith.rgb,smoothstep(0.,.86,ray.y));
  let mirror=skyPhotograph(sky,ray,frame.daylight.w,2.);
  col=mix(col,mirror,select(min(.46,fres*.43+.015),min(.85,fres+.027),atlantic));
  let sharp=mix(1250.,145.,smoothstep(.018,.85,pixel))/max(1.,wind);
  col+=frame.sunlight.rgb*pow(saturate(dot(normalize(eye+frame.sun.xyz),n)),sharp)*(.22+.93*fres);
  let lace=.45*fine.b+.32*chop.a+.23*broad.a;
  let beach=(1.-smoothstep(.26,.94,water))*(1.-smoothstep(.03,.46,reef));
  let crest=mix(.5+.5*sin(wave.x+2.3*warp.y+chop.b),.5,smoothstep(3.,16.,pixel));
  let edge=1.-lagoon(p+vec2f(24.,18.),item.color).y;
  let surf=reef*(.08+.92*edge)*smoothstep(.23,.94,crest+.52*(lace-.4));
  let wash=beach*smoothstep(.50,1.03,sin(water*20.+2.23*t+1.65*warp.y+lace*.92)*.55+.53);
  var foam=smoothstep(.59,.91,lace*.81+wash*.59+surf*.77)*saturate(2.*(beach+reef));
  if (atlantic) { foam*=smoothstep(.01,.17,reef)*(1.-.73*far); }
  foam+=contact.z+smoothstep(.5,1.,chop.b)*smoothstep(1.04,1.7,wind)*(1.-shoal)*.48;
  col=mix(col,vec3f(.87,.94,.96)*(.027+.96*day)*(1.-.38*item.flags.x),min(.94,foam));
  if (!atlantic) {
    let rim=(1.-smoothstep(.15,.55,water))*smoothstep(80.,290.,dist);
    col=mix(col,vec3f(1.,.951,.793)*(.02+.98*day),rim*.89);
  }
  return vec4f(airPerspective(col,v.relative,dist,1.),select(1.,-1.-.75*fres,dist<350.));
}
`;
