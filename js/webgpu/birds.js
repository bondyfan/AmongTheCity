import { Sphere } from 'three';
import { birdClock } from '../birdmodel.js';
import { ROOT_X, ROOT_Y, ROOT_Z } from '../birdfeathers.js';

// No texture on this material. Reuse its transform for iFlap and its
// two shear coefficients for the signed species and the shared peck clock.
export const BIRD = 26;
export function birdInstance(out, k, a, i) {
  out[k+27] = BIRD;
  for (let j=0; j<4; j++) out[k+28+j] = a.iFlap.array[i*4+j];
  out[k+36] = a.iKind.getX(i);
  out[k+37] = birdClock.value;
}

// One dynamic draw for all live rows. Test the whole swept wing about the
// feet, including the reflected views. The pool's resting bounds go stale.
const bounds = new Sphere();
export function collectBirds(scene, draw, o, eye, indirect) {
  const rows = o.instanceMatrix.array, scale = o.matrixWorld.getMaxScaleOnAxis();
  for (let i=0; i<draw.count; i++) {
    const k = i*16;
    bounds.center.fromArray(rows,k+12).applyMatrix4(o.matrixWorld);
    // The local wingtip is at most .31 m from the shoulder (.14 m
    // from the feet). Allow the largest axis of the species transform.
    const s = Math.max(0,
      rows[k]**2 + rows[k+1]**2 + rows[k+2]**2,
      rows[k+4]**2 + rows[k+5]**2 + rows[k+6]**2);
    if (!s) continue;
    bounds.radius = .52 * Math.sqrt(s) * scale;
    if (!scene.cameraView.intersectsSphere(bounds) && !scene.windows.sphereMask(bounds) &&
        !(indirect && scene.grid.bounds.intersectsSphere(bounds))) continue;
    scene.instance(o,o.geometry,draw.material,i,eye);
  }
  draw.count = scene.count - draw.first;
  draw.kind = BIRD;
}

