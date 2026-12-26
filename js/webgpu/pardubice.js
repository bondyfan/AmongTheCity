import { forecourt } from '../pardubice-square.js';

// The forecourt shares the existing linear surface arrays, window views
// and light buffers. No new texture, draw or screen pass.
export const pernerMaterials = /* wgsl */ `
fn pernerYard(site:vec3f) -> bool {
  return all(abs(site-vec3f(28.5,221.,-105.))<vec3f(46.,4.,16.));
}
fn pernerStone(p:vec3f,n:vec3f,tint:vec3f,finish:f32,dx:vec2f,dy:vec2f) -> Ground {
  let world=p.xz+frame.eye.xz;
  let u=normalize(vec2f(-1.,-${forecourt.tilt}));
  let axes=mat2x2f(u,vec2f(-u.y,u.x));
  let local=(world-vec2f(${forecourt.x},${forecourt.z}))*axes;
  let fw=max(vec2f(.0005),abs(dx*axes)+abs(dy*axes));
  let pixel=max(fw.x,fw.y);
  let bay=vec2f(${forecourt.across},${forecourt.depth});
  let at=fract(local/bay)*bay;
  let inset=finish>.375;

  // Saw cuts stop at the paired inlays. Fit whole courses in the main
  // rectangle and lay the shorter returns in the direction of their strip.
  let pitch=(bay-.64)/vec2f(9.,13.);
  var cell=(at-.64)/pitch;
  var size=pitch;
  if (inset) {
    let cross=finish>.625;
    let run=select(at,at.yx,cross);
    let span=select(bay.y,bay.x,cross);
    let second=run.x>.37;
    let side=select(.26,.16,second);
    size=vec2f(side,span/10.);
    cell=vec2f(run.x-select(0.,.48,second),run.y)/size;
    size=select(size,size.yx,cross);
    cell=select(cell,cell.yx,cross);
  } else {
    cell.x+=fract(floor(cell.y)*.5);
  }
  let edge=fract(cell)-.5;
  let gap=(.5-abs(edge))*size;
  let visible=1.-smoothstep(.20,.82,max(fw.x/size.x,fw.y/size.y));
  // Integrate each 5 mm joint across its screen footprint. Only the
  // bevel of a resolved stone is allowed to perturb the specular lobe.
  let seam=vec2f(strip(gap.x,.0026,fw.x),strip(gap.y,.0026,fw.y));
  let grout=max(seam.x,seam.y)*visible;
  let lip=vec2f(strip(gap.x,.008,fw.x),strip(gap.y,.008,fw.y));
  let bevel=sign(edge)*(lip-seam)*visible;
  let seed=floor(cell)+floor(local/bay)*vec2f(17.,23.)+finish*47.;
  let slab=(hash(seed)-.5)*visible;
  let quartz=(hash(seed.yx+31.)-.5)*visible;
  let grain=textureSampleGrad(paving,groundSampler,world*.77,7,dx*.77,dy*.77).g-.5;
  let relief=textureSampleGrad(normals,groundSampler,world*.77,7,dx*.77,dy*.77);
  let crystal=textureSampleGrad(paving,groundSampler,world.yx*1.63,5,dx.yx*1.63,dy.yx*1.63).r-.5;
  let mottling=noise(world*.71)-.5;
  let shade=1.+.22*slab+.16*mottling+1.18*grain+.67*crystal;
  let pigment=select(vec3f(.79,.76,.72),vec3f(1.13,1.14,1.15),inset);
  var c=tint*pigment*(shade+vec3f(.12,.02,-.09)*quartz)*(1.-.49*grout);
  let close=1.-smoothstep(.009,.051,pixel);
  let slope=axes*bevel*.23+(relief.xy-.5)*close*.39;
  let polish=select(.79,.68,inset)+.12*slab-.09*quartz+.13*(relief.w-.75);
  let uncovered=smoothstep(4.85,5.55,local.y);
  let snow=uncovered*smoothstep(.04,.87,frame.weather.x);
  let wet=frame.weather.y*uncovered*(1.-snow);
  c=mix(c*(1.-wet*(.21+.15*mottling)),vec3f(.76,.815,.88)*(.98+grain),snow);
  let rough=mix(mix(polish,.29+.11*slab,wet),.94,max(snow,grout));
  let bump=slope*(1.-.55*wet-.78*snow);
  return Ground(c,normalize(n+vec3f(bump.x,0.,bump.y)),rough);
}

// North wall, steel sash and the five-metre cantilever only. The back
// wall, hotel and platforms retain their own materials.
fn pernerFront(world:vec3f) -> bool {
  let depth=world.z+91.29-.021*(world.x-28.);
  return world.x> -27. && world.x<70. && depth> -5.7 && depth<.22 && abs(world.y-227.)<7.;
}

// Enamel and glazed ceramic reflect the sky and the broad stone
// forecourt. The darker exposed edging has a stronger return.
fn pernerEnamel(tint:vec3f,lit:vec3f,ray:vec3f,sky:vec3f,f0:f32,
                grazing:f32,rough:f32,sun:vec3f,spec:f32) -> vec3f {
  let yard=mix(vec3f(.235,.221,.209),vec3f(.71,.76,.83),frame.weather.x);
  let down=yard*(frame.ambient.rgb+frame.sunlight.rgb*max(0.,frame.sun.y))*.31831;
  let outside=mix(down,sky,smoothstep(-.24,.31,ray.y));
  let coat=(f0+(1.-f0)*grazing)*(1.-.74*rough);
  return mix(tint*lit,outside,coat)+sun*spec*coat;
}

// One continuous concourse behind the glass. The existing reflection
// pass supplies actual moving silhouettes.
fn pernerGlass(p:vec3f,n:vec3f,eye:vec3f,pane:vec2f,detail:f32,
               tint:vec3f,lit:vec3f,sun:vec3f) -> vec3f {
  let tangent=vec3f(-n.z,0.,n.x);
  let bend=sin(pane*6.283185)*detail;
  let normal=normalize(n+.003*(bend.x*tangent+vec3f(0.,bend.y,0.)));
  let ray=reflect(-eye,normal);
  let grazing=pow(1.-saturate(dot(eye,normal)),5.);
  let sky=mix(frame.haze.rgb,frame.zenith.rgb,smoothstep(.0,.68,ray.y));
  let city=reflectedWindow(p,n,bend*.41,ray,sky,86.);
  let edge=min(pane,1.-pane);
  let seal=detail*(1.-smoothstep(.015,.083,min(edge.x,edge.y)));
  let light=mix(frame.bounce.rgb,frame.ambient.rgb,.68);
  let through=tint*(lit*.54+light*.62);
  let film=.19+.66*grazing+.025*frame.weather.y;
  let reflection=city*vec3f(.88,.96,1.);
  let glint=pow(saturate(dot(ray,frame.sun.xyz)),540.);
  return (mix(through,reflection,film)+sun*glint*.43)*(1.-.31*seal);
}
`;

