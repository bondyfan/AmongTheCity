export const DOG = 85;
export const dogShader = /* wgsl */ `
const DOG = ${DOG}.;
fn dogTint(v:Vertex, item:Item) -> vec4f {
  return vec4f(v.color.rgb * mix(vec3f(1.),item.color.rgb,v.uv.x),1.);
}

// Keep the patches and the short guard hairs in bind space. Drop the
// fine fibres first and soften the patch boundaries at street distances.
fn dogCoat(v:Varying, pixel:f32, dye:vec3f) -> vec3f {
  let p=v.params.xyz;
  let zone=round(v.params.w);
  let seed=fract(dot(dye,vec3f(7.7,3.8,11.2)));
  let white=vec3f(.88,.81,.70);
  let tan=vec3f(.51,.19,.057);
  let detail=1.-smoothstep(.0008,.0032,pixel);
  let q=vec2f(p.z+.51*p.x,p.y-.41*p.x);
  var fibre=0.;
  if (detail>0.) {
    let flow=q.y+.17*sin(6.*q.x+seed)*q.y;
    fibre=detail*(noise(vec2f(q.x*155.,flow*720.))-.5);
  }
  var coat=v.tint.rgb;
  let edge=.003+min(.025,1.2*pixel);
  let fleck=noise(q*35.+seed)-.5;
  let border=.013*fleck+.006*fibre;
  if (zone==1.) {
    let bib=abs(p.x)+.33*(p.z+.23)+.58*(p.y-.41);
    coat=mix(white,coat,smoothstep(.062-edge,.062+edge,bib+border));
  } else if (zone==2.) {
    let hip=length((p.zy-vec2f(.27,.46))*vec2f(.86,1.05))-.106;
    let saddle=length((p.zy-vec2f(-.125+seed*.09,.542+p.x*.72))*vec2f(.85,1.15))-.097;
    coat=mix(dye,white,smoothstep(-edge,edge,min(hip,saddle)+border));
  } else if (zone==3.) {
    coat=mix(coat,tan,.84*smoothstep(.048,.1,.26-p.y-.35*(p.z+.31)+border));
  } else if (zone==4. || zone==5.) {
    let z=select(-.398,-.371,zone==5.);
    let stripe=abs(p.x+.003*seed)+border-.016-.011*seed-.32*max(0.,.622-p.y);
    let blaze=max(stripe,p.z-z+.032+border);
    coat=mix(white,coat,smoothstep(-edge,edge,blaze));
  } else if (zone==6. || zone==7.) {
    let line=p.y-.413+.33*(p.z+.546)+border;
    coat=mix(tan,dye,smoothstep(-.017,.009,line));
  }
  return coat*(1.+.27*fibre+.065*fleck);
}
`;