// Same local frame, beat and markings as birdmodel.js. Keep the undeformed
// point for the feather pattern so that the bars travel with the wing.
export const birdShader = /* wgsl */ `
const BIRD = ${BIRD}.;
fn birdPoint(v:Vertex, item:Item) -> vec3f {
  let side=v.paint.x;
  let span=v.paint.y;
  let zone=v.position.w;
  let flap=item.uv;
  let species=item.more.x;
  let k=abs(species);
  var spread=flap.y;
  var p=v.position.xyz;
  if (zone==0. || zone==3. || zone>=8.) {
    let ahead=select(1.,smoothstep(.124,.178,p.y),zone==0.);
    let reach=ahead*max(select(0.,.76,species<0.),spread);
    p.y-=.038*reach;
    p.z-=.04*reach;
  }
  if (zone==4.) {
    let tucked=select(smoothstep(0.,.5,spread),1.,species<0.);
    p.y+=max(0.,.073-p.y)*tucked;
    p.z+=.029*tucked;
  }
  if (zone==3. && p.z< -.12 && k>=5.) { p.y-=.012; }
  if (zone==7.) {
    p.x*=.86+.58*spread;
    if (k==5.) { p.z+=max(0.,p.z-.07)*.23; }
  }
  if (side!=0.) {
    if (species<0. && side<0.) { spread*=.42; }
    let root=vec3f(side*${ROOT_X},${ROOT_Y},${ROOT_Z});
    var rel=p-root;
    if (k>=5.) { rel.z*=1.21; }
    if (k==4.) { rel.z+=span*span*.036; }
    let fold=vec3f(side*(.012+.021*sin(span*3.14)-.019*span),
                   .008-.076*span-.47*rel.z, -.016+.157*span+.24*rel.z);
    rel=mix(fold,rel,spread);
    let beat=(flap.z*sin(flap.x-span*.9)+.10)*spread*(.55+.75*span);
    let c=cos(beat);
    let s=sin(beat)*side;
    p=root+vec3f(rel.x*c-rel.y*s,rel.x*s+rel.y*c,rel.z);
  }
  if (species>0. && spread==0. && flap.z>.5) {
    let t=fract(item.more.y*.23+flap.w);
    if (t<.16) {
      let a=sin(t*39.27);
      let c=cos(a*a*.72);
      let s=sin(a*a*.72);
      p=vec3f(p.x,p.y*c+p.z*s,p.z*c-p.y*s);
    }
  }
  return p;
}
fn birdTint(v:Vertex, item:Item) -> vec3f {
  let k=abs(item.more.x);
  let zone=v.position.w;
  let p=v.position.xyz;
  var rgb=v.color.rgb*item.color.rgb;
  if (zone==0.) {
    let underside=1.-smoothstep(.065,.135,p.y+p.z*.42);
    if (k==5.) { rgb=mix(rgb,vec3f(.71,.64,.52),underside); }
    if (k==2.) { rgb=mix(rgb,vec3f(.43,.32,.2),underside); }
    let head=smoothstep(.16,.19,p.y);
    let collar=smoothstep(.12,.17,p.y-p.z*.09)*(1.-head);
    if (k==1.) {
      rgb*=mix(vec3f(1.),vec3f(.31,.78,.62),collar)*(1.+underside*.36)*(1.-head*.38);
    }
    if (k==2. || k==5.) { rgb*=1.+.62*collar-.55*head; }
    if (k==6.) { rgb*=vec3f(1.)+(collar+head)*vec3f(1.4,.97,.48); }
  } else if (zone==3. || zone==4.) {
    if (k>=5. || k==4.) { rgb=v.color.rgb*vec3f(.93,.42,.055); }
    else if (k==1. && zone==4.) { rgb=v.color.rgb*vec3f(.49,.12,.08); }
    else { rgb*=.32; }
    if (k>=5. && p.z< -.12) { rgb=vec3f(.018,.014,.013); }
  } else if (zone==6.) {
    if (k==4.) { rgb*=select(.72,.05,v.paint.y>.7); }
    if (k==5.) { rgb*=vec3f(.83,.94,1.15); }
  } else if (zone==7. && k==6.) { rgb=v.color.rgb*vec3f(1.,.96,.89); }
  else if (zone==8.) { rgb=select(vec3f(.88,.34,.05),vec3f(.012),item.more.x<0. || k==3.); }
  else if (zone==9.) { rgb=vec3f(.006); }
  return rgb;
}
fn birdPlumage(v:Varying, k:f32, pixel:vec2f) -> vec3f {
  let p=v.params.xyz;
  let zone=v.params.w;
  var rgb=v.tint.rgb;
  if (k==5. && zone<.5) {
    if (p.y+p.z*.42<.10) {
      let cover=smoothstep(.27,.44,abs(fract(v.uv.x)-.5));
      rgb*=1.-.67*cover*(1.-smoothstep(.15,.55,pixel.x));
    }
    if (p.y>.18) {
      let brow=abs(p.y-.199+p.z*.083);
      rgb=mix(rgb,vec3f(.85,.78,.62),1.-smoothstep(.002,.004,brow));
    }
  }
  if (abs(zone-6.)<.1) {
    let along=abs(p.x)-p.z*.16;
    let feather=abs(fract(v.uv.y)-.5);
    let grain=abs(fract((p.z+.024*feather*feather)*48.)-.5);
    let layered=smoothstep(.34,.48,grain)+.4*smoothstep(.35,.5,feather);
    rgb*=1.09-.29*layered*(1.-smoothstep(.11,.5,pixel.y));
    if (along<.21) { rgb*=1.+.24*smoothstep(.04,.21,along); }
    if (k==1.) {
      let u=abs(p.x)-p.z*.35;
      rgb*=.25+.75*smoothstep(.005,.011,min(abs(u-.144),abs(u-.19)));
    }
  }
  if (k==5. && zone>5.5 && zone<7.5) {
    let u=select(p.z*32.,abs(p.x)*17.-p.z*4.,zone<6.5);
    rgb*=.59+.41*smoothstep(.08,.26,abs(fract(u)-.5));
  }
  return rgb;
}
`;
