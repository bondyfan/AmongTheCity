// The between-regions flight uses a miniature moving landscape below the
// aircraft. Copy its live track, sun and travel time from flight-cruise.js.
export function packCruise(out,k,m) {
  const u=m.uniforms;
  u.track.value.toArray(out,k+16);
  out[k+18]=u.time.value;
  out[k+19]=u.progress.value;
  u.lightCol.value.toArray(out,k+20);
  out[k+23]=u.night.value;
  u.horizon.value.toArray(out,k+24);
  u.sun.value.toArray(out,k+28);
}

export const cruiseCloudShader = /* wgsl */ `
struct CruisePoint {
  @builtin(position) clip:vec4f,
  @location(0) local:vec2f,
  @location(1) @interpolate(flat) index:u32,
}
@vertex fn cruiseCloudsVertex(v:Vertex) -> CruisePoint {
  let world=items[v.index].model*vec4f(v.position.xyz,1.);
  return CruisePoint(project(frame.view*world),v.position.xz,v.index);
}
fn cruiseNoise(st:vec2f) -> f32 {
  var p=st;
  var v=0.;
  var a=.51;
  for (var i=0;i<5;i++) {
    v+=noise(p)*a;
    p=mat2x2f(1.63,1.22,-1.22,1.63)*p+13.3;
    a*=.5;
  }
  return v;
}
@fragment fn cruiseCloudsFragment(v:CruisePoint) -> @location(0) vec4f {
  let item=items[v.index];
  let travel=item.color.xy*item.color.z;
  let progress=item.color.w;
  let light=item.glow.rgb;
  let night=item.glow.w;
  let sun=item.uv.xyz;
  let horizon=item.surface.xyz;
  let day=1.-night;
  let pos=v.local;
  let view=normalize(vec3f(pos.x,-222.,pos.y));
  let rim=smoothstep(.04,1.,length(pos)/4200.);
  let p=(pos+travel*17.)/210.;
  let gulf=smoothstep(.31,.53,progress);
  let arid=smoothstep(.19,.42,progress)*(1.-smoothstep(.59,.72,progress));
  let tropic=smoothstep(.72,.93,progress);
  let mount=cruiseNoise(p);
  let detail=cruiseNoise(p*4.6);
  let land=mount+.17*(detail-.5)-mix(.16,.71,gulf)+.143*tropic+.175*arid;
  let glimmer=pow(saturate(dot(reflect(view,vec3f(0,1,0)),sun)),55.);
  let reef=smoothstep(-.088,-.028,land)*(1.-smoothstep(-.026,-.008,land));
  var sea=mix(vec3f(.012,.065,.141),vec3f(.024,.225,.36),detail);
  sea=mix(sea,vec3f(.025,.629,.65),smoothstep(-.137,.006,land)*(.34+.6*tropic));
  sea+=vec3f(.21,.36,.33)*reef*(.3+.7*noise(p*97.))+light*glimmer*(.38+noise(p*110.))*day;
  let warp=p*19.+.8*vec2f(detail,mount);
  let field=hash(floor(warp*vec2f(.8,1.3)));
  let valley=1.-smoothstep(.005,.014,abs(noise(p*2.)+.07*detail-.46));
  let slope=clamp(.65+(mount-cruiseNoise(p+.024*normalize(sun.xz+.0001)))*6.,.24,1.);
  var landCol=mix(vec3f(.09,.17,.061),vec3f(.43,.412,.17),field*.64+.17);
  landCol=mix(landCol,vec3f(.04,.163,.093),smoothstep(.45,.65,mount)+.25*tropic);
  landCol=mix(landCol,vec3f(.65,.39,.198)+detail*.22,arid);
  landCol*=slope*(.87+.34*detail+.33*abs(detail-.55));
  landCol=mix(landCol,sea,valley*(1.-arid)*(1.-gulf));
  landCol=mix(landCol,vec3f(.95,.83,.57),1.-smoothstep(.002,.021,land));
  var col=mix(sea,landCol,smoothstep(-.004,.003,land));
  col*=mix(vec3f(.052,.085,.17),vec3f(.78,.89,1.)*.32+.74*light,day);
  let town=smoothstep(.54,.71,noise(p*7.))*(1.-smoothstep(.06,.21,land));
  let streets=pow(max(0.,sin(warp.x*3.14)*sin(warp.y*3.14)),8.);
  col+=vec3f(1.,.51,.13)*town*(streets*.8+smoothstep(.77,1.,noise(warp*4.)))*night*smoothstep(.001,.012,land);
  // Cloud tops cross the view faster than the land. Trace towards the
  // sun for both the bright crest and the displaced shadow on the ground.
  let q=(pos+travel*39.)/165.;
  let n=cruiseNoise(q);
  let cover=.49+.052*sin(progress*24.)+.09*arid+.117*tropic;
  let cloud=smoothstep(cover-.015,cover+.132,n);
  let shade=smoothstep(cover,cover+.098,cruiseNoise(q+sun.xz*.54));
  col*=1.-.37*shade;
  let edge=saturate(.5+(n-cruiseNoise(q+sun.xz*.092))*3.);
  var tops=mix(vec3f(.39,.50,.66),vec3f(1.18,1.12,1.)*light,edge);
  tops*=.72+.35*smoothstep(cover,.81,n)+.18*noise(q*22.);
  tops=mix(tops,vec3f(.064,.096,.167)*(.64+.46*edge),night);
  col=mix(col,tops,cloud);
  return vec4f(mix(col,horizon,saturate(.075+.95*pow(rim,.44))),1.);
}
`;