// Both 3.6 m service lanes (+1.2 m shoulders) carry wear in uv.y,
// including a change from .22 in the turn. Use the lane coordinate from
// meshes.js to distinguish these decks from kerbs with the same UV range.
export const pernerStreet = /* wgsl */ `
    var streetUV=v.uv;
    var pernerLane=false;
    if ((layer==7 || layer==1) && n.y>.68) {
      let site=v.position+frame.eye.xyz;
      let at=site.xz;
      if (at.x> -55.8 && at.x<111. && at.y> -136.-.33*max(0.,at.x-84.) &&
          at.y< -121. && abs(site.y-221.)<4.) {
        let bank=layer==1 && abs(n.y-.835)<.015 && abs(n.z)>.42 && v.uv.y==0.;
        let laneU=.28125+(v.params.w-.5)*(4.8/3.6/16.);
        // UV uses the pixel centre, params the covered MSAA centroid.
        // Include that footprint on shared diagonals as well as UV rounding.
        let deck=layer==7 && abs(v.uv.x-laneU)<.0001+pixel.x && n.y>.98;
        if (deck || bank) {
          pernerLane=true;
          layer=7;
          streetUV=vec2f(v.uv.x,0.);
          let across=abs(v.params.w-.5)*4.8;
          let along=at.x-7.5;
          let shoulder=smoothstep(2.12,2.38,across);
          let rim=strip(abs(across-2.27),.106,max(.001,stoneWidth.z));
          let cut=strip(abs(fract(along+.5)-.5),.004,max(.001,stoneWidth.x));
          let curb=vec3f(.26,.253,.237)*(1.-.52*cut);
          base=select(mix(base*(1.-.19*shoulder),curb,rim),curb*.7,bank);
          if (item.more.z<0. && distance<42.) {
            let grit=textureSampleGrad(albedo,groundSampler,at*.59,dx*.59,dy*.59);
            base*=1.+.76*(grit.r-.52)*(1.-smoothstep(24.,42.,distance));
          }
        }
      }
    }
`;
