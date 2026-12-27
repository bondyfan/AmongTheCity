// The same gust travels across both rings and the individual flowers.
// World-space wavelengths complete integer cycles in the 4800 m wrap.
// Rotate the displacement back into the tuft's axes before instancing.
export const meadowMotion = /* wgsl */ `
fn meadowPosition(v:Vertex,item:Item,root:vec2f,d:f32) -> vec3f {
  let phase=root*.00130899694;
  let time=frame.ground.z;
  let wind=sin(mat2x2f(152.,47.,89.,-132.)*phase-vec2f(1.43,.93)*time);
  let gust=.50+.5*wind.x;
  let h=item.model[1].y;
  let sway=(.046+.086*gust+.03*wind.y)*(1.+.45*frame.ground.w);
  let dir=normalize(item.model[0].xz);
  let force=vec2f(sway,.35*sway+.022*wind.y)*min(h,length(item.model[2].xz)*1.3);
  let drift=vec2f(dot(dir,force),dot(vec2f(-dir.y,dir.x),force))/
    max(vec2f(.05),vec2f(length(item.model[0].xz),length(item.model[2].xz)));
  let flex=v.position.w*v.position.w*frame.wind.y;
  var p=v.position.xyz+vec3f(drift.x,-.012*gust,drift.y)*flex;
  let coarse=step(50.,item.surface.y);
  let detail=coarse*smoothstep(10.,31.,d);
  let tall=smoothstep(.16,.33,h);
  let fade=1.-smoothstep(item.surface.x,item.surface.y,d);
  // The sparse ring fills gaps at eye level. Seen from above the same
  // spread exposes three intersecting strips, especially on thin verges.
  let eyeY=item.model[3].y-select(0.,frame.shift.y,item.flags.y<0.);
  let overhead=smoothstep(.12,.58,abs(eyeY)/max(1.,d));
  let spread=mix(.62+.37*detail,.84+.92*detail,tall);
  let fine=mix(1.,.38+.32*tall,overhead*smoothstep(2.,6.,abs(eyeY)));
  // At altitude a 15 cm lawn is represented by its continuous ground
  // material. Taper both dimensions of the sparse cards to avoid a grid
  // of crosses. Preserve the foreground and tall flowering meadows.
  let aerial=coarse*smoothstep(4.,12.,abs(eyeY))*(1.-smoothstep(.21,.35,h));
  let tuft=1.-aerial*smoothstep(.13,.5,abs(eyeY)/max(1.,d));
  let width=mix(fine,mix(spread,.19+.14*tall,overhead),coarse)*smoothstep(0.,.35,fade);
  let season=1.-.13*frame.season.y-.11*frame.season.z;
  let flower=select(1.,1.-smoothstep(.12,.62,frame.season.z),item.glow.w==3.);
  return p*vec3f(width,fade*season*(1.+.21*detail),width)*flower*tuft;
}
`;

export const meadowGL = /* glsl */ `
  vec3 wp=instanceMatrix[3].xyz;
  vec2 wind=sin(mat2(152.,47.,89.,-132.)*(wp.xz*.00130899694)-vec2(1.43,.93)*uTime);
  float gust=.50+.5*wind.x;
  float h=instanceMatrix[1].y;
  float sway=(.046+.086*gust+.03*wind.y)*(1.+.45*uWeather.y);
  vec2 dir=normalize(instanceMatrix[0].xz);
  vec2 dims=max(vec2(.05),vec2(length(instanceMatrix[0].xz),length(instanceMatrix[2].xz)));
  vec2 force=vec2(sway,.35*sway+.022*wind.y)*min(h,dims.y*1.3);
  vec2 drift=vec2(dot(dir,force),dot(vec2(-dir.y,dir.x),force))/dims;
  transformed+=vec3(drift.x,-.012*gust,drift.y)*up01*up01*uWindStrength;
  float d=distance(wp,cameraPosition);
  float coarse=step(50.,uFade.y);
  float detail=coarse*smoothstep(10.,31.,d);
  float tall=smoothstep(.16,.33,h);
  float fade=1.-smoothstep(uFade.x,uFade.y,d);
  float width=mix(1.,mix(.62+.37*detail,.84+.92*detail,tall),coarse)*smoothstep(0.,.35,fade);
  transformed*=vec3(width,fade*(1.-.13*uWeather.w-.11*uWeather.z)*(1.+.21*detail),width);
  vLeafTip=smoothstep(.09,1.,up01);
`;

export const meadowLightGL = /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
    float lightThrough=pow(max(0.,dot(-normalize(vViewPosition),directionalLights[0].direction)),4.);
    reflectedLight.directDiffuse*=1.+vLeafTip*lightThrough*vec3(.86,.64,.31);
  #endif
  reflectedLight.indirectDiffuse*=mix(.68,1.08,vLeafTip);
`;
