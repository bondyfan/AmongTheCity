import * as THREE from 'three';

// Palác has three fixed storeys. Here the floor outline varies per building.
// Trace rays in the actual store frame, measured from the centre of its gate.
// The same pattern lights the soffit, polished stone and the vehicle paint.
const fittings = /* glsl */ `
  const vec3 dealerWhite=vec3(1.,.927,.813);
  vec2 dealerCell(vec2 p) { return abs(mod(p+vec2(2.2,0.),vec2(4.4,3.8))-vec2(2.2,1.9)); }
  vec2 dealerLamp(vec2 p,float blur) {
    vec2 d=dealerCell(p);
    float slot=abs(d.x-1.24);
    float strip=(1.-smoothstep(.049,.073+blur,slot))*(1.-smoothstep(1.29,1.33+blur,d.y));
    float spot=1.-smoothstep(.056,.067+blur,length(vec2(d.x,d.y-.93)));
    return vec2(strip,spot);
  }
  float dealerPool(vec2 p) {
    vec2 d=dealerCell(p);
    d.x-=1.24;
    d.y=max(0.,d.y-1.1);
    return exp(-1.26*dot(d,d));
  }
`;

const stone = /* glsl */ `
  // The actual car pose, updated by ShowShop. The softer outer lobe
  // extinguishes the reflection of the ceiling near the rocker panels.
  uniform vec4 dealerCars[5];
  float contact(vec2 p,vec3 ray) {
    float result=0.;
    for (int i=0;i<5;i++) {
      vec4 c=dealerCars[i];
      vec2 d=p-c.xy;
      if (dot(d,d)>18.) continue;
      vec2 right=vec2(-c.w,c.z);
      vec2 uv=vec2(dot(d,right),dot(d,c.zw));
      vec2 q=abs(uv)-vec2(.66,1.83);
      float r=length(max(q,0.));
      vec2 dv=vec2(dot(ray.xz,right),dot(ray.xz,c.zw));
      vec2 hit=abs(uv+dv*.53)-vec2(.81,2.1);
      float hood=length(max(hit,0.));
      result=max(result,.43*exp(-4.3*r*r)+.11*exp(-2.6*hood*hood));
    }
    return result;
  }
  float hashStone(vec2 p) {
    vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  float grains(vec2 p) {
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hashStone(i),hashStone(i+vec2(1,0)),f.x),
               mix(hashStone(i+vec2(0,1)),hashStone(i+1.),f.x),f.y);
  }
  vec3 finish(vec2 p,float day,float edge) {
    vec2 q=p/vec2(1.2,.9);
    vec2 aa=max(vec2(.0001),fwidth(q));
    vec2 gap=1.-smoothstep(vec2(.0008),.0025+aa,abs(fract(q)-.5));
    float joint=max(gap.x,gap.y)*(1.-smoothstep(.02,.16,max(aa.x,aa.y)));
    float tile=hashStone(floor(q+.5));
    float cloud=grains(p*3.+tile*12.);
    float stone=.856+.084*tile+.078*cloud+.048*grains(p*27.+cloud);
    vec3 base=vec3(.365,.347,.318)*stone*(1.-.33*joint);
    float light=dealerPool(p);
    float windowGlow=exp(-abs(p.y)*.19);
    vec3 ambient=dealerWhite*(.37+.39*light+.16*exp(-abs(p.y+6.)*.29));
    ambient+=vec3(.83,.924,1.)*day*(.16+.58*windowGlow);
    vec3 ray=normalize(dealerEye);
    vec2 arrival=p+ray.xz*(dealerBounds.z/max(.035,-ray.y));
    float blur=.18+.24*abs(ray.y)+.1*cloud;
    vec2 lamp=dealerLamp(arrival,blur);
    float interior=smoothstep(.15,1.2,min(min(arrival.x-dealerBounds.x,dealerBounds.y-arrival.x),
                           min(-arrival.y,arrival.y+dealerBounds.w)));
    float visibility=smoothstep(.035,.31,-ray.y);
    vec3 sheen=dealerWhite*interior*visibility*(.093*lamp.x+.046*lamp.y+.032*dealerPool(arrival));
    sheen+=vec3(.54,.65,.76)*(.55+.45*day)*(1.-interior)*.14;
    return (base*ambient+sheen*(.91-.36*joint))*(1.-.65*edge)*(1.-contact(p,ray));
  }
`;

