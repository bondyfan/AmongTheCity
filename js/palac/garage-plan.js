import { BASE,H,C,S,worldAt,local } from './plan.js';

// Metres in the same frame as the directory. The north service roads merge
// at v=203 on the street map. Continue both lanes under the cinema instead.
export const parking=[[30,0,174,55],[110,55,174,146]];
export const garage=(u,v)=>parking.some(([a,b,c,d])=>u>=a&&u<=c&&v>=b&&v<=d);
export const bottom=BASE-H, threshold=196, mouth=238, toe=176, end=146;
export const halfWidth=4.95;
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
export const axis=v=>131.4-3.3*smooth((v-threshold)/(mouth-threshold));
// Each lane is draped independently in the city mesh. The outbound road is
// about half a metre higher. Blend the crossfall out before the portal.
export function grade(v,street,u=axis(v)){
  const across=Math.max(0,Math.min(1,(u-axis(v)+1)/2));
  return bottom+(street.in-bottom)*smooth((v-toe)/(mouth-toe))
    +(street.out-street.in)*across*smooth((v-threshold)/(mouth-threshold));
}
export function streetLevels(sample) {
  const at=(u,v)=>{const p=worldAt(u,v);return sample(p.x,p.z);};
  return {in:at(axis(mouth)-2.6,mouth+.1),out:at(axis(mouth)+2.6,mouth+.1),
    before:at(132,275),left:at(131.5,281.25),right:at(135.5,281.25)};
}
// The two mapped carriageways meet 32 cm apart vertically at the outgoing
// zebra crossing. Bring this lane up to the crossfall of the riverside road.
export function apron(u,v,street){
  if(u<129.8||u>136||v<275||v>281.25||!street)return;
  const lip=street.left+(street.right-street.left)*smooth((u-132)/2.4);
  return street.before+(lip-street.before)*smooth((v-275)/5.1);
}
export const inRamp=(u,v,pad=0)=>v>=end-1e-6&&v<=mouth+1e-6&&Math.abs(u-axis(v))<=halfWidth+pad;

// The passage shader's second axis points south. Cut only the open trench.
// The roof of the tunnel is below the terrain and above the driving camera.
const span={u0:-8,u1:7,v0:-21,v1:21};
export function garageCut(){
  return {...worldAt(130,217),name:'palac-ramp',c:C,s:-S,under:span,
    flights:[{span}],materials:new WeakMap(),ceiling:{value:BASE+2}};
}

// Grass grows on the uncut survey, including just behind the portal sign.
// Cover the shoulders and one metre of overlap under the header.
export function rampPaving() {
  const entrance={...worldAt(130+(span.u0+span.u1)/2,threshold-1),nx:-S,nz:-C,w:span.u1-span.u0};
  const end=mouth-threshold+1;
  return {plan:{entrance,approach:[{start:end+.35,end}]}};
}

export function driveY(x,z,near,street) {
  if(x<775||x>968||z< -790||z> -478)return;
  const {u,v}=local(x,z);
  if(v>mouth+1)return apron(u,v,street);
  const below=near>bottom-1&&near<BASE-2;
  if(inRamp(u,v)&&(v>threshold||below))return grade(v,street,u);
  if(below&&garage(u,v))return bottom;
}

// The approach walls must also stop a vehicle coming from outside the cut.
export function approachContact(x,z) {
  if(x<830||x>922||z< -810||z> -696)return false;
  const {u,v}=local(x,z);
  return v>threshold&&v<mouth+1&&inRamp(u,Math.min(v,mouth),1)||
    v>273&&v<291&&u>113&&u<181||v>241&&v<245&&u>121&&u<124;
}

// The northern mouth stays open to the sky. A ground-level query in the
// footprint of the cinema must never acquire a basement camera or wheels.
export function garageCamera(x,z,y) {
  if(x<775||x>968||z< -765||z> -478)return 0;
  const {u,v}=local(x,z);
  if(y<BASE-2&&(garage(u,v)||inRamp(u,v,1)) ||
     v>threshold&&v<mouth+6&&Math.abs(u-axis(v))<halfWidth+.5&&y<BASE+.3) {
    // Ease in on the open section, with the full low boom well before
    // either the car or its trailing camera reaches the roof.
    return smooth((mouth+6-v)/24);
  }
  return 0;
}
export const garageView=(x,z,y)=>garageCamera(x,z,y)>0;
