import * as THREE from 'three';
import { dimmer } from '../indoor-light/core.js';
import { fittings } from '../indoor-light/retail.js';

export const vehicleContacts=/* glsl */ `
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
`;

export function trackDisplays(rec,cars) {
  const contacts=rec.fx?.mats?.floorMat?.userData.contacts;
  if (!contacts) return;
  while (contacts.length<cars.length) contacts.push(new THREE.Vector4());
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
  const vec3 dealerWhite=vec3(1.,.927,.813);
  uniform vec4 dealerGate, dealerAxes, dealerRoom;
  void showroomBounce(vec3 pos,vec3 ray,vec3 base,float gloss,float glass,float night,
      inout vec3 indirect,inout vec3 coat,inout vec3 diffuseGlow) {
    vec3 delta=pos-dealerGate.xyz;
    vec2 p=vec2(dot(delta.xz,dealerAxes.xy),dot(delta.xz,dealerAxes.zw));
    float edge=min(min(p.x-dealerRoom.x,dealerRoom.y-p.x),min(-p.y,dealerRoom.w+p.y));
    if (edge<=0.||delta.y<-.05||delta.y>dealerRoom.z) return;
    float k=smoothstep(.0,1.3,edge)*dealerGate.w;
    float exposure=pow(${dimmer(1).toFixed(7)},night);
    vec2 dir=vec2(dot(ray.xz,dealerAxes.xy),dot(ray.xz,dealerAxes.zw));
    vec2 ceiling=p+dir*((dealerRoom.z-delta.y)/max(.03,ray.y));
    float range=min(min(ceiling.x-dealerRoom.x,dealerRoom.y-ceiling.x),
                    min(-ceiling.y,dealerRoom.w+ceiling.y));
    float inside=smoothstep(.0,.8,range)*smoothstep(.0,.16,ray.y);
    vec2 lamp=indoorLamp(ceiling,.095+.16*(1.-gloss));
    float light=dot(lamp,vec2(2.4,3.1))+.18*indoorPool(ceiling);
    float facing=clamp(.37+.63*dir.y,.0,1.);
    float bay=abs(fract((p.x-dir.x*p.y/max(.1,dir.y))/1.85)-.5);
    float frame=smoothstep(.008,.051,bay);
    float glassWall=smoothstep(-.06,.12,ray.y)*(1.-inside)*(.19+.81*frame);
    vec3 room=dealerWhite*(.097+inside*(.12+light));
    room+=vec3(.69,.85,1.)*glassWall*(.14+.62*facing*(1.-night));
    indirect=mix(indirect,room*exposure*mix(.86,1.78,glass),k);
    coat=mix(coat,room*exposure*1.12,k);
    float upward=smoothstep(-.52,.38,ray.y);
    float bounce=(.27+.54*upward+.34*indoorPool(p))*mix(.32,1.,smoothstep(.06,.68,delta.y));
    diffuseGlow+=base*dealerWhite*exposure*k*bounce;
  }
`;
