import { bedRanges } from '../forest-detail.js';

// The instance origin already includes the local grade. Recede towards it
// in the colour and shadow passes together. Dead wood stays rigid.
export const bedVertex=/* wgsl */ `
  if (item.surface.w>=30. && item.surface.w<=34.) {
    let relative=item.model[3].xyz-select(vec3f(0.),frame.shift.xyz,item.flags.y<0.);
    let root=relative+frame.eye.xyz;
    let bedKind=item.surface.w;
    let leafy=select(${bedRanges[30]}.,${bedRanges[31]}.,bedKind==31.);
    let debris=select(${bedRanges[33]}.,${bedRanges[34]}.,bedKind==34.);
    let limit=select(leafy,select(${bedRanges[32]}.,debris,bedKind>32.),bedKind>31.);
    let reach=max(1.,min(-frame.wood.z,limit));
    if (bedKind<32.) {
      let phase=frame.ground.z*1.72+dot(root.xz,vec2f(.71,.34));
      let sway=(.029*sin(phase)+.014*sin(phase*1.73+root.x))*p.y*p.y*frame.wind.y;
      p+=vec3f(sway,0.,sway*.46);
    }
    p*=1.-smoothstep(.68*reach,reach,length(relative));
  }
`;

// Use the ordinary canopy, sun shadows and bounce probes. Backlit leaves
// share the crown transmission model without borrowing its atlas.
export const bedSurface=/* wgsl */ `
  if (kind==30. || kind==31.) {
    let red=smoothstep(.03,.41,base.g-base.r*.6);
    let pigment=mix(vec3f(1.+.14*frame.season.y,1.,1.),vec3f(1.95,.68,.39),frame.season.z);
    base*=mix(vec3f(1.),pigment,red)*(1.-.19*frame.weather.y);
    if (distance<9. && v.uv.x>.001) {
      let rib=abs(v.uv.y);
      let vein=abs(fract(v.uv.x*7.-rib*1.36)-.5);
      let clear=1.-smoothstep(.028,.16,pixel.x);
      let groove=.23*(1.-smoothstep(.018,.09,rib))+.14*(1.-smoothstep(.02,.13,vein));
      base*=1.+clear*(groove+.16*noise(w*237.)-.14);
    }
    transmission=.78*red;
    shell=vec2f(.74,.67);
    rough=.83;
  }
  if (kind>=32. && kind<=35.) {
    let q=w+v.position.y*vec2f(.37,-.61);
    let grain=noise(q*87.);
    let loam=noise(q*8.);
    let micro=1.-smoothstep(.01,.056,footprint);
    if (kind==32.) {
      let bark=noise(v.uv*vec2f(89.,7.)+.32*loam);
      let rind=noise(v.uv*vec2f(227.,16.)+grain*.42);
      let felt=smoothstep(.53,.73,loam*.66+grain*.18+.29*n.y);
      base=mix(base,vec3f(.061,.108,.023),felt*.69);
      base*=mix(.68+.39*loam,.19+.61*bark+.53*rind+.42*grain,micro);
    } else if (kind==35.) {
      let fissure=noise(vec2f(q.x+q.y,v.position.y+q.x*.26)*19.);
      let moss=smoothstep(.52,.77,.34*loam+.25*grain+.23*fissure+.23*n.y);
      base=mix(base*.75,vec3f(.074,.109,.029),moss);
      base*=.43+.75*loam+.25*micro*(grain+fissure);
    } else {
      base*=.63+.48*loam+.8*micro*(grain-.38);
    }
    base*=1.-.27*frame.weather.y;
    let snow=frame.weather.x*smoothstep(.09,.82,n.y+.29*(loam-.5));
    base=mix(base,vec3f(.71,.78,.85)*(.86+.21*grain),snow);
    rough=.91-.13*frame.weather.y;
  }
`;

// Keep the slow moisture field in step with forest-habitat.js. Use absolute
// metres for that field and wrapped UVs for the fine, filtered litter.
export const bedSoil=/* wgsl */ `
  if (frame.wood.z<0.) {
    let loc=p.xz+frame.eye.xz;
    let damp=.47+.21*sin(.164*loc.x+.093*loc.y)+.17*sin(.237*loc.y-.058*loc.x)
      +.11*sin(.41*loc.x-.36*loc.y);
    let cover=smoothstep(.31,.69,.76*damp+.24*bank+.32*(soil-.5));
    let wet=clamp(cover*.55+frame.weather.y*.65,0.,1.);
    let fleck=noise(w*7.7);
    let cushion=smoothstep(.35,.68,.39*moss+.41*cover+.20*fleck-.18*fall);
    let humus=mix(vec3f(.103,.061,.034),vec3f(.255,.125,.043),pigment);
    let green=mix(vec3f(.039,.071,.016),vec3f(.14,.164,.037),.56*fleck+.44*bank);
    bed=mix(humus,green,cushion)*(.78+.36*soil+.18*fleck)*(1.-.34*wet);
    speck=mix(.28+3.03*leaf.r,.65+1.39*b.r,cushion);
    rough=.91-.32*wet+.08*cushion;
  }
`;