const soffit = /* glsl */ `
  vec3 finish(vec2 p,float day,float edge) {
    vec2 d=dealerCell(p);
    vec2 aa=max(fwidth(p),vec2(.0001));
    float blur=min(.18,max(aa.x,aa.y));
    float slot=abs(d.x-1.24);
    float trim=(1.-smoothstep(.078,.092+aa.x,slot))*(1.-smoothstep(1.35,1.38+aa.y,d.y));
    float housing=1.-smoothstep(.084,.115+blur,length(vec2(d.x,d.y-.93)));
    float rail=.68*(1.-smoothstep(.024,.037+aa.x,2.2-d.x));
    vec2 seams=1.-smoothstep(vec2(.001),.003+aa,abs(mod(p,vec2(1.1,.95))-vec2(.55,.475)));
    float grid=max(seams.x,seams.y)*(1.-smoothstep(.014,.07,blur));
    float plaster=(.39+.054*day+.064*dealerPool(p))*(1.-.25*grid);
    vec2 lamp=dealerLamp(p,blur);
    vec3 panel=vec3(1.,.975,.925)*plaster*(1.-.6*edge)*(1.-.91*max(max(trim,rail),housing));
    float power=1.-.86*smoothstep(.034,.23,blur);
    return panel+dealerWhite*((3.3*lamp.x+5.*lamp.y)*power+.11*exp(-slot*7.));
  }
`;

const wall = /* glsl */ `
  vec3 finish(vec2 p,float day,float edge) {
    float h=dealerPoint.y;
    float skirt=smoothstep(.1,.11,h);
    float pool=.5+.5*cos(p.x*2.85+p.y*2.85);
    vec3 wall=vec3(.69,.66,.61)*(.36+.24*day+.33*pool*exp(-abs(2.7-h)*.68));
    return mix(vec3(.067),wall,skirt)*(1.-.44*exp(-2.*h));
  }
`;

// One uniform set per building. All dealers can share the same three programs.
// Exposure is the game's shop dimmer, including the night transition.
export function showroomSurfaces(site,height,exposure) {
  const [u,v]=site.local(site.door.x,site.door.z);
  const ground=site.floor+.03;
  const uniforms={
    dealerOrigin:{value:new THREE.Vector3(u,ground,v)},
    dealerBounds:{value:new THREE.Vector4(-site.hu-u,site.hu-u,height-ground,v+site.hv)},
    dealerExposure:exposure,
    dealerCars:{value:Array.from({length:5},()=>new THREE.Vector4(10000,10000,0,1))},
  };
  function material(type,finish) {
    const m=new THREE.MeshBasicMaterial();
    m.customProgramCacheKey=()=> 'showroom-'+type;
    m.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms);
      const points='varying vec3 dealerPoint; varying vec3 dealerEye;\n';
      shader.vertexShader=points+'uniform vec3 dealerOrigin;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        dealerPoint=position-dealerOrigin;
        dealerEye=(modelViewMatrix*vec4(position,1.)).xyz*mat3(modelViewMatrix);
      `);
      shader.fragmentShader=points+'uniform vec4 dealerBounds; uniform float dealerExposure;\n'+fittings+finish+
        shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec2 gate=dealerPoint.xz;
          float edge=exp(-max(.0,min(min(gate.x-dealerBounds.x,dealerBounds.y-gate.x),
                                  min(-gate.y,gate.y+dealerBounds.w)))*2.);
          outgoingLight=finish(gate,smoothstep(.34,1.,dealerExposure),edge)*dealerExposure;
          #include <opaque_fragment>
        `);
    };
    return m;
  }
  const floorMat=material('stone',stone);
  floorMat.userData.contacts=uniforms.dealerCars.value;
  return {floorMat,ceilMat:material('ceiling',soffit),wallMat:material('wall',wall)};
}

