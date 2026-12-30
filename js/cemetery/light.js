// The fourth coordinate of a vertex selects its finish. UV and UV1 are
// distances from the wick in metres. Blue packs the per-instance phase
// (nonzero only on lit models), leaving the instance tables unchanged.
export const BURIAL=121;
export const candleVertex=`
  if (item.surface.w==${BURIAL}.) {
    out.tint=vec4f(col.rgb*vec3f(item.color.rg,item.color.g),1.);
    out.uv=v.uv;
    out.uv.y=item.color.b;
  }
`;

// A cool grazing reflection of open sky on exposed stone. Reuse the
// canopy and normal from the scene, including the shadows between trees.
export const skyReflection=`
    if (kind==${BURIAL}. && night>.18 && (v.params.x<=2. || v.params.x==6.)) {
      let upward=max(0.,n.y);
      let edge=max(0.,dot(n,vec3f(-.51,.64,.57)));
      let horizon=smoothstep(-.05,.46,refl.y);
      let silver=(.12+.39*edge+.41*upward)*sqrt(max(vec3f(.001),base))
        +vec3f(gloss*(.29*upward+.31*fresnel)*horizon);
      rgb+=vec3f(.012,.022,.039)*silver*night*night*canopyLight*(1.-.6*frame.weather.y);
    }
`;

export const candleLight=`
  if (kind==${BURIAL}.) {
    let finish=v.params.x;
    let wick=vec3f(v.params.y,v.uv.x,v.params.z);
    let lamp=finish==4.;
    let polished=finish==1.;
    if (finish==0. || polished || finish==6.) {
      let st=wick.xz+wick.y*vec2f(.65,.94);
      let grain=noise(st*select(165.,72.,finish==6.));
      let patina=noise(st*4.2+vec2f(3.,7.));
      let close=1.-smoothstep(.004,.028,length(stoneWidth));
      base*=.86+.25*patina+close*(grain-.5)*.8;
      if (polished) {
        rough=.19+.12*grain;
        base+=vec3f(.085)*close*smoothstep(.78,.93,grain);
        let rim=pow(1.-clamp(dot(n,eye),0.,1.),4.);
        base+=vec3f(.09,.114,.135)*rim;
      } else if (finish==0.) {
        base=mix(base,vec3f(.068,.086,.041),.6*smoothstep(.5,.83,patina)*(1.-smoothstep(.09,.65,wick.y)));
      }
    }
    if (finish==2.) { rough=.34; metal=.62; }
    if (lamp) {
      rough=.1;
      base+=vec3f(.19,.16,.13)*pow(1.-clamp(dot(eye,n),0.,1.),3.);
    }
    let phase=v.uv.y;
    if (phase>0. && night>.035) {
      let t=frame.ground.z;
      let gust=sin(t*3.71+phase*2.7)+.63*sin(t*9.31+phase*5.2);
      let flicker=.86+.15*gust+.095*sin(t*24.1+phase+gust)+.047*sin(t*39.4+phase*3.4);
      let intensity=flicker*smoothstep(.035,.81,night)*(1.-smoothstep(43.,68.,distance));
      if (lamp) {
        // A narrow moving core behind ruby or honey glass.
        let side=dot(eye.xz,normalize(item.model[0].xz)*wick.z-normalize(item.model[2].xz)*wick.x);
        let y=wick.y+.003;
        let r=vec2f((side-.006*gust-y*gust*.14)/.014,(y+.008)/.038);
        let core=exp(-dot(r,r)*(1.+max(0.,y*20.)));
        emitted=intensity*(mix(vec3f(1.05,.053,.008),vec3f(1.3,.32,.053),step(.18,base.g))*
          (.19+.49*exp(-280.*y*y))+vec3f(5.2,2.7,.67)*core);
      } else if (finish!=3.) {
        // Local irradiance on this stone alone, cut off at 62 cm.
        let off=normalize(item.model[0].xyz)*wick.x+vec3f(0.,wick.y,0.)+normalize(item.model[2].xyz)*wick.z;
        let r=length(off);
        let facing=max(0.,dot(n,-off)/max(.001,r));
        let pool=(1.-smoothstep(.12,.62,r))*facing/(1.+78.*r*r);
        emitted=intensity*vec3f(1.,.32,.066)*pool*(vec3f(.095)+base*1.1);
      }
    }
  }
`;
