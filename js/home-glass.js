// One byte per opening, shared by the small atlas lookup and the pane shader.
// The large fields read at street distance. Fade slats below a pixel.
export const BLIND = /* glsl */`
  vec4 windowFabric(float tag,vec2 p,float pixel) {
    float depth=mod(tag,16.)*.061;
    float cloth=mod(floor(tag/16.),4.);
    float edge=max(.006,pixel*.55);
    float cover=smoothstep(1.-depth-edge,1.-depth+edge,p.y)*step(.02,depth);
    float slat=cos(p.y*162.)*(1.-smoothstep(.012,.036,pixel));
    vec3 fabric=cloth<.5 ? vec3(.87,.8,.67) : cloth<1.5 ? vec3(.56,.68,.71)
       : cloth<2.5 ? vec3(.96,.94,.87) : vec3(.71,.61,.48);
    float side=min(p.x,1.-p.x);
    float folds=(1.-smoothstep(.08,.27,side))*(.84+.16*cos(p.x*66.)) * step(.5,cloth);
    vec3 tint=mix(vec3(.042,.065,.083),fabric*(.45+.13*folds),folds);
    tint=mix(tint,fabric*(.86+.14*slat),cover);
    tint*=.55+.45*smoothstep(0.,.20,1.-p.y);
    return vec4(tint,max(cover,folds));
  }
`;

// Table row is constant across the two triangles. Sample the traced position
// to let the window slide behind a reveal, and the face for projecting rails.
export const DISTANT_HOME = /* glsl */`
  if(abs(vHomeRun)>.5 && fxKind<.5 && fxW.z>.01) {
    vec4 item=texelFetch(uHome,ivec2(int(fxBay),int(floor(abs(vHomeRun)+.5))),0);
    float tag=floor(item.a*255.+.5);
    float life=1.-smoothstep(.22,.6,fxMpp);
    vec2 p=fract(fxUv*vec2(32.,8.));
    vec2 pane=(p-vec2(.5-.5*fxW.z,fxW.x))/vec2(fxW.z,fxW.y-fxW.x);
    float px=max(.003,fxMpp*.7);
    if(tx.a>.035) {
      vec4 blind=windowFabric(tag,pane,px);
      tx.rgb=mix(tx.rgb,blind.rgb,life*smoothstep(.03,.52,tx.a)*(.47+.51*blind.a));
    }
    bool masked=mod(floor(floor(fxW.w)/exp2(fxBay)),2.)>.5;
    bool loggia=vHomeRun<-.5 && masked;
    float dx=abs(p.x-.5);
    if (loggia && dx<.45) {
      if(p.y<.34 && p.y>.035) tx.rgb=mix(tx.rgb,item.rgb*item.rgb,.92*life);
      if(tag>=128. && p.y>.34 && p.y<.94) {
        float seam=1.-smoothstep(.016,.052+px,abs(fract((p.x-.05)*3.333+.5)-.5));
        tx.rgb=mix(tx.rgb,vec3(.39,.55,.63),.36*life);
        tx.rgb+=life*seam*.34;
      }
    }
    float y=.33-p.y;
    // Bare window boxes are geometry-only. The atlas has no storey
    // budget for them, so never paint a pot on an empty upper sill.
    if(loggia && mod(floor(tag/64.),2.)>.5 && dx<.225 && abs(y)<.066) {
      tx.rgb=mix(tx.rgb,y>.0?vec3(.48,.16,.08):vec3(.105,.32,.053),.88*life);
    }
  }
`;
