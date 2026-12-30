// The same bind coordinates travel with the cloth in walking, aiming and
// seated poses. Avoid sampling the old patrol insignia as camouflage.
export const responseFabric = /* wgsl */ `
fn uniformDye(p:vec3f,cut:vec4f,army:bool,base:vec3f,d:f32) -> vec3f {
  let x=abs(p.x);
  let y=p.y/cut.x;
  let arm=(x-cut.z)/max(.1,cut.w-cut.z);
  // The original jacket has a large printed patch across the shoulders.
  let back=p.z>.02 && p.y>cut.y-.28 && x<.235;
  let fold=select(.65+.65*sqrt(min(1.,dot(base,vec3f(.9,1.8,.4)))),.91,back);
  let cloth=select(vec3f(.038,.047,.061),vec3f(.136,.148,.084),army);
  let black=vec3f(.017,.02,.023);
  if (y<.218 || arm>.927) {
    // Boot soles, leather uppers and ribbed glove cuffs.
    return black*fold*select(1.34,.69,y<.042 || abs(arm-.96)<.032);
  }
  if (y>1.003 && y<1.084 && x<.278) {
    return select(black,vec3f(.101,.105,.093),x<.045 && p.z<0.)*fold;
  }
  var dye=cloth;
  if (army && d<21.) {
    // Two scales of broken woodland patches, cut into each garment.
    let cell=floor((p.xy+p.z*vec2f(.59,-.76))*vec2f(48.,71.));
    let large=floor((cell+vec2f(2.,3.))/4.);
    let coarse=fract(52.982*fract(dot(large,vec2f(.06711,.005837))));
    let grain=fract(52.982*fract(dot(cell,vec2f(.06711,.005837))));
    let shape=coarse+.45*grain;
    var ink=select(vec3f(.049,.064,.033),vec3f(.213,.18,.108),shape>.83);
    ink=select(ink,vec3f(.018,.026,.021),shape<.25);
    let coverage=1.-smoothstep(.15,.32,abs(shape-.68));
    dye=mix(ink,dye,max(coverage,smoothstep(8.,21.,d)));
  }
  let knee=abs(y-.552);
  if (x<.217 && knee<.126) {
    let padLocal=abs(vec2f(abs(x-.105),knee*.82));
    if (p.z < -.028 && length(padLocal*vec2f(1.34,1.))<.09) {
      dye=mix(black,cloth,select(.23,.56,abs(fract(y*25.)-.5)<.29));
    } else if (abs(knee-.079)<.016) { dye*=.48; }
  }
  if (arm>.12 && arm<.42 && abs(p.y-cut.y+.13)<.069) { dye*=.66; }
  if (arm>.85 || abs(y-.228)<.012) { dye*=.58; }
  return dye*fold;
}
`;
