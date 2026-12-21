import { PLASTER, STONE, BASE, ZINC, CLAY, PANEL } from './masonry.js';

// Wall coordinates are in metres, independent of how the shell splits a
// storey into piers and spandrels. Only the local exposure changes with age.
export const surfaces = /* glsl */ `
  vec2 st = vSurface.xy + vec2(.37, .82)*vSurface.z;
  int finish = int(vSurface.w+.5);
  float wet = uStreetAir.x, snowCover = uStreetAir.y, daylight = uStreetAir.z;
  float up = (normalize(vNormal)*mat3(viewMatrix)).y;
  float coat = smoothstep(.3,.76,up)*snowCover;
  vec4 grit = texture2D(uMortar,st*.35)-.5;
  vec4 fleck = texture2D(uMortar,st*.089)-.5;
  vec4 mottling = texture2D(uMortar,st*.019)-.5;
  vec4 lime = texture2D(uMortar,st*.005)-.5;
  float age = .25*grit.b+.22*fleck.g+.14*mottling.g;
  vec4 q = vProfile;
  float y = vSurface.y;
  float rough = .7, damp = wet*.48;
  float relief = .02;
  float pixel = max(.001, max(fwidth(st.x), fwidth(st.y)));
  vec2 edge = min(q.xy,q.zw);

  if (finish == ${PLASTER}) {
    // Broad limewash passes, with a much finer aggregate confined to
    // exposed render. The lower coat fails first above the stone course.
    vec4 runs = texture2D(uMortar,st*vec2(.128,.009))-.5;
    float height = 1.16+.63*lime.b+.56*mottling.r+.28*fleck.b+.1*grit.r;
    float toe = height-y;
    float splash = smoothstep(-.59,.23,toe);
    float ragged = toe+.23*fleck.r+.13*grit.g;
    float aa = min(.16,.018+pixel*.82);
    float breach = smoothstep(-aa,aa,ragged);
    float lip = smoothstep(-aa-.045,aa-.045,ragged)-breach;
    float fill = smoothstep(.14-aa,.14+aa,lime.g*.74+mottling.b*.46+.15*fleck.g);
    vec3 paint = diffuseColor.rgb * (1.+.34*age+.17*lime.r+.09*mottling.b);
    paint *= 1.-splash*(.13+.14*runs.b);
    // Paler trowelled repairs survive among islands of exposed lime and
    // the darker, coarse backing. Feather only the outer paint boundary.
    paint = mix(paint,paint*vec3(1.02,1.08,1.16),fill*.81);
    vec3 backing = mix(vec3(.33,.246,.184),vec3(.62,.54,.43),fill);
    backing *= 1.+1.86*age+.33*fleck.b;
    paint = mix(paint,backing,breach);
    paint *= 1.-.44*lip;
    if (q.z > .01) {
      float jamb = abs(q.x)-q.z;
      float over = max(0.,max(-q.y,-q.w));
      float side = max(0.,jamb-.15);
      float corner = length(vec2(side,over));
      float under = max(-q.y-.14,0.);
      float shaded = exp(-12.*corner);
      float ledge = exp(-7.*under-16.*side)*step(q.y,0.);
      vec2 anchor = vec2(st.x-q.x,st.y-q.y)+sign(q.x)*.83;
      vec4 exposure = texture2D(uMortar,anchor*.17);
      float drip = abs(jamb-.17+.042*fleck.b+.013*grit.b+.026*mottling.r);
      float track = (1.-smoothstep(.003,.043+.063*exposure.b+pixel,drip))
        * smoothstep(.01,.13,-q.y)*(1.-smoothstep(.03,.14+.58*exposure.r,under));
      float streak = track*(.11+.23*exposure.g+.51*runs.g+.19*lime.r);
      // A fine stress crack beside a few lower reveals, broken up by
      // aggregate. Conserve its width as coverage drops below one pixel.
      float path = jamb-.18-(.81-q.y)*.36-.146*mottling.g-.049*fleck.g-.022*grit.r;
      float fissure = 1.-smoothstep(.0,.006+pixel,abs(path));
      fissure *= smoothstep(.56,.78,exposure.a)*smoothstep(.0,.28,q.y)
        * (1.-smoothstep(.62,.92,q.y))*(1.-smoothstep(1.6,2.,y));
      paint *= 1.-.61*fissure*.009/(pixel+.008);
      paint *= 1.-.26*shaded-.39*ledge-streak;
      paint *= 1.-.14*max(0.,runs.b+.19)*smoothstep(-.1,.2,jamb)
        * smoothstep(-.55,.1,min(q.y,q.w));
      damp += wet*track*.36;
    }
    diffuseColor.rgb = paint;
    rough = .9+.07*breach-.055*fill;
    relief = .033+.085*breach;
  } else if (finish == ${STONE} || finish == ${BASE} || finish == ${PANEL}) {
    bool plinth = finish == ${BASE};
    bool panel = finish == ${PANEL};
    float grain = panel ? .76 : (plinth ? 1.64 : .55);
    diffuseColor.rgb *= 1.+grain*age+.082*lime.b;
    rough = panel ? .72 : .85;
    relief = grain*.058;
    if (q.x+q.z>.04 && q.y+q.w>.04) {
      float margin = min(edge.x,edge.y) + (plinth ? .032*grit.b : .0);
      float border = 1.-smoothstep(-pixel*.4,.018+pixel*.5,margin);
      diffuseColor.rgb *= 1.-border*(plinth ? .56 : .33);
      diffuseColor.rgb *= 1.+.19*exp(-abs(q.w-.022)*108.);
      if (panel) {
        float seam = exp(-edge.x*7.) + exp(-q.w*8.);
        float dust = texture2D(uMortar,st*vec2(.15,.012)).r;
        diffuseColor.rgb *= 1.-.22*seam*dust;
      }
    }
    if (plinth) {
      float ground = 1.-smoothstep(.51,.91,y+.13*fleck.b+.10*mottling.r);
      diffuseColor.rgb *= mix(vec3(1.),vec3(.39,.43,.37),ground);
      damp += .27*ground+.18*wet;
    }
  } else if (finish == ${CLAY}) {
    // Tile troughs hold moisture after the crowns begin to dry.
    float pool = clamp(.52+.92*age+.47*lime.g-.39*up,0.,1.);
    damp = wet*(.6+.4*pool);
    rough = .73+.16*fleck.g;
    relief = .071;
    diffuseColor.rgb *= 1.+1.19*age+.13*lime.b-.16*pool;
    coat = smoothstep(.32,.68,up+age*.6)*snowCover;
  } else if (finish == ${ZINC}) {
    float oxide = smoothstep(-.06,.39,mottling.r+fleck.g*.31);
    diffuseColor.rgb *= mix(vec3(.89,.92,.97),vec3(1.23,1.21,1.11),oxide) + .47*age;
    rough = .32+.23*oxide;
    damp = .86*wet;
    relief = .015;
  } else {
    diffuseColor.rgb *= 1.+.34*age;
  }
  diffuseColor.rgb *= 1.-.32*damp;
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.86,.91,.98),coat);
`;
