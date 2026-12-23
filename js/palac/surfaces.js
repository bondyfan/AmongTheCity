// Coordinates throughout are (east along the shopfronts, north, height),
// in metres in the local plan, including the moving tread instances.
export const stone=`
uniform sampler2D mallMirror;
uniform mat4 mallProject;
uniform float mirrorLevel;

// Project the skylight bars through both gallery openings. The truss
// intercepts this beam as well as casting a soft ambient shadow.
float sunPatch(vec2 p,float y){
  vec2 slope=mallSun.xy;
  vec2 roof=p+(3.*storey-y)*slope-centre;
  float aperture=1.-smoothstep(radius-.27,radius+.03,length(roof));
  if(y<storey){
    aperture*=1.-smoothstep(radius-.23,radius,length(p+(storey-y)*slope-centre));
    vec2 axis=vec2(-.894427,.447214),side=vec2(axis.y,-axis.x);
    float h=clamp((2.3+dot(p-centre,axis)*.39)/max(.2,1.-dot(slope,axis)*.39),0.,storey);
    vec2 hit=p+h*slope-centre;
    aperture*=smoothstep(1.58,1.88,abs(dot(hit,side)))+step(8.15,abs(dot(hit,axis)));
  }
  if(y<storey*2.)aperture*=1.-smoothstep(radius-.25,radius,length(p+(storey*2.-y)*slope-centre));
  return min(1.,aperture)*grid(roof,.075)*mallSun.z;
}
vec3 sheen(vec2 p,vec3 r,float y,float fleck) {
  if(r.z<.02)return vec3(0.);
  if(mirrorLevel==y){
    vec4 clip=mallProject*vec4(p.x,y,-p.y,1.);
    vec2 t=clip.xy/clip.w*.5+.5;
    t.y+=.003*(fleck-.5);
    vec2 blur=vec2(.0013,.0027);
    vec3 col=texture2D(mallMirror,t).rgb*.44;
    col+=.14*(texture2D(mallMirror,t+blur).rgb+texture2D(mallMirror,t-blur).rgb+
              texture2D(mallMirror,t+vec2(-blur.x,blur.y)).rgb+texture2D(mallMirror,t+vec2(blur.x,-blur.y)).rgb);
    return col*col*5.67;
  }
  // No second view on low. Intersect the reflected ray with the soffit,
  // fitting map and roof in plan space.
  vec2 q=indoorReflection(p,r.xy,r.z,4.7);
  float e=ledge(q)*ringPower(q,y/storey);
  vec2 sky=p+r.xy*((3.*storey-y)/r.z)-centre;
  float dome=1.-smoothstep(7.7,8.2,length(sky));
  float lamp=lightAt(q,y/storey).g;
  return amber*(.16+1.92*e+.47*lamp*lamp)+vec3(.73,.88,1.)*dome*grid(sky,.14)*(1.-mallNight);
}
vec4 finish(vec4 base,vec3 pos,vec3 n,vec3 eye,vec3 r){
  vec2 p=pos.xy;
  float level=floor((pos.z+.08)/storey),y=level*storey;
  vec4 light=lightAt(p,level);
  float day=1.-mallNight;

  vec2 q=p/vec2(1.25,1.);
  vec2 edge=abs(fract(q+.5)-.5);
  vec2 aa=max(fwidth(q),vec2(.0001));
  vec2 gap=1.-smoothstep(vec2(.001),.006+aa,edge);
  float joint=max(gap.x,gap.y)*(1.-smoothstep(.025,.16,max(aa.x,aa.y)));
  vec2 seed=floor(q);
  float tile=indoorHash(seed);
  float mottling=indoorGrain(p*2.7+tile*8.);
  float fleck=indoorGrain(p*15.+mottling);
  float vein=abs(sin(p.x*.9-p.y*1.6+tile*6.+mottling*3.+fleck*.64));
  float mineral=.89+.09*tile+.116*(mottling-.5)+.086*fleck-.082*exp(-vein*12.);
  vec3 slab=base.rgb*mineral;
  float occlusion=indoorContact(light);
  float pool=ring(p,radius+1.3,2.1)*ringPower(p,level);
  vec3 illumination=vec3(.151,.118,.098)+day*(.076+vec3(.19,.168,.146)*light.b);
  illumination+=amber*(.34*light.g+.145*pool);
  vec2 spot=mod(p,3.2)-1.6;
  illumination*=1.-.33*(1.-downlight(p,level))*(1.-smoothstep(.0,1.6,length(spot)));
  illumination+=vec3(1.,.86,.68)*sunPatch(p,y)*1.24;
  float gloss=.19+.33*sq(sq(1.-abs(eye.z)));
  vec3 reflection=sheen(p,r,y,fleck)*gloss*(.89+.19*tile);
  vec3 rgb=slab*illumination*occlusion+reflection*(.24+.76*occlusion);
  rgb*=1.-.235*joint;
  return vec4(rgb,1.);
}
`;

