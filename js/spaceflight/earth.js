import * as T from 'three';
import { unproject } from '../regions.js';
import { CAPE_FRAME } from '../cape/site.js';
import { coastGLSL, detailRatio, surveyKm, surveyMaps } from './coast.js';

// Analytical 3D sphere. Work in a local east/up/south frame in kilometres.
// Factoring (r+h)^2-r^2 avoids losing the first few hundred metres.
// The orbit and the distant camera share the same rotating surface.
const fragmentShader = `
varying vec3 ray;
uniform sampler2D globe, lights, clouds, florida, launch;
uniform float heightKm, time, alpha, lon, lat, spin, track;
uniform vec3 sun, eye;
uniform mat3 toLaunch;
const float R=6371.;
const float PI=3.14159265;
vec2 rotate2(vec2 v, float a){
  return mat2(cos(a),sin(a),-sin(a),cos(a))*v;
}
vec2 geographic(vec3 n){
  // Track eastward on an inclined great circle. Longitude wraps at the date line.
  n.xy=rotate2(n.xy,-track);
  // Keep the local tangent exact down to the launch mount. The error in
  // some mobile GPU asin approximations exceeds the size of the whole pad.
  if(n.y>.998 && heightKm<200.){
    float delta=-n.z+(n.y-1.)*tan(lat);
    float east=n.x/(n.y*cos(lat)+n.z*sin(lat));
    return vec2(lon-spin+east*(1.-east*east/3.),lat+delta+.5*tan(lat)*delta*delta)*180./PI;
  }
  n.yz=rotate2(n.yz,-lat);
  return vec2(atan(n.x,n.y)+lon-spin,atan(-n.z,length(n.xy)))*180./PI;
}
vec2 uvOf(vec2 ll){return ll/vec2(360.,180.)+.5;}
float hash(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float stars(vec2 p) {
  vec2 id=floor(p);
  float k=hash(id);
  vec2 f=fract(p)-.2-.6*vec2(hash(id+8.),hash(id-1.));
  return smoothstep(.979,1.,k)*exp(-dot(f,f)*180.);
}
float edge(vec2 uv) { return smoothstep(0.,.17,.5-max(abs(uv.x-.5),abs(uv.y-.5))); }

vec3 surface(vec2 ll) {
  vec3 c=texture2D(globe,uvOf(ll)).rgb;
  vec2 cape=(ll-vec2(-84.,26.))/vec2(6.,5.);
  float regional=edge(cape)*(1.-smoothstep(80.,290.,heightKm));
  if(regional>0.) c=mix(c,texture2D(florida,cape).rgb,regional);
  return c;
}

float noise(vec2 p) {
  vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
${coastGLSL}
float cloudMap(vec2 ll) {
  vec2 uv=uvOf(ll);
  uv.x-=time*.00005;
  float medium=texture2D(clouds,uv*vec2(2.,.85)+vec2(.09,.06+time*.00012)).r;
  float base=texture2D(clouds,uv).r;
  float cover=base*1.1+medium*.24-.065;
  if(heightKm<1300.){
    // At low altitude the polar seams of a tiled Earth texture stretch
    // across the view. Wind advects local cumulus in kilometre space.
    vec2 p=(ll-vec2(-80.61,28.6))*vec2(24.,27.)-vec2(.006,.003)*time;
    float f=.48*noise(p)+.25*noise(p*2.7)+.15*noise(p*6.2)+.08*noise(p*15.)+.04*noise(p*34.);
    float local=smoothstep(.49,.74,f);
    float grain=1.-smoothstep(.06,.6,length(fwidth(p)));
    // Break up broad fronts at orbital distances, where the global map
    // alone would stretch a single weather sample across dozens of pixels.
    float detail=.62*noise(p*.09)+.26*noise(p*.31)+.12*noise(p*.82);
    float front=1.-smoothstep(.4,3.8,length(fwidth(p)));
    cover+=smoothstep(.02,.42,cover)*(.78*front*(detail-.5)+.46*grain*(f-.5));
    cover=mix(local,cover,smoothstep(12.,165.,heightKm));
  }
  return clamp(cover,0.,1.);
}

void main(){
  vec3 d=normalize(ray);
  float r=R+heightKm;
  vec3 origin=vec3(eye.x,r,eye.z);
  float b=dot(origin,d);
  float c=heightKm*(2.*R+heightKm)+dot(eye.xz,eye.xz);
  float disc=b*b-c;
  bool hit=disc>0. && b<0.;
  float tangent=sqrt(max(0.,r*r-min(0.,b)*min(0.,b)))-R;
  float day=smoothstep(-.18,.18,sun.y);
  float scatter=exp(-heightKm*.086);
  vec3 blue=vec3(.15,.55,1.);
  vec3 haze=vec3(.58,.8,1.);
  vec3 ink=vec3(.002,.005,.017);
  vec3 color=ink;
  float opacity=alpha;
  if(!hit){
    vec3 starDir=toLaunch*d;
    vec2 st=vec2(atan(starDir.z,starDir.x),asin(starDir.y));
    float speck=stars(st*119.)+.47*stars(st*243.);
    float align=max(0.,dot(d,sun));
    color+=speck*vec3(.86,.92,1.)*(1.-scatter*day);
    color+=vec3(1.,.88,.63)*(.25*pow(align,85.)+.65*pow(align,1800.)+smoothstep(.99991,.99997,align));
    float rim=exp(-max(0.,tangent)/22.)*(1.-smoothstep(-.02,.16,d.y));
    float light=smoothstep(-.25,.04,dot(normalize(origin-d*b),sun));
    color+=rim*(.06+.94*light)*blue;
    color+=rim*rim*rim*vec3(.49,.54,.51)*light;
    float air=clamp(scatter*(1.+2.7*exp(-abs(d.y)*6.)),0.,1.);
    vec3 sky=mix(vec3(.045,.31,.72),haze,pow(1.-max(0.,d.y),3.));
    color=mix(color,sky*mix(.04,1.,day),air);
  } else {
    // Stable near root at sub-metre resolution above the launch site.
    float range=c/(-b+sqrt(disc));
    vec3 ground=origin+d*range;
    vec3 n=normalize(ground);
    vec2 ll=geographic(n), uv=uvOf(ll);
    float mu=dot(n,sun);
    float lit=smoothstep(-.13,.14,mu);
    float view=max(0.,-dot(d,n));
    float edgeLight=exp(-view*13.);
    vec3 albedo=surface(ll);
    float ocean=smoothstep(.04,.18,albedo.b-albedo.r);
    if(heightKm<29.) {
      vec2 km=vec2(rotate2(ground.xy,-track).x,-ground.z);
      albedo=capeSurface(albedo,(ll-vec2(-80.71,28.49))/.22,km,view,ocean);
      float beyond=smoothstep(foreground+10.,foreground+140.,range*1000./length(ray));
      opacity=mix(alpha,1.,survey*beyond);
    }
    vec3 night=texture2D(lights,uv).rgb;
    vec3 land=albedo*vec3(1.13,1.21,1.17);
    land=mix(land,land*vec3(.5,.85,1.02)+vec3(.007,.03,.075),ocean*smoothstep(2.,24.,heightKm));
    float glint=pow(max(0.,dot(reflect(d,n),sun)),48.);
    land+=glint*ocean*vec3(.68,.56,.4);
    vec3 solar=vec3(1.)-vec3(.04,.36,.63)*(1.-smoothstep(-.06,.22,mu));
    // At local scale a VIIRS texel covers entire streets. Keep the
    // aerial texture in civil twilight and introduce lights gradually.
    float remote=smoothstep(12.,165.,heightKm);
    float dusk=smoothstep(-.41,-.04,mu);
    vec3 shadow=ink+night*vec3(1.17,.83,.5)*mix(.08,1.,remote);
    shadow+=land*mix(vec3(.11,.15,.23),vec3(.69,.66,.82),dusk)*(1.-remote);
    color=mix(shadow,land*(.46+.63*sqrt(max(0.,mu)))*solar,lit);
    float path=clamp((1.-view)*.55+edgeLight*.8,0.,1.);
    float low=1.-smoothstep(1.,9.,heightKm);
    path=mix(path,1.-exp(-range*.092),low);
    color=mix(color,mix(blue,haze,max(edgeLight,low)),path*lit*.88);
    color+=vec3(.06,.21,.45)*edgeLight*(1.-low);
    color=mix(color,haze*mix(.04,1.,day),low*(1.-smoothstep(.0,.046,view)));
  }
  // Independent, wind-driven cloud shell with true parallax on either side.
  float cloudDisc=disc+5.6*(2.*R+5.6);
  float cloudT=-b+(heightKm<5.6?1.:-1.)*sqrt(max(0.,cloudDisc));
  if(cloudT>0. && cloudDisc>0. && (heightKm>5.6 || !hit)){
    vec3 n=normalize(origin+cloudT*d);
    vec2 ll=geographic(n);
    float k=cloudMap(ll);
    float shade=cloudMap(ll+vec2(.011,-.008));
    float vis=smoothstep(0.,.08,abs(dot(n,d)))*smoothstep(0.,2.,heightKm);
    float lighting=smoothstep(-.24,.22,dot(n,sun));
    vec3 cloud=mix(vec3(.05,.085,.15),vec3(.75,.875,1.),lighting);
    cloud+=lighting*(k-.5*shade)*.43;
    color=mix(color,cloud,k*vis);
  }
  float mist=1.-smoothstep(.0,.84,abs(heightKm-5.6));
  color=mix(color,mix(vec3(.05,.09,.16),vec3(.88,.92,1.),day),mist*.68);
  gl_FragColor=vec4(color,opacity);
}`;

