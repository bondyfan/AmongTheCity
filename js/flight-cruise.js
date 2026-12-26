// The map stops at the border. Between regions we use a moving scale model
// with landforms, coastlines and two cloud heights, lit by the live sky.
// World distances are local to the camera to avoid jitter over distant towns.
import * as T from 'three';
import { cloudBanks } from './flight-clouds.js';

const vertexShader = `
varying vec3 vLocal;
void main(){
  vLocal=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

const fragmentShader = `
varying vec3 vLocal;
uniform vec3 sun,lightCol,horizon;
uniform vec2 track;
uniform float time,night,progress;
float hash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float fbm(vec2 p){
  float v=0.,a=.51;
  for(int i=0;i<5;i++){
    v+=noise(p)*a;
    p=mat2(1.63,1.22,-1.22,1.63)*p+13.3;
    a*=.5;
  }
  return v;
}
void main(){
  vec2 pos=vLocal.xz;
  vec3 view=normalize(vec3(pos.x,-222.,pos.y));
  float rim=smoothstep(.04,1.,length(pos)/4200.);
  float day=1.-night;
  vec2 p=(pos+track*time*17.)/210.;
  float gulf=smoothstep(.31,.53,progress);
  float arid=smoothstep(.19,.42,progress)*(1.-smoothstep(.59,.72,progress));
  float tropic=smoothstep(.72,.93,progress);
  float mount=fbm(p);
  float detail=fbm(p*4.6);
  float relief=mount+.17*(detail-.5);
  float shore=mix(.16,.71,gulf)-.143*tropic-.175*arid;
  float land=relief-shore;
  float glimmer=pow(max(0.,dot(reflect(view,vec3(0,1,0)),normalize(sun))),55.);
  float reef=smoothstep(-.088,-.028,land)*(1.-smoothstep(-.026,-.008,land));
  vec3 sea=mix(vec3(.012,.065,.141),vec3(.024,.225,.36),detail);
  sea=mix(sea, vec3(.025,.629,.65), smoothstep(-.137,.006,land)*(.34+.6*tropic));
  sea+=vec3(.21,.36,.33)*reef*(.3+.7*noise(p*97.));
  sea+=lightCol*glimmer*(.38+noise(p*110.))*day;
  vec2 warp=p*19.+.8*vec2(detail,mount);
  float field=hash(floor(warp*vec2(.8,1.3)));
  float valley=1.-smoothstep(.005,.014,abs(noise(p*2.)+.07*detail-.46));
  float ridges=abs(detail-.55);
  float slope=clamp(.65+(mount-fbm(p+.024*normalize(sun.xz+vec2(.0001))))*6.,.24,1.);
  vec3 ground=mix(vec3(.09,.17,.061),vec3(.43,.412,.17),field*.64+.17);
  ground=mix(ground,vec3(.04,.163,.093),smoothstep(.45,.65,mount)+.25*tropic);
  ground=mix(ground,vec3(.65,.39,.198)+detail*.22,arid);
  ground*=slope*(.87+.34*detail+.33*ridges);
  ground=mix(ground,sea,valley*(1.-arid)*(1.-gulf));
  ground=mix(vec3(.95,.83,.57),ground,smoothstep(.002,.021,land));
  vec3 col=mix(sea,ground,smoothstep(-.004,.003,land));
  col*=mix(vec3(.052,.085,.17),vec3(.78,.89,1.)*.32+.74*lightCol,day);
  float town=smoothstep(.54,.71,noise(p*7.))*(1.-smoothstep(.06,.21,land));
  float streets=pow(max(0.,sin(warp.x*3.14)*sin(warp.y*3.14)),8.);
  float lights=town*(streets*.8+smoothstep(.77,1.,noise(warp*4.)));
  col+=vec3(1.,.51,.13)*lights*night*smoothstep(.001,.012,land);
  // Different rates of motion under the aircraft give the cloud tops
  // parallax. Their shadows fall offset toward the anti-solar direction.
  vec2 q=(pos+track*time*39.)/165.;
  float n=fbm(q);
  float cover=.49+.052*sin(progress*24.)+.09*arid+.117*tropic;
  float cloud=smoothstep(cover-.015,cover+.132,n);
  float shade=smoothstep(cover,cover+.098,fbm(q+sun.xz*.54));
  col*=1.-.37*shade;
  float edge=clamp(.5+(n-fbm(q+sun.xz*.092))*3.,0.,1.);
  vec3 tops=mix(vec3(.39,.50,.66),vec3(1.18,1.12,1.)*lightCol,edge);
  tops*=.72+.35*smoothstep(cover,.81,n)+.18*noise(q*22.);
  tops=mix(tops,vec3(.064,.096,.167)*(.64+.46*edge),night);
  col=mix(col,tops,cloud);
  col=mix(col,horizon,clamp(.075+.95*pow(rim,.44),0.,1.));
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function cruiseDeck(scene) {
  const u = {
    sun: { value: new T.Vector3(0, 1, 0) },
    lightCol: { value: new T.Color(1, 1, 1) },
    horizon: { value: new T.Color() },
    track: { value: new T.Vector2() },
    night: { value: 0 },
    time: { value: 0 },
    progress: { value: 0 },
  };
  const mat = new T.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, fog: false });
  mat.userData.flightSurface = 'cruiseClouds';
  const mesh = new T.Mesh(new T.CircleGeometry(4200, 80).rotateX(-Math.PI / 2), mat);
  mesh.name = 'Let • krajina a oblačnost';
  mesh.visible = false;
  scene.add(mesh);
  let banks = null,
    elapsed = 0;
  function clouds(dt, m, sky, strength, mist) {
    banks ??= cloudBanks(scene);
    elapsed += dt;
    if (sky?.sunColor) u.lightCol.value.copy(sky.sunColor);
    u.night.value = sky?.nightK ?? 0;
    banks.update(m, elapsed, u.night.value, u.lightCol.value, strength, mist);
  }
  return {
    show(on) {
      mesh.visible = on;
      if (!on && banks) banks.hide();
    },
    climb(dt, m, sky, ratio) {
      if (ratio < 0.65) return;
      clouds(dt, m, sky, T.MathUtils.smoothstep(ratio, 0.65, 0.88), T.MathUtils.smoothstep(ratio, 0.88, 0.997));
    },
    update(dt, m, sky, horizon, k, out, t, tropical = true) {
      if (!mesh.visible) return;
      mesh.position.set(m.x, m.y - 222, m.z);
      u.track.value.set(-Math.sin(m.heading), -Math.cos(m.heading));
      u.time.value += dt;
      u.progress.value = !tropical ? k * 0.16 : out ? k : 1 - k;
      if (sky?.sunDir) u.sun.value.copy(sky.sunDir);
      if (horizon) u.horizon.value.copy(horizon);
      const openSky = T.MathUtils.smoothstep(u.progress.value, 0.73, 0.92);
      clouds(dt, m, sky, 1 - 0.8 * openSky, 1 - T.MathUtils.smoothstep(t, 0, 3.8));
    },
    dispose() {
      banks?.dispose();
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mat.dispose();
    },
  };
}
