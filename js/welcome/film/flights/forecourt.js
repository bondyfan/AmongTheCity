import { ease, mix, point } from './paths.js';

// Positions and velocities share the same seconds at every knot.
function track(keys,t) {
  let k=1;
  while (k<keys.length-1 && t>keys[k][0]) k++;
  const [a,p,v]=keys[k-1], [b,q,w]=keys[k];
  const d=b-a, u=(t-a)/d;
  return p.map((x,i)=>mix(x,q[i],u*u*(3-2*u))+d*u*(1-u)*((1-u)*v[i]-u*w[i]));
}
function angles(view) {
  const d=point(view.target).sub(point(view.eye));
  return [Math.atan2(d.x,d.z),Math.atan2(d.y,Math.hypot(d.x,d.z)),view.fov];
}
function view(eye,[pan,pitch,fov]) {
  const [x,y,z]=eye;
  return {eye,target:[x+Math.sin(pan),y+Math.tan(pitch),z+Math.cos(pan)],fov};
}

// Look out through the island's open footway, then pick up the first crane.
// Cross the bus lanes above the traffic and pass below the cantilever.
export function island(u,to,ground) {
  if (!to || u>=1) return to;
  const [x,y,z]=to.eye, floor=ground(x,z);
  const t=u*2.55;
  const eye=track([
    [0,[10.7,floor+5.25,-122.1],[4,-1.7,-12]],
    [.66,[14.1,floor+3.46,-132.9],[5,-2.14,-17.4]],
    [1.04,[15.78,floor+2.86,-139.2],[2.5,-.35,-16.3]],
    [1.66,[16.74,floor+3.42,-149],[.85,-.56,-13.7]],
    [2.55,to.eye,[.037,0,-1.36]]
  ],t);
  const a=angles(to);
  if(a[0]<0) a[0]+=2*Math.PI;
  const k=ease(u,.18,1);
  return view(eye,[mix(2.84,a[0],k),mix(-.116,a[1],ease(u,.07,1)),mix(61,to.fov,k)]);
}
