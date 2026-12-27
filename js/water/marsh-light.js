// uv1.y < 0 is exclusive to marsh-ground. Reuse inland waves, splash,
// reflection mask and lighting, but refract to the actual shallow soil.
export const marshLight=/* wgsl */`
if (v.params.z<0.) {
  let depth=v.params.y*9.6;
  if (depth<.002) { discard; }
  // Exposed grains and bits of peat break through the last centimetre
  // of water. Keep this line fixed as the waves refract the bottom.
  let margin=textureSampleGrad(albedo,repeatSampler,w*1.625,dx*1.625,dy*1.625);
  let siltLine=.002+.011*smoothstep(.24,.76,.61*margin.a+.39*margin.g);
  if (depth<siltLine) { discard; }
  let sheen=smoothstep(siltLine,siltLine+.019,depth);
  let under=refract(-eye,n,.7502);
  let path=depth/max(.46,-under.y);
  let bottom=w+under.xz*path;
  let grain=textureSampleGrad(albedo,repeatSampler,bottom*.625,dx*.625,dy*.625);
  let peat=textureSampleGrad(albedo,repeatSampler,bottom*4.+grain.rg*.07,dx*4.,dy*4.).a;
  let algae=smoothstep(.35,.68,grain.a*.74+peat*.26);
  let clay=mix(vec3f(.158,.088,.035),vec3f(.108,.132,.029),algae);
  let bed=clay*(.32+.67*grain.a+.64*peat);
  let cold=select(0.,1.,v.params.z< -1.5);
  let body=mix(vec3f(.063,.116,.026),vec3f(.044,.063,.051),cold);
  let cover=select(0.,sheltered,item.surface.z<0.);
  base=mix(body,bed,exp(-path*vec3f(9.8,5.9,8.4)))*(1.-.26*cover)*(.67+.33*shadow);
  if (cold<.5) {
    // Fine floating colonies below the individually resolved leaf layer.
    // Read the stationary atlas, not the advecting normals.
    let mats=textureSampleGrad(albedo,repeatSampler,w*.25,dx*.25,dy*.25).a;
    let lace=margin.a;
    let field=textureSampleGrad(albedo,repeatSampler,w*.0625,dx*.0625,dy*.0625).a;
    // Break the silhouette into centimetre-scale flecks when close.
    // Fall back to the average cover before the flecks become subpixel.
    let detail=1.-smoothstep(.004,.022,max(length(dx),length(dy)));
    let fleck=textureSampleGrad(albedo,repeatSampler,w*9.5+.54*margin.rg,dx*9.5,dy*9.5);
    let colony=.50*mats+.24*lace+.26*field+.15*detail*(fleck.g-.5);
    let resolved=smoothstep(.37,.56,.67*fleck.a+.33*fleck.r);
    let fronds=smoothstep(.56,.71,colony)*smoothstep(.014,.059,depth)*mix(.78,resolved,detail);
    base=mix(base,vec3f(.117,.211,.028)*(.48+.71*fleck.a+.28*lace),fronds);
    fres*=1.-.9*fronds;
  }
  base=mix(base,vec3f(.105,.12,.11),cold*.27)*(.34+.66*sheen);
  fres=clamp(.012+fres*(.64+.31*cold)*sheen,.014,.91);
  sheltered=max(.76,cover);
}
`;
