import * as THREE from 'three';
import { U } from './carpaint.js';
import { COVER, COVER_GLSL } from './street-cover.js';
import { climate } from './climate.js';

// Work in metres on the raked plane between the A pillars. The depth test
// keeps the driver, pillar trim and dashboard in front, even on a head turn.
const drops = /* glsl */`
  ${COVER_GLSL}
  uniform float seconds, amount, phase, speed, reach, halfWidth, low;
  uniform vec3 uCarSky[3];
  varying vec2 st;
  varying vec3 surface;
  vec3 hash(vec2 p){
    vec3 n=fract(p.xyx*vec3(.1031,.1030,.0973));
    n+=dot(n,n.yzx+33.33);
    return fract((n.xxy+n.yzz)*n.zyx);
  }
  // Sweep and return have different last-contact times at every angle.
  // Leave the water on the unswept corners. A narrow bright bead rides
  // ahead of the blade and a residual film evaporates behind it.
  void swipe(vec2 p, inout float age, inout float blade, inout float bead){
    float r=length(p);
    float a=atan(p.y,p.x);
    float range=1.-smoothstep(.96,1.,r);
    float span=range*smoothstep(.12,.15,r);
    float s=clamp(phase/.59,0.,1.);
    float sweep=.085+1.54*(.5-.5*cos(s*6.2831853));
    float path=acos(1.-2.*clamp((a-.085)/1.54,0.,1.))*.093901;
    float since=min(fract(phase-path),fract(phase-.59+path));
    age=min(age,mix(1.,since,span*(1.-smoothstep(1.616,1.635,a))));
    float d=(a-sweep)*r;
    float width=mix(.005,.010,smoothstep(.02,.3,r));
    blade=max(blade,range*(1.-smoothstep(width-.002,width+.003,abs(d))));
    bead=max(bead,span*(1.-smoothstep(.001,.005,abs(abs(d)-.014))));
  }
  // Irregular, pinned beads with a sparse population of running drops.
  // The lower half focuses the sky, the upper half catches a fine glint.
  vec3 layer(vec2 p,float scale,float density,float age,float running) {
    vec2 g=p*scale;
    vec2 id=floor(g);
    vec3 h=hash(id);
    float time=seconds*(.18+.14*h.z)+h.x*37.;
    float life=fract(time);
    float grow=smoothstep(.0,.11,life)*(1.-smoothstep(.88,1.,life));
    float fall=running*smoothstep(.46,.93,life)*(.48-.27*speed);
    vec2 j=(h.xy-.5)*vec2(.65,.48);
    vec2 q=fract(g)-.5-j+vec2(.018*sin(h.x*71.+fall*28.),fall-.16*running);
    float radius=(.041+.123*h.y*h.y)*(.63+.37*grow);
    q.y*=1.-.36*fall;
    q.x+=q.y*(h.z-.5)*.24;
    float dist=length(q);
    float aa=clamp(.65*fwidth(dist),.006,.095);
    float mask=(1.-smoothstep(radius-aa,radius+aa,dist));
    float seen=smoothstep(h.z-.05,h.z+.035,density*min(1.,age*1.35))*grow;
    vec2 n=q/max(radius,.015);
    float sparkle=1.-smoothstep(.04,.40+aa,length(n-vec2(-.28,.45)));
    float rim=smoothstep(.53,1.,length(n));
    float lens=smoothstep(.04,.68,-n.y);
    float trail=(1.-smoothstep(.0,.031,abs(q.x)))*step(.0,q.y)*step(q.y,fall);
    float white=mask*(.47*lens+.87*sparkle+.18*rim)+.13*trail;
    return seen*vec3(mask*.62+.17*trail,white,mask*rim);
  }
  void main(){
    vec2 h=streetCover(surface.xz);
    if(surface.y<h.x) discard;
    vec2 p=st/reach;
    float age=1., blade=0., bead=0.;
    swipe(p-vec2(-halfWidth*.88,-.072),age,blade,bead);
    swipe(p-vec2(-halfWidth*.05,-.072),age,blade,bead);
    vec3 a=layer(st,36.,.58,age,1.);
    a+=layer(st+vec2(.074,.05),72.,.64,age,0.);
    if(low<.5) a+=layer(st+vec2(.51,.28),135.,.48,age,0.)*.65;
    float film=.052*exp(-age*10.)+.27*bead;
    float opacity=clamp(a.x+film,0.,.86)*amount;
    vec3 light=uCarSky[1]*vec3(1.2,1.2,1.14)+.028;
    vec3 col=light*(.045+(a.y*1.3+film*.67)/max(.001,a.x+film));
    col=mix(col,vec3(.006,.009,.012),blade);
    opacity=mix(opacity,.98,blade);
    if(opacity<.012) discard;
    gl_FragColor=vec4(col,opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function windscreen(spec) {
  const {iwF,pillarX,cowlZ,hdrZ,roofY,scrY}=spec;
  const foot=spec.g ? Math.max(pillarX,iwF+.017) : pillarX;
  const height=Math.hypot(roofY-scrY,hdrZ-cowlZ);
  const reach=Math.min(height*.94,foot*1.13);
  const g=new THREE.BufferGeometry();
  const pos=[];
  for(const s of [-1,1]) pos.push(s*foot,scrY,cowlZ);
  for(const s of [-1,1]) pos.push(s*pillarX,roofY,hdrZ);
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setIndex([0,1,2,2,1,3]);
  const u={...COVER,...U, height:{value:height}, base:{value:scrY},
    slope:{value:height/(roofY-scrY)}, seconds:{value:0}, phase:{value:.70},
    reach:{value:reach}, halfWidth:{value:foot/reach}, amount:{value:0},speed:{value:0},low:{value:0}};
  const m=new THREE.ShaderMaterial({
    uniforms:u,transparent:true,depthWrite:false,fragmentShader:drops,
    vertexShader:`
      uniform float slope, base;
      varying vec2 st;
      varying vec3 surface;
      void main(){
        st=vec2(position.x,(position.y-base)*slope);
        surface=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
  });
  const mesh=new THREE.Mesh(g,m);
  mesh.name='Driver rain';
  mesh.renderOrder=43;
  return {mesh,update(dt,car,low){
    const rain=climate.rain;
    mesh.visible=rain>.012;
    if(!mesh.visible)return;
    const k=Math.min(1,Math.abs(car.speed)/32);
    u.amount.value=Math.min(1,1.25*rain);
    u.low.value=+low;
    u.speed.value=k;
    u.seconds.value+=dt;
    u.phase.value=(u.phase.value+dt*(.17+.28*rain+.14*k))%1;
    mesh.userData.phase=u.phase.value;
  }};
}