export const finishes=`
vec4 finish(vec4 base,vec3 pos,vec3 n,vec3 eye,vec3 r){
  vec2 p=pos.xy;
  float level=floor((pos.z+.07)/storey),h=pos.z-level*storey;
  vec4 light=lightAt(p,level);
  vec2 delta=p-centre;
  float d=length(delta);
  float day=1.-mallNight;
  float rim=1.-abs(dot(eye,n));
  float circuit=ringPower(p,level);
  float ringLight=ring(p,radius+1.26,2.)*circuit;
  float contact=1.-.46*exp(-max(0.,h)*5.8)-.32*exp(-abs(4.72-h)*4.);
  float side=.76+.23*dot(n,normalize(vec3(-.25,.55,.72)));
  vec3 bounce=vec3(.195,.17,.155)+day*(.126+.24*light.b);
  bounce+=amber*(.69*light.g+.23*ringLight);
  float toward=dot(n.xy,-delta/max(d,.01));
  bounce+=vec3(.51,.6,.71)*day*light.b*max(0.,toward);
  vec3 c=base.rgb;
  if(coating>.5&&coating<1.5){
    float angle=atan(delta.y,delta.x);
    vec2 uv=vec2(d*43.,angle*16.);
    float wood=indoorGrain(uv)+.42*indoorGrain(uv*2.7)+.09*sin(d*212.+indoorGrain(uv)*5.);
    float t=abs(fract(angle*5.09296+.5)-.5);
    float spot=exp(-sq((d-radius-1.35)*2.8)-sq((t-.25)*6.))*light.g;
    float led=(ring(p,radius+.26,.71)+ring(p,radius+2.23,.56))*circuit;
    return vec4(c*vec3(.97,.78,.62)*(.52+.3*wood+.18*spot+.32*led)+amber*.021*led,1.);
  }
  if(coating>1.5&&coating<3.5){
    // Sheet metal reflects a broad band from the gallery edge. Local
    // coordinates keep the brushed grain attached as the view rotates.
    vec2 axis=vec2(-.894427,.447214);
    float t=dot(delta,axis);
    float brush=indoorGrain(vec2(t*4.,(dot(p,axis.yx*vec2(-1.,1.))+.38*pos.z)*128.));
    float l=t+dot(r.xy,axis)*4.;
    float spec=pow(max(0.,cos(l*1.72)),6.)+.51*pow(max(0.,sin(l*2.71)),18.);
    float gloss=.113+.33*rim+.55*spec+.29*sq(r.z)+.38*ring(p+r.xy*6.,radius,1.36);
    if(coating>2.5)return vec4(c*(.6+gloss)+vec3(.94,.77,.58)*spec,1.);
    float seam=1.-smoothstep(.003,.012+fwidth(t)*.55,abs(mod(t+.82,1.64)-.82));
    float occ=(.11+.89*smoothstep(-.05,1.58,pos.z))*(1.-.38*seam);
    return vec4((c*gloss*vec3(1.09,.92,.78)+vec3(1.,.82,.64)*(.032+.115*spec))*(.9+.2*brush)*occ,1.);
  }
  if(coating>3.5&&coating<4.5){
    vec2 outward=vec2(cos(columnAngle),sin(columnAngle));
    r=reflect(eye,vec3(outward,0.));
    float lit=dot(outward,normalize(-delta));
    float highlight=pow(max(0.,dot(unitVector(vec3(r.xy,0.)).xy,normalize(-delta))),21.);
    vec3 rgb=c*(.29+.21*lit+day*(.19+.23*lit)+.48*highlight);
    if(h<.13)rgb*=vec3(.31,.28,.25);
    return vec4(rgb*contact,1.);
  }
  if(coating>4.5&&coating<5.5)c*=.75+.43*indoorGrain(vec2((p.x+p.y)*61.,h*3.));
  if(coating>5.5){
    float ridge=abs(fract((p.x+p.y)*84.)-.5);
    return vec4(c*(.47+.35*n.z+.41*rim+.12*ridge)+.045*rim,1.);
  }
  if(n.z<-.96&&h>4.5){
    float spill=ring(p,radius+2.24,1.18)*circuit;
    float g=light.g;
    vec2 s=abs(mod(p,3.2)-1.6);
    float lamp=length(s);
    float aa=min(.2,fwidth(lamp));
    float powered=downlight(p,level);
    float core=1.-smoothstep(.048,.067+aa,lamp);
    float halo=exp(-lamp*lamp*6.)*powered;
    vec3 plaster=c*(bounce*vec3(.85,.89,.92)+amber*(.46*spill+.21*halo+.24*g*g));
    return vec4(plaster*(1.-light.r*.37)*(1.-core*(1.-powered)*.94)+amber*core*3.5*powered,1.);
  }
  vec3 rgb=c*bounce*side*contact;
  if(abs(n.z)<.1&&h<4.64){
    // Downlights wash the plaster above the displays. Keep the darker
    // shadow line at the plinth and the warm kick off the stock below.
    float fall=4.64-h;
    float offset=mod(dot(p,abs(n.yx)),3.2)-1.6;
    float cone=exp(-sq(offset/(.28+.35*fall))-.44*fall)*downlight(p,level);
    rgb+=amber*(c+.027)*(.53*cone+.057*light.g);
    if(h<.135)rgb*=.7;
  }
  if(h>4.47)rgb+=amber*ring(p,radius,.52)*.19*circuit;
  if(h<.108&&h>.02&&abs(n.z)<.1)rgb*=.55;
  return vec4(rgb,1.);
}
`;

