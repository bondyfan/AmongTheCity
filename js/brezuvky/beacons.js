import * as T from 'three';
import { worldXZ, Y, ANGLE } from './site.js';

const up=new T.Vector3(0,1,0);
const fade=(v,a,b)=>T.MathUtils.smoothstep(v,a,b);
const slope=4.49/11.2*2;

// The two lamp heads sit on level brackets on opposite roof pitches. The
// cone has no cap. Its side is a proxy for the light scattered along a ray.
function shafts(low,power) {
  const geo=new T.CylinderGeometry(low?82:101,.13,1350,low?10:28,1,true);
  geo.translate(0,675,0);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:true,blending:T.AdditiveBlending,
    uniforms:{power},defines:low?{SIMPLE_SHAFT:1}:{},
    vertexShader:`
      varying vec3 localRay;
      varying vec3 hit;
      void main(){
        hit=position;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        localRay=mv.xyz*mat3(modelViewMatrix);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      uniform float power;
      varying vec3 localRay;
      varying vec3 hit;
      void main(){
        float height=hit.y;
        vec2 radial=normalize(hit.xz);
        vec2 view=localRay.xz/max(length(localRay.xz),.001);
        float across=dot(radial,vec2(view.y,-view.x));
        float r2=across*across;
        float profile=exp(-5.4*r2)*(1.-smoothstep(.42,.97,r2));
        float density=.68/(1.+.008*height)+.09;
        #ifndef SIMPLE_SHAFT
          profile+=.52*exp(-44.*r2);
          density*=.96+.04*sin(.192*height+.77*sin(.413*height));
        #endif
        float haze=1.-smoothstep(825.,1348.,height);
        float strength=power*density*profile*haze;
        gl_FragColor=vec4(vec3(1.,.009,.014)*strength,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  return {geo,material};
}

export function roofLights(k,group) {
  const power={value:0},full=shafts(false,power),simple=shafts(true,power);
  const barrel=new T.CylinderGeometry(.208,.167,.41,14);
  const lens=new T.CylinderGeometry(.153,.153,.045,14);
  const metal=new T.MeshLambertMaterial({color:0x26252b});
  const red=new T.MeshLambertMaterial({color:0x340a0d,emissive:0xff0810,emissiveIntensity:0});
  const heads=[-1,1].map(side=>{
    const x=-4.89,z=-5.6+side*2.85,y=10.84-2.85*slope;
    k.box(x,y+.14,z,.68,.102,.727,0x353236,'flat',[side*Math.atan(slope),0,0]);
    k.rod([x,y+.127,z],[x,y+.76,z],.174,0x302a2a);
    k.box(x,y+.746,z,.61,.087,.444,0x454047);
    for(const s of [-1,1])k.box(x+s*.254,y+.922,z,.067,.4,.132,0x302d30);
    const pivot=new T.Group();
    pivot.name='Moulin Rouge | Světlomet '+(side<0?'levý':'pravý');
    pivot.position.set(x,y+1.076,z);
    group.add(pivot);
    const casing=new T.Mesh(barrel,metal),face=new T.Mesh(lens,red);
    face.position.y=.221;
    const beam=new T.Mesh(full.geo,full.material);
    beam.name='Moulin Rouge | Červený kužel';
    beam.position.y=.242;
    beam.renderOrder=-895;
    beam.visible=false;
    pivot.add(casing,face,beam);
    const [wx,wz]=worldXZ(x,z);
    return {side,pivot,beam,axis:new T.Vector3(),wx,wz,wy:Y+pivot.position.y};
  });
  // Only actual low-deck cloud sprites that cross a moving beam catch light.
  function scatter(x,y,z,r) {
    if(y>1590 || y<1020)return 0;
    let spill=0;
    for(const h of heads) {
      const t=(y-h.wy)/h.axis.y;
      const dx=x-h.wx-h.axis.x*t,dz=z-h.wz-h.axis.z*t;
      const radius=.69*r+46;
      spill+=Math.max(0,1-(dx*dx+dz*dz)/(radius*radius))**2;
    }
    return .285*power.value*spill;
  }
  return {
    update(p,night,t,low) {
      const d=Math.hypot(p.x,p.z);
      power.value=fade(night,.08,.54)*(1-fade(d,930,1240));
      red.emissiveIntensity=power.value*4;
      for(const h of heads) {
        const {side,pivot,beam,axis}=h;
        beam.visible=power.value>0;
        if(!beam.visible && d>165)continue;
        const a=t*(side<0?.556:.473)+(side<0?.17:2.79);
        axis.set(-.087+.382*Math.cos(a),1,.242*side+.483*Math.sin(a)).normalize();
        pivot.quaternion.setFromUnitVectors(up,axis);
        axis.applyAxisAngle(up,ANGLE);
        const view=low?simple:full;
        beam.geometry=view.geo;
        beam.material=view.material;
      }
      return power.value>0 && !low?scatter:null;
    },
    dispose() {
      for(const h of heads)h.pivot.removeFromParent();
      for(const r of [barrel,lens,metal,red,full.geo,full.material,simple.geo,simple.material])r.dispose();
    }
  };
}
