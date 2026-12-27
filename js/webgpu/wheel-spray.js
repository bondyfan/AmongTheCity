import { PlaneGeometry, Sphere, Vector3 } from 'three';
import { geometryBuffers } from './geometry.js';

// The attribute streams of rain-spray and snow-spray are per instance.
// Keep one static quad, skip the unused capacity and explicitly project
// velocity into the image plane of the current view.
const quad = new PlaneGeometry();
const bounds = new Sphere(), point = bounds.center, velocity = new Vector3();
const SPRAY = 47;

export function collectWheelSpray(draws, o, device, cache, stride) {
  const {geometry:g, material:m} = o;
  const {centre, motion, spread, ground, color, ripple} = g.attributes;
  const camera = draws.camera, eye = camera.position, basis = camera.matrixWorld.elements;
  const first = draws.count, out = draws.instances;
  for (let i=0; i<g.instanceCount; i++) {
    point.fromBufferAttribute(centre,i);
    // Include stretched drops and the outer edge of a puff at the frame edge.
    bounds.radius = motion ? 1.68*Math.abs(motion.getW(i)) : .71*Math.max(spread.getX(i),spread.getY(i));
    if (!draws.cameraView.intersectsSphere(bounds)) continue;
    const k=draws.count++ * stride;
    out.fill(0,k,k+stride);
    let sx=0, sy=1, width, height, mist=0;
    const ring=ripple?.getX(i);
    if (ring) {
      // The crest expands along the contact plane, independent of the view.
      const diameter=motion.getW(i);
      out[k]=diameter;
      out[k+1]=diameter*motion.getX(i);
      out[k+5]=-diameter*motion.getY(i);
      out[k+6]=-diameter;
      out[k+9]=1;
    } else if (motion) {
      const signed = motion.getW(i);
      mist = +(signed<0);
      width = Math.abs(signed);
      velocity.fromBufferAttribute(motion,i);
      const vx=velocity.x, vy=velocity.y, vz=velocity.z;
      const v=vx*basis[8]+vy*basis[9]+vz*basis[10];
      const p=point.applyMatrix4(camera.matrixWorldInverse);
      const x=vx*basis[0]+vy*basis[1]+vz*basis[2]+v*p.x/Math.max(.1,-p.z);
      const y=vx*basis[4]+vy*basis[5]+vz*basis[6]+v*p.y/Math.max(.1,-p.z);
      const speed=Math.hypot(x,y);
      if (speed>.001) { sx=x/speed; sy=y/speed; }
      height=width+Math.min(width*2.2,(.006+.032*mist)*speed);
    } else {
      width=spread.getX(i);
      height=spread.getY(i);
      // Ground clearance and tangent, followed by the car footprint.
      out[k+20]=ground.getX(i);
      out[k+21]=ground.getY(i);
      out[k+22]=ground.getZ(i);
      const {pose, halfSize} = o.userData.wheelSpray;
      out[k+28]=pose.x-eye.x; out[k+29]=pose.y-eye.z;
      out[k+30]=pose.z; out[k+31]=pose.w;
      out[k+36]=halfSize.x; out[k+37]=halfSize.y;
    }
    if (!ring) for (let j=0; j<3; j++) {
      out[k+j]=width*(sy*basis[j]-sx*basis[4+j]);
      out[k+4+j]=height*(sx*basis[j]+sy*basis[4+j]);
      out[k+8+j]=basis[8+j];
    }
    out[k+12]=centre.getX(i)-eye.x;
    out[k+13]=centre.getY(i)-eye.y;
    out[k+14]=centre.getZ(i)-eye.z;
    out[k+15]=1;
    out[k+16]=color.getX(i)*m.color.r;
    out[k+17]=color.getY(i)*m.color.g;
    out[k+18]=color.getZ(i)*m.color.b;
    out[k+19]=color.getW(i);
    out[k+24]=.92;
    out[k+26]=ring ? 3 : motion ? 1+mist : 0;
    out[k+27]=SPRAY;
    out[k+35]=1;
  }
  if (draws.count>first) draws.blended.push({
    buffers:geometryBuffers(device,cache.get(quad),quad),material:m,start:0,size:6,
    first,count:draws.count-first,kind:SPRAY,order:o.renderOrder,distance:0,
  });
}

export const sprayShader = /* wgsl */ `
const WHEEL_SPRAY = ${SPRAY}.;
// A narrow reflection of the sky on the advancing side of a wet drop.
// The powder already has baked scattering in its map.
fn wetDrop(rgb:vec3f,uv:vec2f,mode:f32) -> vec3f {
  let q=uv*2.-1.;
  if (mode<.5) { return rgb; }
  if (mode>1.5) { return rgb*(1.12-.43*q.y); }
  let edge=q-vec2f(-.19,.39);
  let glint=1.-smoothstep(.0,.21,dot(edge,edge));
  return rgb*(.96+.34*q.y)+frame.haze.rgb*(.012+.26*glint);
}
fn sprayOpacity(item:Item,at:vec3f,uv:vec2f) -> f32 {
  if (item.surface.z<.5) {
    let dp=at-item.model[3].xyz;
    let above=item.glow.x+dp.y-dot(item.glow.yz,dp.xz);
    let rel=at.xz-item.uv.xy;
    let right=item.uv.zw;
    let gap=abs(vec2f(dot(rel,right),dot(rel,vec2f(-right.y,right.x))))-item.more.xy;
    return smoothstep(0.,.16,max(gap.x,gap.y))*smoothstep(0.,.085,above);
  }
  let q=uv*2.-1.;
  if (item.surface.z>2.5) {
    let r=length(q);
    let outer=1.-smoothstep(.018,.105,abs(r-.84));
    let inner=1.-smoothstep(.02,.14,abs(r-.58));
    return (outer+.45*inner)*(.23+.77*noise(q*5.7));
  }
  let edge=max(0.,1.-dot(q,q));
  if (item.surface.z<1.5) { return edge; }
  let grain=noise(q*vec2f(18.,7.)+item.model[0].xy*11.);
  return edge*edge*(.1+.92*smoothstep(.16,.88,grain));
}
`;
