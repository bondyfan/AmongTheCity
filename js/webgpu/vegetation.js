export const vegetation = /* wgsl */ `
fn underTrees(p:vec3f) -> f32 {
  let map=frame.canopy;
  let reach=1.-smoothstep(.28,.42,length(p.xz)*map.z);
  if (reach<=0. || map.w<=0.) { return 1.; }
  let uv=(p.xz-map.xy)*map.z+.5;
  let tr=textureSampleLevel(canopyMaps,repeatSampler,uv,0,0.).rgb;
  if (tr.r>.999 && tr.g>.56 && tr.b>.999) { return 1.; }
  let heights=textureSampleLevel(canopyMaps,repeatSampler,uv,1,0.).rgb;
  if (heights.z<.0001) { return 1.; }
  let forest=smoothstep(.44,.94,1.-tr.g);
  let h=p.y-frame.season.x-heights.x/heights.z;
  let top=max(1.,heights.y/heights.z);
  let under=(1.-smoothstep(.10,.62,h/top))*smoothstep(-8.,-3.,h);
  let contact=mix(tr.b,1.,smoothstep(.3,1.8,h));
  return mix(1.,(1.-.89*forest)*(.66+.34*tr.r)*contact,reach*under*map.w);
}
// Approximate the path to the sun through a unit crown. The transfer is
// independent of camera distance and applies to both sprays and atlas leaves.
fn crownLight(p:vec3f) -> vec2f {
  let r2=dot(p,p);
  let side=dot(p,frame.sun.xyz);
  let depth=max(0.,sqrt(max(0.,1.-r2+side*side))-side);
  let open=smoothstep(-.85,.86,p.y+.4*(r2-.55));
  return vec2f(exp2(-2.85*depth)*(.42+.58*open),open);
}
fn grassTint() -> vec3f {
  let summer=vec3f(.86,1.04,.95);
  let green=mix(summer,vec3f(1.02,1.26,.95),frame.season.y);
  return mix(green,vec3f(1.72,.87,.52),frame.season.z)*(1.-.16*frame.weather.y);
}
`;
