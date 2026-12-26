import { PlaneGeometry, Vector3, Matrix4 } from 'three';
import { geometryBuffers } from './geometry.js';
import { DOOR_L1 } from '../airliner-layout.js';

// Paint is anchored to the model. Reuse the per-triangle finish from
// airliner-finish.js so the moving flaps, glass and gear keep their batch.
export const airframeShader = /* wgsl */ `
fn pinstripe(s:f32,halfWidth:f32,pixel:f32) -> f32 {
  let fw=max(.0001,pixel);
  return (1.-smoothstep(max(0.,halfWidth-.5*fw),halfWidth+.5*fw,abs(s)))*min(1.,2.*halfWidth/fw);
}
fn airDoor(p:vec2f,extent:vec2f,r:f32) -> f32 {
  let d=abs(p)-extent+r;
  return length(max(d,vec2f(0.)))+min(max(d.x,d.y),0.)-r;
}
fn airlinePaint(base:vec3f,local:vec4f,fw:vec3f) -> vec3f {
  let coat=round(local.w);
  var col=base;
  let navy=vec3f(.006,.026,.088);
  let jade=vec3f(.008,.44,.49);
  if (coat==6.) {
    let d=local.z+2.;
    col=mix(col,navy,pinstripe(d+1.822,.047,fw.z));
    col=mix(col,jade,pinstripe(d+1.69,.09,fw.z));
    let seam=min(abs(d+1.),abs(d-.63));
    col*=1.-.52*pinstripe(seam,.013,fw.z)-.27*pinstripe(seam-.04,.006,fw.z);
    return col*(1.-.34*smoothstep(2.26,2.55,local.y));
  }
  if (coat<4.) { return col; }
  let z=local.z+select(0.,${DOOR_L1.z-DOOR_L1.w/2},coat==5.);
  let trim=smoothstep(-19.75,-17.12,z);
  let h=local.y-3.94+.29*(1.-trim)-.22*smoothstep(12.,17.,z);
  col=mix(col,navy,pinstripe(h-.077*trim,.080*trim,fw.y));
  col=mix(col,jade,pinstripe(h+.067*trim,.068*trim,fw.y));
  col*=1.-.15*(1.-smoothstep(2.15,2.52,local.y));
  let joints=pinstripe(fract((z+.83)*.61)-.5,.006,fw.z*.61);
  col*=1.-.19*joints-.3*pinstripe(z+19.45,.012,fw.z);
  let pos=vec2f(select(z-12.13,z+15.6,z<0.),local.y-4.25);
  let door=airDoor(pos,vec2f(.394,.895),.12);
  let pixel=max(fw.y,fw.z);
  col=mix(col,vec3f(.09,.108,.13),pinstripe(door,.023,pixel));
  col*=1.-.38*pinstripe(door-.036,.012,pixel);
  col=mix(col,vec3f(.022,.055,.091),1.-smoothstep(.064,.094,length(pos-vec2f(0.,.28))));
  col=mix(col,vec3f(.55,.044,.008),pinstripe(airDoor(pos-vec2f(.14,.07),vec2f(.093,.016),.009),.012,pixel));
  if (local.x>0.) {
    let cargo=airDoor(vec2f(abs(z+.48)-8.,local.y-2.37),vec2f(.94,.47),.1);
    col*=1.-.25*pinstripe(cargo,.012,pixel);
  }
  let wing=vec2f((z-1.)*.22,(local.y-2.65)*1.25);
  return col*(1.-.38*(1.-smoothstep(.45,1.3,length(wing))));
}
// A banked wing reflects a different part of the sky than the fuselage.
// Light the trailing edge only when the sun can graze its exposed side.
fn airframeGlint(eye:vec3f,n:vec3f,sun:vec3f,rough:f32,metal:f32) -> vec3f {
  let ray=reflect(-eye,n);
  let fresnel=pow(1.-saturate(dot(eye,n)),4.);
  let sky=mix(frame.haze.rgb,frame.zenith.rgb,smoothstep(.02,.82,ray.y));
  let cloud=skyPhotograph(sky,ray,frame.daylight.w,mix(1.,5.,rough));
  let enamel=(1.-rough)*(1.-rough);
  let sheen=cloud*smoothstep(-.1,.23,ray.y)*(.085+.41*fresnel+.13*metal);
  let grazing=smoothstep(-.22,.19,dot(n,frame.sun.xyz));
  let intoSun=smoothstep(.53,1.,dot(-eye,frame.sun.xyz));
  let rim=intoSun*(.024+.67*fresnel)*grazing;
  let glint=pow(saturate(dot(ray,frame.sun.xyz)),mix(410.,78.,rough));
  return enamel*(sheen+sun*(rim+.86*glint));
}
`;

export const airframeFinish = /* wgsl */ `
  if (kind==83.) {
    let coat=round(v.params.w);
    base=airlinePaint(base,v.params,airPixel);
    rough=.282;
    metal=.012;
    if (coat==1.) { rough=.195; metal=.74; }
    if (coat==2.) { rough=.115; metal=.16; }
    if (coat==3.) { rough=.83; }
  }
`;

const quad=new PlaneGeometry(1,1);
const centre=new Vector3(),span=new Vector3(),transform=new Matrix4();
// Read the aircraft's live lamp colours. A flash exists only for the
// interval chosen by the beacon and strobe clocks in airliner.js.
export function airlinerLights(draws,o,device,cache,stride) {
  const {position,color}=o.geometry.attributes;
  const {camera,instances}=draws,first=draws.count;
  const f=camera.projectionMatrix.elements[5];
  for(let i=0;i<position.count;i++) {
    if (!(color.getX(i)+color.getY(i)+color.getZ(i))) continue;
    centre.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld);
    if (!draws.cameraView.containsPoint(centre)) continue;
    centre.sub(camera.position);
    const size=Math.min(.8,.041*centre.length()/f);
    transform.compose(centre,camera.quaternion,span.setScalar(size));
    const k=draws.count++*stride;
    transform.toArray(instances,k);
    instances.fill(0,k+16,k+stride);
    instances[k+16]=color.getX(i)*2.8;
    instances[k+17]=color.getY(i)*2.8;
    instances[k+18]=color.getZ(i)*2.8;
    instances[k+19]=.83;
    instances[k+27]=instances[k+28]=instances[k+29]=instances[k+35]=1;
  }
  if (draws.count>first) draws.blended.push({
    buffers:geometryBuffers(device,cache.get(quad),quad),material:o.material,
    start:0,size:6,kind:1,first,count:draws.count-first,order:o.renderOrder,distance:Infinity,
  });
}
