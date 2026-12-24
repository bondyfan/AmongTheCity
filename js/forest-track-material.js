// The same lane coordinate supplies the ground shader and snow-contact.
// Existing noise, weather fields and aggregate maps are shared with the
// rest of the world. No new sampler, overlay, or extra draw call.
export const TRACK_MATERIAL = /* glsl */ `
  // Fine, separated fragments. Vary size, axis, iron staining and a narrow
  // dark contact rim. Fade the entire octave before stones become subpixel.
  void trackStone(inout vec3 base, inout vec2 slope, vec2 st, float weight) {
    vec2 cell=floor(st);
    float h=atcHash(cell+7.);
    vec2 p=fract(st)-.5+.32*(vec2(h,atcHash(cell.yx+29.))-.5);
    float a=2.*atcHash(cell+33.)-1.;
    p=vec2(p.x+a*.53*p.y,p.y-a*.53*p.x)*vec2(1.38-.36*h,1.);
    float d=length(p)+.21*abs(p.x+.37*p.y);
    float r=.095+.21*h;
    float chip=1.-smoothstep(r-.052,r+.04,d);
    float rim=1.-smoothstep(r,r+.1,d);
    vec3 stone=mix(vec3(.107,.086,.061),vec3(.39,.362,.312),atcHash(cell+13.));
    base=mix(base*(1.-weight*.66*rim),stone*(1.-.81*p.x-.72*p.y),chip*weight);
    slope+=p*weight*chip*1.72;
  }

  // Return exposure of the verge, where snow meets the surrounding field.
  float forestSurface(inout vec3 base, inout vec2 slope, vec2 p, vec2 uv, float px) {
    float tag=(-uv.y-.02)*25.;
    float kind=floor(tag);
    float hw=fract(tag)*8.;
    float hard=step(3.5,kind);
    float gravel=1.-step(.5,abs(kind-3.));
    float grassy=1.-step(.5,abs(kind-1.));
    float single=1.-step(.5,kind);
    float gauge=(1.-single)*min(.77,.61*hw);
    float scatterK=atcNoise(p*.128+14.);
    float soil=atcNoise(p*.77);
    float grain=atcNoise(p*5.31);
    float close=1.-smoothstep(.028,.12,px);
    vec3 chips=texture(uAlbedo,vec3(p*.69,5.)).rgb;
    float sand=texture(uAlbedo,vec3(p*1.77,4.)).r;
    float grit=chips.g-.386;
    float rag=(soil-.5)*.24+(grain-.5)*.21+grit*.43;
    float edge=abs(uv.x)-hw+rag+.24*(scatterK-.5);
    float shoulder=smoothstep(-.54,.18,edge);
    float useK=clamp(.48+.62*(scatterK-.5)+.28*gravel+.43*hard-.29*grassy,.08,1.);
    float wander=.27*(atcNoise(p*.21+45.)-.5)+.067*(soil-.5);
    float axis=abs(uv.x-wander);
    float d=abs(axis-gauge)+rag*.26;
    float width=.108+.104*useK+.11*single+.064*(grain-.5);
    float band=1.-smoothstep(width-.104,width+.09+min(.19,px),d);
    float wear=1.-smoothstep(width-.08,width+.32,d+.64*rag);
    float moss=(1.-smoothstep(.23,.71,axis+rag))*(1.-single);
    float clump=clamp(.45*soil+.34*grain+.21*scatterK+grit*.6+.34*(sand-.38),0.,1.);
    float grass=smoothstep(.1,.57,clump+.39*grassy-.32*useK)*moss*(1.-hard);
    grass=max(shoulder*(.52+.58*clump),grass)*(1.-wear);
    vec3 loam=mix(vec3(.083,.047,.024),vec3(.247,.177,.107),.32*soil+.68*scatterK);
    vec3 stone=mix(vec3(.147,.12,.091),vec3(.312,.281,.245),soil);
    float gravelK=clamp(.10+.58*gravel+.68*(soil-.45)+.29*wear+.36*shoulder,0.,1.);
    vec3 bed=mix(loam,stone,gravelK);
    bed*=.38+.58*grain+.85*sand+1.32*grit;
    bed*=1.-(.25+.32*soil)*band-.24*(1.-band)*wear;
    // Surveyed asphalt stays sealed across the central strip. Mud and
    // broken gravel migrate inwards at the edges and from the wheel lines.
    float seal=hard*(1.-smoothstep(-.4,.08,edge));
    bed=mix(bed,mix(base*.75,vec3(.107,.094,.079),.29+.21*soil)*(.81+.37*grain+.87*grit),
      seal*(1.-.24*wear-.12*clump));
    vec3 shoots=mix(vec3(.038,.062,.012),vec3(.161,.191,.041),clump)*grassSeason(uWeather);
    bed=mix(bed,shoots*(.53+.67*grain+.26*soil),grass);
    float aggregate=(.31+.64*gravelK)*(1.-.91*seal)*(1.-.8*grass);
    if (px<.105 && uGroundDetail>.5) {
      trackStone(bed,slope,p*8.5,aggregate*close);
      trackStone(bed,slope,mat2(.8,.6,-.6,.8)*p*21.,(.38+.5*aggregate)*(1.-smoothstep(.01,.047,px)));
    }
    base=max(vec3(.008),bed);
    return shoulder;
  }`;
