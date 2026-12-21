// The carriageway's own metre grid turns with the street. Use it for
// machine cuts and stone courses, wrapped world metres for loose aggregate.
import { ROAD_FINISH as F } from './prague-streets.js';

export const PRAGUE_ROAD_VERTEX = `
  float roadCode = mod(uv1.y, .5) * 32.;
  vPragueRoad = vec3(uv1.x * 1024., floor(fract(roadCode) * 320. + .5) * .1, floor(roadCode));
  if (roadCode >= 1.) vAcross = step(.5, uv1.y);`;

export const PRAGUE_ROAD_GLSL = `
  varying vec3 vPragueRoad;
  // Soft coverage of a strip with half-width r in metres.
  float prgLine(float d, float r, float px) {
    return clamp((r + .5*px - abs(d))/px, 0., min(1., 2.*r/px));
  }

  // Courses laid parallel to the kerb, worn wheel paths and the darker
  // stones in the drainage channel. Keep the existing granite relief.
  void prgSetts(inout vec3 c, inout float polish, vec2 st, float edge, float style, vec2 px, vec2 lanes) {
    float old = 1.-step(.5, abs(style-${F.oldGranite}.));
    float paving = step(${F.paving}.-.5, style);
    float wear = atcNoise(st*vec2(.18,.44));
    float track = abs(fract((lanes.x-.25)*16.)-.5);
    float wheel = (1.-smoothstep(.06,.17,abs(track-.24)))*step(.01,lanes.y);
    vec3 base = mix(vec3(.94,.94,.95), vec3(.79,.74,.68), old);
    base *= .93+.18*wear+.09*wheel;
    float width = mix(.23,.36,old);
    float channel = 1.-smoothstep(width-.01,width+.01+px.y,edge);
    float course = mix(.31,.185,old);
    float row = floor(edge/course);
    float joint = prgLine(edge-width,.013,px.y);
    float along = st.x + .5*course*row;
    float head = prgLine(mod(along,course)-course*.5,.007,px.x);
    float stone = atcHash(vec2(floor(along/course+.5), row));
    float close = 1.-smoothstep(.04,.22,px.x);
    float seam = max(joint,channel*max(head*close,old*prgLine(edge-course,.009,px.y)));
    base *= 1.-.44*seam-.25*channel+.42*channel*(stone-.5)*close;
    c *= mix(base, base*vec3(1.09,1.04,.97), paving);
    polish += .18*wheel+.08*channel;
  }

  // Intermittent fatigue fractures near older joins. Distort the boundaries
  // before measuring the fissure so the fine forks follow the coarse ones.
  float prgFatigue(vec2 st, vec2 grit, float px, float tired) {
    float damage = smoothstep(.54-.19*tired,.75-.17*tired,atcNoise(st*vec2(.34,.62)+5.));
    if (damage < .01) return 0.;
    vec2 shift = vec2(atcNoise(st*1.9),atcNoise(st*2.7+21.));
    vec2 p = st*vec2(.67,1.05) + .27*shift + vec2(.09,.022)*(grit-.5);
    float d = atcCrack(p);
    float split = prgLine(d, .008+.011*grit.y, px*1.55);
    if (tired>.5 && damage>.55) {
      float branches = atcCrack(2.42*p+3.4);
      split = max(split, .76*prgLine(branches,.017,px*3.)*smoothstep(.55,.93,damage));
    }
    return damage * split;
  }

  // Irregular lengths of bituminous sealant, some along a roller seam,
  // some across the road. They end under newer repair asphalt.
  float prgSeal(vec2 st, vec2 grit, vec2 px) {
    float run = floor(st.x/8.7);
    float r = atcHash(vec2(run,12.));
    float where = mod(st.x,8.7) - 1.1 - 6.4*r;
    float bend = .58*(atcNoise(st*vec2(.32,1.2))-.5)
               + .115*(atcNoise(st*4.9)-.5) + .021*(grit.y-.5);
    float reach = smoothstep(.33,.56,atcNoise(st*vec2(.16,.42)+7.));
    float crossCut = prgLine(where + bend + .12*st.y*(r-.5), .018+.018*r, px.x);
    float gap = atcNoise(st*vec2(.23,.5)+21.);
    float lengthwise = prgLine(st.y - .92 + bend, .019+.011*grit.x, px.y);
    return max(crossCut*reach, lengthwise*smoothstep(.57,.74,gap));
  }

  // A cutout per selected stretch, with asymmetric lengths, offsets and
  // colour. Utility trenches run parallel to a kerb, then turn across it.
  vec2 prgCut(vec2 st, float hw, vec2 grit, float style, vec2 px) {
    bool trench = style == ${F.trench}.;
    float span = trench ? 39. : 12.8;
    float slot = floor(st.x/span);
    float pick = atcHash(vec2(slot, floor(hw*5.+.5)));
    if (!trench && pick < (style == ${F.used}. ? .77 : .29)) return vec2(0.);
    float a = atcHash(vec2(slot,9.3)), b = atcHash(vec2(7.5,slot));
    float halfWidth = min(.55*hw, trench ? .32+.29*b : .42+.97*a);
    float side = pick > .5 ? 1. : -1.;
    float centre = side*(hw-halfWidth-.24)*(trench ? .74 : .08+.89*b);
    float s = mod(st.x,span) - span*.5;
    float lengthM = trench ? 10.+7.*a : .7+2.9*b;
    float offset = (a-.5)*(span-2.*lengthM-1.);
    vec2 dist = abs(vec2(s-offset,st.y-centre)) - vec2(lengthM,halfWidth);
    if (trench) {
      // Service branch to the pavement.
      vec2 branch = vec2(abs(s-offset-lengthM*.62)-.36, side*(centre-st.y));
      if (max(branch.x,branch.y)<max(dist.x,dist.y)) dist = branch;
    }
    float rough = .055*(grit.r-.5)+.019*(grit.g-.5);
    float d = max(dist.x,dist.y)+rough;
    float fp = dist.x>dist.y ? px.x : px.y;
    return vec2(1.-smoothstep(-.5*fp,.5*fp,d),prgLine(d,.026+.012*b,fp));
  }

  void prgStreet(inout vec3 c, inout float polish, inout float bump, vec2 lanes, float distanceM) {
    float style = floor(vPragueRoad.z+.5);
    float hw = vPragueRoad.y;
    vec2 st = vec2(vPragueRoad.x,(2.*vAcross-1.)*hw);
    vec2 px = max(fwidth(st),vec2(.002));
    float edge = hw-abs(st.y);
    float nearK = 1.-smoothstep(27.,62.,distanceM);
    if (nearK<=0.) return;
    vec3 original = c;
    float smoothK = 0.;
    if (style >= ${F.granite}.) {
      prgSetts(c,smoothK,st,edge,style,px,lanes);
    } else {
      bool fresh = style == ${F.new}.;
      float tired = style == ${F.worn}. ? 1. : 0.;
      float aged = step(${F.patched}.-.5,style);
      float fine = 1.-smoothstep(.046,.16,max(px.x,px.y));
      // The green channel varies over 14 mm. Finer jitter made a walking
      // view break the edges of a fissure into isolated dots.
      vec2 grit = texture2D(uBanks,vWorldXZ*.28).rg;
      float irregular = .013*(grit.r-.5);
      float bitumen = 0.;
      float margin = smoothstep(.01,.22,lanes.y);
      float band = abs(fract((lanes.x-.25)*16.+.5)-.5);
      float join = prgLine(band+irregular,.006,px.y*.32)*margin;
      float rinse = (1.-smoothstep(.13,.4,edge))*margin;
      if (fresh) {
        c *= vec3(.72,.74,.76)*(1.-.26*join+.095*grit.g);
        smoothK = .105;
      } else {
        c *= mix(vec3(1.,.98,.96),vec3(1.24,1.16,1.07),aged);
        c *= 1.+.10*tired+.31*(grit.g-.5)*fine-.16*join;
        vec2 cut = prgCut(st,hw,grit,style,px);
        float seal = prgSeal(st,grit,px)*fine*(.55+.45*aged);
        float split = 0.;
        if (aged>.5 && fine>.001 && cut.x<.99)
          split = prgFatigue(st,grit,max(.003,min(px.x,px.y)),tired)*fine;
        bitumen = max(cut.y,seal*(1.-cut.x));
        c *= 1.-.79*split*(1.-cut.x);
        vec3 repair = vec3(.48,.49,.51) * (1. + .27*(grit.r-.5));
        c *= mix(vec3(1.),repair,cut.x);
        c *= 1.-.69*bitumen;
        smoothK = .32*bitumen+.13*cut.x-.11*split;
        bump *= 1.-nearK*(.57*bitumen+.23*cut.x);
      }
      // A dust line against the dark run-off channel, interrupted at junctions.
      float gritLine = prgLine(edge-.26+irregular,.024,px.y)*margin;
      c *= 1.-.29*rinse + vec3(.41,.32,.21)*gritLine;
    }
    c = mix(original,c,nearK);
    polish += nearK*smoothK;
  }`;
