import { portrait, shirt } from './people/portrait.js';

// Fixed atlas islands of the game's knitted cardigan and skirt. Leave
// cuffs, collar, hands, jewellery and face texture alone.
export const fabric = `
uniform vec4 seamFit;
uniform vec3 seamDye;
uniform vec3 seamTop, seamSkirt, seamHair;
uniform vec3 seamEl, seamEr, seamHl, seamHr, seamPivot;
float seamShadow(vec3 p, vec3 a, vec3 b) {
  vec3 axis = b-a;
  vec3 q = p - a - axis * clamp(dot(p-a,axis)/max(.0001,dot(axis,axis)),0.,1.22);
  return 1.-smoothstep(.048,.151,length(q));
}
float seamLine(float d, float width, float aa) {
  return 1.-smoothstep(max(.0,width-aa),width+aa,abs(d));
}
vec3 blockPrint(vec2 p, float aa) {
  // Diagonal repeats, alternating sprigs of sage and madder flowers.
  p.x += .38*p.y;
  vec2 cell = floor(p);
  vec2 q = fract(p) - .5;
  float alternate = mod(cell.x + cell.y,2.);
  q.x *= alternate*2.-1.;
  float stem = seamLine(q.x-.35*q.y-.04*sin(8.*q.y),.021,aa);
  vec2 leaf = q - vec2(.11,-.13);
  float olive = length(vec2((leaf.x+leaf.y)*.65,(leaf.x-leaf.y)*1.78));
  vec2 bud = q - vec2(.09,.16);
  float petals = length(bud) - .047*cos(5.*atan(bud.y,bud.x));
  vec3 tint = mix(vec3(1.),vec3(.21,.32,.18),max(stem,1.-smoothstep(.115-aa,.16+aa,olive)));
  tint = mix(tint, mix(vec3(.64,.19,.09),vec3(.95,.48,.21),alternate),1.-smoothstep(.18-aa,.22+aa,petals));
  return mix(tint,vec3(.23,.095,.04),1.-smoothstep(.045,.07+aa,length(bud)));
}
`;