export const panes=`
vec4 finish(vec4 base,vec3 pos,vec3 n,vec3 eye,vec3 r){
  float f=1.-abs(dot(n,eye));
  float rim=f*f*f;
  float day=1.-mallNight;
  if(pos.z>15.4)return vec4(mix(vec3(.016,.029,.08),vec3(.57,.84,1.12),day),.33);

  vec3 hit=pos+r*min(17.,8./max(.3,abs(dot(r.xy,n.xy))));
  float y=mod(hit.z,storey);
  float rail=1.-smoothstep(.02,.069,abs(y-1.08));
  float strip=1.-smoothstep(.05,.21,abs(y-4.65));
  float post=1.-smoothstep(.014,.073,abs(mod(hit.x+hit.y,2.)-1.));
  float band=smoothstep(3.35,3.5,y)*(1.-smoothstep(4.28,4.36,y));
  vec2 beam=pos.xy+r.xy*clamp((3.*storey-pos.z)/max(.01,r.z),0.,65.)-centre;
  float sky=(1.-smoothstep(7.56,8.1,length(beam)))*grid(beam,.07)*step(.02,r.z)*day;
  vec3 tint=mix(vec3(.26,.39,.45),vec3(.52,.46,.39),smoothstep(1.2,3.5,y));
  tint*=1.-.63*band-.42*post;
  tint+=amber*(1.46*strip+.52*rail)+vec3(.77,.86,.97)*sky;
  float alpha=.091+.24*rim+.076*strip+.063*rail+.082*sky+.055*band;
  return vec4(tint,alpha);
}
`;
