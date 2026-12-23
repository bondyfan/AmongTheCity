// Distances on the glass in metres. Only the specular image follows the eye.
// Frit, polishing arcs and grit stay on the pane when the driver looks around.
export const glassGLSL = /* glsl */`
  uniform vec3 sunlight;
  uniform vec4 dash; // driver x, height below glass, depth, half width
  uniform vec3 pane; // height along glass, foot and header half widths
  uniform float direct, uCarNight, electric;
  uniform bool goldGlass;
  varying vec3 localRay;
  uniform vec3 normalIn; // inward normal, in cabin coordinates

  float band(float d,float w,float blur) {
    return 1.-smoothstep(w,w+blur,abs(d));
  }

  // Trace the eye ray back to the padded deck, allowing for the slight
  // convexity of the screen. A blurred proxy avoids rendering a second cabin.
  float deckImage(vec3 eyeRay, float side) {
    vec3 n=normalize(normalIn+vec3(-st.x*.19,0.,0.));
    vec3 ray=reflect(eyeRay,n);
    float t=(st.y*n.z+dash.y)/max(.08,-ray.y);
    vec2 hit=vec2(st.x,-st.y*normalIn.y)+t*ray.xz;
    float x=abs(hit.x-dash.x);
    float brow=(1.-electric)*(1.-smoothstep(.133,.205,x));
    float edge=hit.y-dash.z-brow*.054+.035*hit.x*hit.x;
    float top=(1.-smoothstep(-.01,.028,edge))*smoothstep(-.04,.02,hit.y);
    float seam=band(edge+.023,.002,.009);
    float vent=band(abs(hit.x)-dash.w*.58,.094,.028)*band(hit.y-.065,.009,.012);
    float sheen=top*(.31+.29*brow-.27*vent+.43*seam)+.46*band(edge,.002,.012);
    return sheen*(1.-smoothstep(dash.w-.04,dash.w+.08,abs(hit.x)))
      *smoothstep(.03,.24,-ray.y)*smoothstep(.01,.08,side);
  }

  vec4 laminate(vec2 p,float shelter) {
    float side=mix(pane.y,pane.z,st.y/pane.x)-abs(st.x);
    float border=min(min(side,st.y+.017),pane.x-st.y);
    float aa=clamp(fwidth(border),.0004,.005);
    float seal=1.-smoothstep(.033-aa,.033+aa,border);
    float bevel=band(border-.036,.0012,aa);
    vec2 dots=st/.0047;
    float dotSize=.48*(1.-smoothstep(.034,.057,border));
    float frit=(1.-smoothstep(dotSize-.13,dotSize+.13,length(fract(dots)-.5)))
       *step(.001,dotSize)*(1.-smoothstep(.002,.006,aa));

    vec3 eyeRay=normalize(localRay);
    float skim=1.-clamp(-dot(eyeRay,normalIn),0.,1.);
    float glint=max(0.,dot(normalize(surface-cameraPosition),sunlight));
    float sun=direct*(1.-shelter)*glint*glint;
    float light=sun*(.18+.82*pow(glint,18.));
    float day=1.-uCarNight;
    float reflection=deckImage(eyeRay,side);
    float edge=1.-smoothstep(.035,.18,border);
    float shade=smoothstep(.72,1.,st.y/pane.x);
    float traces=0.;
    if(low<.5){
      // Sparse dry water marks, strongest beyond the ends of the blades.
      float r=min(length(p-vec2(-halfWidth*.88,-.072)),length(p-vec2(-halfWidth*.05,-.072)));
      float unswept=max(edge,smoothstep(.94,1.04,r));
      vec2 grid=st*82.;
      vec3 seed=hash(floor(grid));
      float size=length(fract(grid)-.23-.54*seed.xy);
      float dust=band(size,.018+.08*seed.y,.085)*step(.81,seed.z);
      float spot=band(size-.195,.002,.067)*step(.986,seed.z);
      float arc=band(r-.996,.001,.005)+.4*band(r-.984,.001,.004);
      traces=((dust+.45*spot)*(.036+.30*unswept+.29*light)+arc*(.024+.07*sun))
        *(1.-smoothstep(.003,.007,aa))*(1.-amount);
    }
    float strength=.027+.043*skim*skim+.065*edge+.064*shade;
    vec3 tint=mix(vec3(.045,.126,.159),vec3(.014,.058,.094),shade);
    if(goldGlass) tint=mix(vec3(.18,.105,.044),vec3(.11,.062,.025),shade);
    float echo=reflection*(.137+.078*sun)*(1.-.56*amount);
    vec3 col=tint*strength+vec3(.39,.48,.56)*echo+
      vec3(.96,.88,.71)*(.085*light+traces);
    float alpha=strength+echo+.085*light+traces;
    col=col/max(alpha,.001)*mix(.065,1.,day);
    alpha*=mix(.50,1.,day);
    col=mix(col,vec3(.28,.58,.61)*(.12+.88*day),bevel);
    alpha=mix(alpha,.42,bevel);
    float rim=max(seal,frit*.72);
    return vec4(mix(col,vec3(.006,.011,.014),rim),mix(alpha,.94,rim));
  }`;
