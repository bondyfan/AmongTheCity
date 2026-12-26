// Shallow streams have a stationary bed beneath an advecting surface.
// Sample a small neighbourhood of gravel only when it is still resolved.
export const inlandLight = /* wgsl */ `
fn flowingWater(flow:vec3f,bank:vec3f) -> bool {
  return !all(flow.rg>vec2f(.98)) && (bank.z>1.5 || length(flow.rg*2.-1.)>.025);
}

fn brookBed(w:vec2f,normal:vec3f,eye:vec3f,depth:f32,pixel:f32) -> vec3f {
  let under=refract(-eye,normal,.7502);
  let path=depth/max(.5,-under.y);
  let bed=w+under.xz*path;
  let grain=textureSampleLevel(albedo,repeatSampler,bed*.625,clamp(log2(max(pixel*160.,1.)),0.,7.));
  var gravel=vec3f(.09,.073,.048);
  if (pixel<.035 && path<.48) {
    let grid=bed*vec2f(12.,16.)+1.4*(grain.rg-.5);
    let cell=floor(grid);
    let f=fract(grid);
    var best=4.;
    var stone=vec3f(0.);
    for (var y=-1;y<=1;y++) {
      for (var x=-1;x<=1;x++) {
        let b=vec2f(f32(x),f32(y));
        let id=cell+b;
        let key=id-1920.*floor(id/1920.);
        let seed=hash(key);
        let offset=b+.07+.86*vec2f(seed,hash(key+19.))-f;
        let radius=.16+.39*fract(seed*18.);
        let r=dot(offset,offset)/(radius*radius);
        if (r<best) {
          best=r;
          let rock=mix(vec3f(.052,.043,.031),vec3f(.32,.288,.215),fract(seed*61.));
          stone=rock*(.94+dot(offset,vec2f(.65,-.56))-.45*min(1.,r));
        }
      }
    }
    let sand=vec3f(.075,.054,.03)*(.55+grain.a);
    gravel=mix(mix(sand,stone,1.-smoothstep(.42,1.14,best)),gravel,smoothstep(.008,.035,pixel));
  }
  let colour=mix(vec3f(.021,.048,.036),gravel*(.53+.91*grain.a),exp(-path*vec3f(4.,2.8,3.2)));
  return colour*(.58+.42*smoothstep(0.,.11,depth));
}

fn runningWater(p:vec3f,bank:vec3f,eye:vec3f,n:vec3f,body:vec3f,sky:vec3f,
                fresnel:f32,sun:vec3f,h:vec3f,foam:f32,shadow:f32) -> vec4f {
  let day=frame.daylight.w;
  let ray=reflect(-eye,n);
  let above=vec3f(ray.x,abs(ray.y)+.002,ray.z);
  let clouds=skyPhotograph(sky,above,day,2.1);
  let brook=bank.z>1.5;
  let cover=select(clamp(bank.x/255.,0.,1.),0.,brook);
  // The bridge survey shortens the optical shore distance to 34 cm
  // under the arch. A shallow reflected ray can still clear the span.
  // Keep the true stone contact dark and shelter steeper sky rays.
  let escape=cover*(1.-smoothstep(.035,.38,above.y));
  let rim=select(smoothstep(.02,mix(1.8,.31,escape),bank.y*32.),smoothstep(.002,.105,bank.y),brook);
  let facing=clamp(dot(n,eye),0.,1.);
  var source=clouds*vec3f(.86,.88,.79);
  var spec=fresnel*(.20+.80*rim)*(1.-.84*cover+.59*escape);
  var light=.74+.26*shadow;
  var glint=sun*pow(max(0.,dot(h,n)),380.)*.82*(1.-.91*cover);
  if (brook) {
    // At low angles it is mostly a reflection of the trees on the bank.
    let trees=reflectedGrove(p.xz,above);
    let leaves=vec3f(.042,.065,.022)*grassTint()*(.04+day);
    source=mix(clouds*(.19+.57*smoothstep(.04,.66,above.y)),leaves,.93*trees);
    spec=(.062+.41*pow(1.-facing,4.))*(.21+.79*rim);
    light*=.55+.45*underTrees(p);
    glint=min(glint,vec3f(.21))*rim*light;
  }
  var rgb=mix(body*light*(.038+.962*day),source,spec)+glint;
  let foamLight=(.034+.87*day)*(.83+.17*n.y)*(1.-.51*cover)*light;
  rgb=mix(rgb,vec3f(.79,.87,.82)*foamLight,foam);
  // Keep the foam opaque and don't let a missed screen-space ray turn the
  // waterline at a pier or a stone into a strip of sky.
  let slope=clamp(dot(n.xz,eye.xz),-.35,.35);
  let mirror=select(1.5+slope,1.93+.18*slope,brook);
  return vec4f(rgb,select(-mirror,0.,foam>.28 || rim<.14));
}
`;