export const finish = `
  vec3 rest = vSeamBind.xyz;
  vec2 clothUV = vSeamUV;
  float x = abs(rest.x), y = rest.y, z = rest.z;
  float hip = seamFit.x, neck = seamFit.y;
  float rise = (y-hip)/(neck-hip);
  float pixel = clamp(length(fwidth(rest)),.0001,.04);
  vec3 dyed = diffuseColor.rgb;
  float luma = dot(dyed,vec3(.26,.64,.10));
  float relief = 0.;
  float rough = roughnessFactor;
  if (vSeamBind.w < .5) {
    float panel = 1.-smoothstep(.14,.20,x);
    float trunk = smoothstep(.015,.14,rise)*(1.-smoothstep(.8,1.,rise))*panel;
    float skin = smoothstep(.023,.105,dyed.r-dyed.g) * smoothstep(.013,.06,dyed.g-dyed.b);
    if (seamCut.x > .5) {
      float u = abs(clothUV.x-.285714);
      bool wool = (u < .097 && clothUV.y < .619) ||
        (clothUV.y > .234 && clothUV.y < .404 && u < .255);
      if (wool && dyed.r > dyed.b*.98) {
        vec3 printDye = seamTop;
        if (seamDye.z > .5) printDye *= blockPrint(clothUV*vec2(23.,17.),min(.19,pixel*4.2));
        if (seamDye.y == 3.) {
          // A dark silk edge following the opening of the cardigan.
          float lapel = abs(x - .018 - .090*smoothstep(1.21,1.43,y));
          if (z < .0) printDye *= 1.-.56*seamLine(lapel,.007,pixel*.38);
        }
        dyed = printDye * clamp(luma*2.15,.22,1.52);
      } else if (u > .097 && clothUV.y > .409 && clothUV.y < .601) {
        dyed = seamSkirt * clamp(luma*24.,.25,1.75);
      } else if (y < .09 && luma < .04) {
        dyed += seamHair * .56;
      }
    } else if (seamDye.x > .5) {
      // Only a light tint on other photographed garments. The rest-pose
      // bounds keep the dye clear of hands, shins and décolletage.
      float cloth = max(trunk, panel*smoothstep(.57,.74,y/hip)*(1.-smoothstep(.98,1.04,y/hip)));
      vec3 hue = y > hip ? seamTop : seamSkirt;
      dyed *= mix(vec3(1.),.43 + hue*1.35,cloth*(1.-skin)*.78);
    }
    // A soft moving shadow from cuffs and hands on the waist or lap.
    float contact = max(seamShadow(vSeamPos,seamEl,seamHl),seamShadow(vSeamPos,seamEr,seamHr));
    float chin = 1.-smoothstep(.092,.235,length(vSeamPos-seamPivot));
    float armpit = seamLine(x-seamFit.z*.86,.044,.058)*seamLine(y-seamFit.w+.115,.06,.085);
    float inside = (1.-smoothstep(.01,.09,x))*smoothstep(.42,.82,y/hip)*(1.-smoothstep(.96,1.04,y/hip));
    dyed *= 1.-.45*contact*panel-.37*chin-.38*armpit-.29*inside;
    float creases = 75.*(y-hip) + 1.6*sin(rest.x*19.+.38) + 6.*z + contact*1.6;
    float bunch = (1.-smoothstep(.03,.46,rise))*smoothstep(.01,.09,rise)*panel;
    float fold = sin(creases) + .37*sin(creases*1.87+1.4);
    relief += .0028 * fold * bunch;
    dyed *= 1.+.118*fold*bunch;
    if (seamCut.w > .5) {
      // The sailor shirt and chino shorts have distinct hems. Keep the
      // original stripes, piping, logos and texture coordinates.
      float waist = y-.969-.014*cos(21.*rest.x);
      float hem = seamLine(waist,.006,pixel*.6)*panel;
      float shade = seamLine(waist+.013,.012,.018)*panel;
      float collar = seamLine(y-1.49+.045*cos(x*14.),.007,pixel*.46)*panel;
      float shoulder = smoothstep(1.25,1.36,y)*seamLine(x-.187+(y-1.415)*.49,.004,pixel*.56);
      float drape = sin(73.*y+30.*x+41.*z)*seamLine(x-.13,.023,.058)*seamLine(y-1.24,.07,.092);
      float seam = seamLine(y-.526+.022*cos(23.*rest.x),.006,pixel*.55)*panel;
      float tuck = smoothstep(.51,.68,y)*(1.-smoothstep(.76,.958,y))*panel;
      float pleat = sin(x*72.+5.*y + 1.6*cos(29.*y));
      dyed *= (1.-.41*shade+.16*hem-.21*collar-.32*shoulder-.24*seam+.086*tuck*pleat+.096*drape);
      relief += .0017*(hem+collar+shoulder+seam+tuck*pleat+1.4*drape);
      dyed *= vec3(1.065,1.032,.985);
    }
    ${shirt}
    rough = mix(rough,.66,skin);
  } else {
    float hair = max(step(1.5,vSeamBind.w),(1.-smoothstep(.008,.045,luma))*smoothstep(neck+.14,neck+.22,y));
    if (seamCut.x>.5 && z>.12 && clothUV.y>.39) hair = 1.;
    if (seamDye.x>.5) {
      float roots = smoothstep(neck+.013,neck+.124,y) * smoothstep(-.04,.013,z);
      float tint = max(hair,roots*(1.-smoothstep(.027,.11,luma)));
      dyed = mix(dyed, seamHair * clamp(.14+luma*30.,.22,1.58),tint*.84);
    }
    float locks = sin(rest.x*225.+rest.z*116.+1.9*sin(67.*y));
    dyed *= 1.+hair*(.14+.15*locks);
    rough = mix(rough,.66+.056*locks,hair);
    relief += hair * .00068*locks;
    ${portrait}
  }
  diffuseColor.rgb = mix(diffuseColor.rgb,dyed,seamStrength);
  roughnessFactor = mix(roughnessFactor,rough,seamStrength);
  // Screen-space differential of the relief in the surface tangent frame.
  // Fade fine folds before they shrink to a pixel in the distance.
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec3 sx = cross(dy,normal), sy = cross(normal,dx);
  float det = dot(sx,dx);
  vec3 slope = (sx*dFdx(relief)+sy*dFdy(relief))*sign(det)/max(abs(det),1.e-8);
  normal = normalize(normal-seamStrength*(1.-smoothstep(.006,.026,pixel))*slope/max(1.,length(slope)*1.8));
`;