export function trackDisplays(rec,cars) {
  const contacts=rec.fx?.mats?.floorMat?.userData.contacts;
  if (!contacts) return;
  const {site}=rec;
  for (let i=0;i<contacts.length;i++) {
    const car=cars[i]?.car;
    if (!car || car._show?.gone || car.owned || car.mesh?.visible===false) {
      contacts[i].set(10000,10000,0,1);
      continue;
    }
    const x=car.x-rec.doorX,z=car.z-rec.doorZ;
    const a=-Math.sin(car.heading),b=-Math.cos(car.heading);
    contacts[i].set(x*site.ux+z*site.uz,x*site.nx+z*site.nz,
                    a*site.ux+b*site.uz,a*site.nx+b*site.nz);
  }
}
// A single nearby showroom feeds the shared car shader. Computation is gated
// by distance, the safe inscribed room and the height above its wheel deck.
// This also follows a purchased car as it is driven through the door.
export const dealerUniforms={
  dealerGate:{value:new THREE.Vector4()},
  dealerAxes:{value:new THREE.Vector4()},
  dealerRoom:{value:new THREE.Vector4()},
};

export function dealerFocus(rec,height) {
  const {dealerGate, dealerAxes, dealerRoom}=dealerUniforms;
  if (!rec) { dealerGate.value.w=0; return; }
  const {site,full,doorX,doorZ,base}=rec;
  const {r,D}=full.layout.room;
  const ground=site.floor+.03;
  dealerGate.value.set(doorX,base+ground,doorZ,Math.min(1,Math.max(0,1-rec.dist/40)));
  dealerAxes.value.set(site.ux,site.uz,site.nx,site.nz);
  const gateU=(doorX-site.ox)*site.ux+(doorZ-site.oz)*site.uz;
  dealerRoom.value.set(r.u0-gateU,r.u1-gateU,height-ground,Math.max(0,D));
}

export const paintGLSL=fittings+`
  uniform vec4 dealerGate, dealerAxes, dealerRoom;
  void showroomBounce(vec3 pos,vec3 ray,vec3 base,float gloss,float glass,float night,
      inout vec3 indirect,inout vec3 coat,inout vec3 diffuseGlow) {
    vec3 delta=pos-dealerGate.xyz;
    vec2 p=vec2(dot(delta.xz,dealerAxes.xy),dot(delta.xz,dealerAxes.zw));
    float edge=min(min(p.x-dealerRoom.x,dealerRoom.y-p.x),min(-p.y,dealerRoom.w+p.y));
    if (edge<=0.||delta.y<-.05||delta.y>dealerRoom.z) return;
    float k=smoothstep(.0,1.3,edge)*dealerGate.w;
    float exposure=mix(1.,.345,night);
    vec2 dir=vec2(dot(ray.xz,dealerAxes.xy),dot(ray.xz,dealerAxes.zw));
    vec2 ceiling=p+dir*((dealerRoom.z-delta.y)/max(.03,ray.y));
    float range=min(min(ceiling.x-dealerRoom.x,dealerRoom.y-ceiling.x),
                    min(-ceiling.y,dealerRoom.w+ceiling.y));
    float inside=smoothstep(.0,.8,range)*smoothstep(.0,.16,ray.y);
    vec2 lamp=dealerLamp(ceiling,.095+.16*(1.-gloss));
    float light=dot(lamp,vec2(2.4,3.1))+.18*dealerPool(ceiling);
    float facing=clamp(.37+.63*dir.y,.0,1.);
    float bay=abs(fract((p.x-dir.x*p.y/max(.1,dir.y))/1.85)-.5);
    float frame=smoothstep(.008,.051,bay);
    float glassWall=smoothstep(-.06,.12,ray.y)*(1.-inside)*(.19+.81*frame);
    vec3 room=dealerWhite*(.097+inside*(.12+light));
    room+=vec3(.69,.85,1.)*glassWall*(.14+.62*facing*(1.-night));
    indirect=mix(indirect,room*exposure*mix(.86,1.78,glass),k);
    coat=mix(coat,room*exposure*1.12,k);
    float upward=smoothstep(-.52,.38,ray.y);
    float bounce=(.27+.54*upward+.34*dealerPool(p))*mix(.32,1.,smoothstep(.06,.68,delta.y));
    diffuseGlow+=base*dealerWhite*exposure*k*bounce;
  }
`;
