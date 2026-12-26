import * as THREE from 'three';
import { U } from './carpaint.js';
import { COVER, COVER_GLSL } from './street-cover.js';
import { climate } from './climate.js';
import { sunDirOf } from './sky.js';
import { skyTod } from './worldclock.js';
import { glassGLSL } from './driver-glass.js';
import { glazingLights } from './cabin-light.js';

const stroke = .59;
const drops = /* glsl */`
  ${COVER_GLSL}
  uniform float seconds, amount, slush, phase, cycle, speed, reach, halfWidth, low;
  uniform vec3 uCarSky[3];
  uniform vec4 uCabLights[2], uCabinBounds;
  uniform vec3 uCabTint[2];
  uniform mat4 uCabinLocal;
  varying vec2 st;
  varying vec3 surface;
  vec3 hash(vec2 p){
    vec3 n=fract(p.xyx*vec3(.1031,.1030,.0973));
    n+=dot(n,n.yzx+33.33);
    return fract((n.xxy+n.yzz)*n.zyx);
  }
  ${glassGLSL}

  const float stroke=${stroke};
  const float rest=.116, arc=1.509;
  struct Wipe {
    float age, pass, radius, blade, metal, water;
    vec2 push;
  };

  // Invert the crank motion at this point on the glass. The most recent
  // crossing wins in the overlap. No history buffer or missed strips at low fps.
  void swipe(vec2 p,float id,inout Wipe w){
    float r=length(p);
    float a=atan(p.y,p.x);
    float s=min(phase/stroke,1.);
    float sweep=rest+arc*(.5-.5*cos(s*6.2831853));
    float d=(a-sweep)*r;
    float span=1.-smoothstep(.989,1.,r);
    // The cranked arm meets the middle of the flexible blade at a clip.
    float joint=band(r-.56,.037,.005);
    float lip=.007+.006*joint+.002*band(abs(r-.56)-.234,.015,.006);
    float blade=span*smoothstep(.117,.128,r)*band(d,lip,.002);
    float offset=d+.026*max(0.,1.-abs(r-.29)/.27);
    float arm=(1.-smoothstep(.55,.57,r))*band(offset,.009+.011*(1.-smoothstep(.08,.27,r)),.002);
    w.blade=max(w.blade,max(blade,arm));
    w.metal=max(w.metal,blade*(.20*band(d+.005,.001,.002)+.11*joint)+arm*.12*band(offset+.006,.001,.002));
    if(amount<=0.) return;

    float outTime=acos(1.-2.*clamp((a-rest)/arc,0.,1.))*stroke/6.2831853;
    float backTime=stroke-outTime;
    bool previous=phase<outTime;
    bool outward=!previous && phase<backTime;
    float age=phase+(previous ? 1. : 0.)-(outward ? outTime : backTime);
    float lap=cycle-(previous ? 1. : 0.);
    if(r<=1. && r>.12 && a>=rest && a<=rest+arc && age<w.age){
      w.age=age;
      w.pass=4.*lap+id+(outward ? 0. : 1.);
      w.radius=r;
    }

    // Compress and drag the incident drops with the advancing rubber.
    // The broken meniscus sits on the leading side only and sheds at the tip.
    float ofMotion=sin(s*6.2831853);
    float move=smoothstep(.01,.45,abs(ofMotion))*smoothstep(.12,.22,r);
    float dir=sign(ofMotion);
    float front=d*dir-lip;
    float ridge=hash(vec2(floor(r*108.),cycle)).x;
    float caught=move*span*(1.-smoothstep(.0,.046,abs(front)))*step(0.,front);
    w.push+=vec2(-p.y,p.x)/max(.01,r)*dir*caught*.012;
    w.water+=move*span*band(front-.003,.0006+ridge*.002,.002)*(.13+.45*ridge);
    // Droplets deposited outside the sweep stay pinned until the tip
    // returns. Work in arc length so the bead does not jump at cycle wrap.
    vec3 drop=hash(vec2(floor(a*116.),mod(lap,1024.)));
    float tip=band(r-.999-.006*drop.x,.001,.005)*step(rest,a)*step(a,rest+arc);
    w.water+=tip*(.06+.21*drop.y)*smoothstep(.51,.84,drop.z);
  }

  vec2 layer(vec2 p,float scale,float density,Wipe w,float running) {
    vec2 g=p*scale;
    vec2 id=floor(g);
    // Each stroke creates a new set of nuclei, sizes and arrival times.
    // Outside the swept area let each cell replenish on its own clock.
    vec3 baseSeed=hash(id);
    float t=seconds*(.18+.14*baseSeed.z)+baseSeed.x*37.;
    float life=fract(t);
    bool swept=w.age<1.;
    float generation=swept ? mod(w.pass,4096.) : floor(t);
    vec3 h=hash(id+vec2(1.71,3.83)*generation);
    // Let water return after the rubber passes. Keep a clear wake on
    // both strokes, even when the frame step straddles the reversal.
    float onset=.165+h.z*h.z*.39;
    float grow=swept ? smoothstep(onset,onset+.078,w.age)
                     : smoothstep(0.,.11,life)*(1.-smoothstep(.88,1.,life));
    // Snow sticks first and melts into a bead on the warm pane.
    // Its position and removal use the very same pass as liquid water.
    float ice=slush*(1.-smoothstep(.0,.32,swept ? w.age-onset : life));
    float fall=running*(1.-ice)*smoothstep(.34,.95,swept ? w.age : life)*(.34-.18*speed);
    vec2 j=(h.xy-.5)*vec2(.62,.39);
    vec2 q=fract(g)-.5-j+vec2(.018*sin(h.x*71.+fall*28.),fall-.14*running);
    float radius=(.041+.123*h.y*h.y)*(.63+.37*grow);
    q.y*=1.-.36*fall;
    q.x+=q.y*(h.z-.5)*.24;
    radius*=1.+ice*.38;
    float dist=length(q)*(1.+ice*.11*sin(q.x*57.)*sin(q.y*42.));
    float aa=clamp(.65*fwidth(dist),.006,.095);
    float mask=1.-smoothstep(radius-aa,radius+aa,dist);
    float seen=step(fract(h.y*13.+h.x),density)*grow;
    vec2 n=q/max(radius,.015);
    float sparkle=1.-smoothstep(.04,.40+aa,length(n-vec2(-.28,.45)));
    float rim=smoothstep(.53,1.,length(n));
    float lens=smoothstep(.04,.68,-n.y);
    float trail=(1.-smoothstep(.0,.031,abs(q.x)))*step(.0,q.y)*step(q.y,fall);
    float white=mask*(.47*lens+.87*sparkle+.18*rim)+.13*trail;
    white=mix(white,.87*mask,ice);
    return seen*vec2(mask*(.62+.23*ice)+.17*trail,white);
  }

  void main(){
    float shelter=step(surface.y,streetCover(surface.xz).x);
    vec2 p=st/reach;
    if(dash.x>0.) p.x=-p.x;
    vec4 glass=laminate(p,shelter);
    Wipe w=Wipe(1.,0.,0.,0.,0.,0.,vec2(0.));
    if(amount>0. || phase<stroke || p.y<.06){
      swipe(p-vec2(-halfWidth*.88,-.072),0.,w);
      swipe(p-vec2(-halfWidth*.05,-.072),2.,w);
    }
    vec3 light=uCarSky[1]*vec3(1.2,1.2,1.14)+.028;
    vec2 a=vec2(0.);
    if(amount>0.){
      // Reuse the two visible lamps that also light the dashboard. Beads
      // catch a narrow highlight when seen against an approaching light.
      if(uCabinBounds.w>0. && shelter<.5) {
        vec3 local=(uCabinLocal*vec4(surface,1.)).xyz;
        vec3 ray=normalize(localRay);
        for(int i=0;i<2;++i) {
          vec4 lamp=uCabLights[i];
          if(lamp.w<=0.) continue;
          vec3 dir=normalize(lamp.xyz-local);
          float facing=max(0.,dot(ray,dir));
          float glow=.12+.74*pow(facing,22.);
          light+=uCabTint[i]*(glow*lamp.w*uCabinBounds.w);
        }
      }
      vec2 uv=(p-w.push)*reach;
      a=layer(uv,36.,.58,w,1.);
      a+=layer(uv+vec2(.074,.05),72.,.64,w,0.);
      if(low<.5) a+=layer(uv+vec2(.51,.28),135.,.48,w,0.)*.65;
      if(slush>0.) {
        // Meltwater and flakes collect outside the swept arcs. Leave the
        // driver a clear view until the next grains land behind the blades.
        float margin=max(st.y/pane.x,abs(p.x)/halfWidth);
        float edge=smoothstep(.62,.95,margin);
        float fresh=smoothstep(.04,.62,w.age);
        a*=mix(1.,.15+.27*fresh+.61*edge,slush);
        vec2 crystals=layer(uv+vec2(.22,.14),26.,.36+.36*edge,w,0.);
        a+=slush*vec2(crystals.x,crystals.y+crystals.x*.64)*(.25+.86*edge)*fresh;
      }
      // Fine radial differences in blade pressure leave curved streaks.
      float lines=hash(vec2(floor(w.radius*221.),mod(w.pass,4096.))).x;
      float film=(.017+.043*lines*lines)*exp(-w.age*(15.+lines*7.));
      a+=vec2(film+w.water,film*.58+w.water*.93);
    }
    float wet=clamp(a.x,0.,.89)*amount*(1.-shelter);
    vec3 water=light*(.045+a.y*1.3/max(.001,a.x));
    float opacity=mix(glass.a,1.,wet);
    vec3 col=mix(glass.rgb*glass.a,water,wet)/opacity;
    col=mix(col,vec3(.004,.006,.008)*(1.-.91*uCarNight)+light*w.metal,w.blade);
    gl_FragColor=vec4(col,mix(opacity,.99,w.blade));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function windscreen(spec, driverX=-spec.seatX) {
  const {iwF,pillarX,cowlZ,hdrZ,roofY,scrY,beltY,dashZ,kind}=spec;
  const foot=spec.g ? Math.max(pillarX,iwF+.017) : pillarX;
  const dy=roofY-scrY, dz=hdrZ-cowlZ, height=Math.hypot(dy,dz);
  const reach=Math.min(height*.94,foot*1.13);
  const g=new THREE.BufferGeometry();
  const pos=[];
  for(const s of [-1,1]) pos.push(s*foot,scrY,cowlZ);
  for(const s of [-1,1]) pos.push(s*pillarX,roofY,hdrZ);
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setIndex([0,1,2,2,1,3]);
  const u={...COVER,...U,...glazingLights, base:{value:scrY},
    pane:{value:new THREE.Vector3(height,foot,pillarX)},
    dash:{value:new THREE.Vector4(driverX,scrY-beltY,dashZ-cowlZ,iwF)},
    goldGlass:{value:kind==='roadster'},
    electric:{value:+(kind==='tesla'||kind==='roadster')},
    normalIn:{value:new THREE.Vector3(0,-dz/height,dy/height)},
    sunlight:{value:new THREE.Vector3()},direct:{value:0},
    seconds:{value:0}, phase:{value:1},cycle:{value:0},
    reach:{value:reach}, halfWidth:{value:foot/reach}, amount:{value:0},slush:{value:0},speed:{value:0},low:{value:0}};
  const m=new THREE.ShaderMaterial({
    name:'Driver rain',uniforms:u,transparent:true,depthWrite:false,fragmentShader:drops,
    vertexShader:`
      uniform float base;
      uniform vec3 normalIn;
      varying vec2 st;
      varying vec3 surface,localRay;
      void main(){
        st=vec2(position.x,(position.y-base)/normalIn.z);
        vec4 mv=modelViewMatrix*vec4(position,1.);
        localRay=mv.xyz*mat3(modelViewMatrix);
        surface=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*mv;
      }`,
  });
  const mesh=new THREE.Mesh(g,m);
  mesh.name='Driver rain';
  mesh.renderOrder=43;
  return {mesh,update(dt,car,low){
    // cardetail emits the windscreen first, projected from above on cars
    // and from the front on cab-overs. No wet film across a missing pane.
    const screen=car.panes?.['0/1'] ?? car.panes?.['0/-1'];
    mesh.visible=screen?.hits.length!==3;
    const sun=sunDirOf(skyTod(),u.sunlight.value);
    u.direct.value=THREE.MathUtils.smoothstep(sun.y,-.02,.16)*(1-climate.cloud);
    u.low.value=+low;
    const rain=climate.rain>.012 ? climate.rain : 0;
    const flakes=climate.flakes>.012 ? climate.flakes : 0;
    const k=Math.min(1,Math.abs(car.speed)/32);
    u.speed.value=k;
    const wet=Math.min(1,1.25*rain+flakes*(.54+.43*k));
    const frozen=wet ? flakes/(rain+flakes) : 0;
    u.slush.value=THREE.MathUtils.clamp(frozen,u.slush.value-dt*2,u.slush.value+dt*2);
    u.amount.value=THREE.MathUtils.clamp(wet,u.amount.value-dt*.86,u.amount.value+dt*2.7);
    // Finish the return stroke and park when the shower ends.
    if(wet || u.phase.value<stroke){
      u.seconds.value+=dt;
      const rate=rain ? .17+.28*rain+.14*k : .09+.16*flakes+.18*k;
      const phase=u.phase.value+dt*(wet ? rate : .48);
      u.cycle.value=(u.cycle.value+Math.floor(phase))%1024;
      u.phase.value=phase%1;
    } else if(!u.amount.value) u.phase.value=1;
    mesh.userData.phase=u.phase.value;
  }};
}