export function earth(pad, initialSun) {
  const {lon,lat}=unproject(pad.x,pad.z,CAPE_FRAME);
  const scene=new T.Scene(), loader=new T.TextureLoader();
  const uniforms={surveyKm:{value:new T.Vector2(...surveyKm)},detailRatio:{value:detailRatio},
    coverage:{value:new T.Vector2()},
    foreground:{value:1},survey:{value:0}};
  for(const key of ['heightKm','time','alpha','lon','lat','spin','track','sun','eye','toLaunch'])
    uniforms[key]={value:0};
  uniforms.lat.value=lat*Math.PI/180;
  uniforms.lon.value=lon*Math.PI/180;
  const textures=new Map();
  const survey=surveyMaps(pad.id);
  const maps={...survey,globe:'marble',lights:'night',clouds:'clouds',florida:'cape'};
  for(const [key,name] of Object.entries(maps)) {
    const tex=loader.load('/assets/spaceflight/'+name+'.jpg');
    if(key==='infrared' || key==='coastIR') tex.format=T.RedFormat;
    if(['globe','lights','clouds'].includes(key)) tex.wrapS=T.RepeatWrapping;
    else tex.anisotropy=8;
    if(key==='clouds') tex.wrapT=T.RepeatWrapping;
    textures.set(key,tex);
    uniforms[key]={value:tex};
  }
  const geo=new T.PlaneGeometry(2,2);
  const mat=new T.ShaderMaterial({
    uniforms, fragmentShader, transparent:true, depthWrite:false,
    vertexShader:`
      varying vec3 ray;
      uniform float foreground;
      void main(){
        // Keep the tower and nearby buildings in front of the survey.
        vec4 plane=projectionMatrix*vec4(0.,0.,-foreground,1.);
        gl_Position=vec4(position.xy,plane.z/plane.w,1.);
        ray=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.)*mat3(viewMatrix);
      }`,
  });
  const screen=new T.Mesh(geo,mat);
  screen.frustumCulled=false;
  screen.renderOrder=-1000;
  scene.add(screen);
  const eye=new T.Vector3(), sun=initialSun.clone();
  const frame=new T.Matrix3(), rot=new T.Matrix4(), roll=new T.Matrix4();
  // Start the remote camera with both daylight and city lights in shot.
  const azimuth=Math.atan2(sun.x,sun.y);
  const offset=azimuth-(azimuth<0?-1:1)*Math.acos(Math.min(1,.33/Math.hypot(sun.x,sun.y)));
  const pending=[...textures.values()];
  return {
    scene, sun, screen,
    // Spread first use across the lift ride.
    prepare(renderer) {
      if(pending.length) {
        const i=pending.findIndex(tex=>tex.image);
        if(i!==-1) renderer.initTexture(pending.splice(i,1)[0]);
        return false;
      }
      return true;
    },
    update(f, cam, coast, disk, yaw, pitch) {
      // The disk camera is detached from the ship, with its own apparent
      // sidereal time. The capsule stays at its actual low orbit altitude.
      const orbitTime=Math.max(0,f.t-f.mission.orbit);
      const phase=f.downrange/6371;
      const spin=orbitTime*(disk?.031:.00007292);
      const angle=disk ? yaw+offset : phase;
      const tilt=disk ? pitch : 0;
      const r=disk ? 6371*(Math.hypot(1,1/(Math.tan(cam.fov*Math.PI/360)*.79*Math.min(1,cam.aspect)))-1)
        : Math.max(.002,(f.h+cam.position.y+pad.baseY)/1000);
      if(textures.has('launch')) {
        // The ascent never turns back. Once the last coastal LOD is out
        // of view, also clear its samplers so three won't upload it again.
        if(f.h>30000) {
          for(const key of Object.keys(survey)) {
            textures.get(key).dispose();
            textures.delete(key);
            uniforms[key].value=null;
          }
          pending.length=0;
        } else {
          const {marsh,apron,infrared,coastIR}=uniforms;
          uniforms.coverage.value.set(coastIR.value.image?1:0,
            marsh.value.image && apron.value.image && infrared.value.image?1:0);
        }
      }
      uniforms.heightKm.value=r;
      uniforms.eye.value=disk ? eye.set(0,0,0) : eye.copy(cam.position).multiplyScalar(.001);
      uniforms.time.value=f.t;
      uniforms.alpha.value=coast.blend;
      uniforms.survey.value=coast.survey;
      uniforms.foreground.value=coast.foreground;
      uniforms.spin.value=spin;
      uniforms.track.value=angle;
      uniforms.toLaunch.value=frame.setFromMatrix4(rot.makeRotationX(-tilt).multiply(roll.makeRotationZ(-angle)));
      uniforms.sun.value=sun.copy(initialSun).applyMatrix3(frame.transpose());
      frame.transpose();
      uniforms.lat.value=lat*Math.PI/180 + tilt;
    },
    dispose() {
      screen.removeFromParent();
      geo.dispose(); mat.dispose();
      for(const tex of textures.values()) tex.dispose();
    },
  };
}
