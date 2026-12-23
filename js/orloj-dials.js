// Prague's astrolabe and calendar. The painted scales are geometry in the
// landmark batch, in front of enamel. All depths below are in metres.
import { dialTools, polar, TAU } from './tower-dial.js';

const brass = 0xc28f43, gilt = 0xe9bc68, leaf = 0xffdf8d, iron = 0x221f21;
const origin = [0,0], zodiacCentre = [-.113,-.165], zodiacRadius = .478;
// Each pair is an (x,y) point on a 6 by 9 grid. A space lifts the pen.
const digits = [
  '30020739676230', '023039 1959', '023062650969', '00306234663909',
  '500666 5059', '60000434663909', '603004073967643404',
  '006029', '300234673907346230', '093965623002053565',
];

// A short stroke alphabet for the angular Old Bohemian hour numerals.
function numeral(d, n, a, r, h, v, colour) {
  const num = String(n);
  for (let j = 0; j < num.length; j++) {
    const at = (x,y) => polar(a, r+h*(.5-y/9), (j-(num.length-1)/2)*h*.86 + h*(x-3)/10);
    for (const part of digits[+num[j]].split(' ')) {
      let prev;
      for (let i=0; i<part.length; i+=2) {
        const p = at(+part[i],+part[i+1]);
        if (prev) d.stroke(prev,p,h*.114,v,colour);
        prev = p;
      }
    }
  }
}

function sky(d) {
  // A pair of intersecting discs gives the curved horizon and the night cap.
  const R = .774;
  function cap(cy, r, v, hex) {
    const y = (R*R+cy*cy-r*r)/(2*cy);
    const a = Math.acos((y-cy)/r), b = Math.acos(-y/R), pts = [];
    for (let i=0;i<=36;i++) {
      const t = (i/18-1)*a;
      pts.push([r*Math.sin(t),cy+r*Math.cos(t)]);
    }
    for (let i=1;i<32;i++) pts.push(polar(Math.PI+(i/16-1)*b,R));
    d.plate(pts,v,hex);
  }
  d.disk(origin,R,.14,0x275674,80);
  cap(-.62,.825,.15,0x9e4936);
  cap(-.51,.611,.162,0x151724);
  d.disk(origin,.318,.174,0x39657b,48);
  for (const r of [.318,.493,.773]) d.turn(origin,[[r-.007,.185],[r,.185,gilt]],64);
  // Unequal hours across the daylight segment, meeting the tropics.
  for (let i=-5; i<=5; i++) {
    const arc = t => polar(i*(.188+.145*t),.323+.447*t);
    for (let j=0; j<6; j++) d.stroke(arc(j/6),arc((j+1)/6),.007,.196,gilt);
  }
  for (let i=1;i<=12;i++) numeral(d,i,(i-6.5)*.298,.693,.057,.206,iron);
  d.disk(origin,.186,.203,0x947047,32);
  for (const r of [.087,.137,.188]) d.turn(origin,[[r-.009,.214],[r,.214,leaf]],32);
  d.marks(12,0,.185,.008,.221,leaf);
}

// Each zodiac sign is drawn in its own tangent plane around the eccentric.
const zodiac = [
  [[[-4,3],[-3,5],[-1,4],[0,-5],[1,4],[3,5],[4,3]]],
  [[[-4,5],[-2,2],[2,2],[4,5]],[[0,2],[3,0],[3,-3],[0,-5],[-3,-3],[-3,0],[0,2]]],
  [[[-4,5],[0,4],[4,5]],[[-4,-5],[0,-4],[4,-5]],[[-2,4],[-2,-4]],[[2,4],[2,-4]]],
  [[[4,3],[0,5],[-4,3],[-4,0],[-1,0],[-1,3],[-3,3]],[[-4,-3],[0,-5],[4,-3],[4,0],[1,0],[1,-3],[3,-3]]],
  [[[-3,0],[-4,-3],[-1,-4],[0,-2],[-2,3],[0,5],[3,4],[3,1],[1,-4],[3,-5],[4,-3]]],
  [[[-5,4],[-4,3],[-4,-3],[-2,4],[0,-3],[1,4],[2,-3],[4,1],[3,3],[1,-4],[4,-5]]],
  [[[-5,-4],[5,-4]],[[-5,-1],[-2,-1],[-3,2],[0,5],[3,2],[2,-1],[5,-1]]],
  [[[-5,5],[-4,-4],[-2,4],[-1,-4],[1,4],[2,-3],[4,-4],[5,-2]]],
  [[[-4,-5],[4,4],[0,4]],[[4,4],[4,0]],[[-4,1],[1,-4]]],
  [[[-5,4],[-3,3],[-2,-3],[1,5],[1,-2],[3,-4],[5,-2],[4,0],[1,-1],[-1,-5]]],
  [[[-5,1],[-2,4],[0,2],[3,4],[5,2]],[[-5,-4],[-2,-1],[0,-3],[3,-1],[5,-3]]],
  [[[-4,5],[-2,2],[-2,-2],[-4,-5]],[[4,5],[2,2],[2,-2],[4,-5]],[[-5,0],[5,0]]],
];

function ecliptic(d) {
  const center = zodiacCentre;
  const at = (a,r,w=0) => {const [x,h]=polar(a,r,w);return [center[0]+x,center[1]+h];};
  for (let j=0;j<4;j++) d.stroke(center,at(.39+j*Math.PI/2,.447),.019,.238,0x4a382c);
  d.turn(center,[[.397,.222],[.406,.268,brass],[.419,.28,leaf],[.538,.28,iron],
    [.548,.29,gilt],[.59,.29,0x6a4830],[.6,.295,leaf],[.604,.227,brass]],72);
  for (let i=0;i<12;i++) {
    const a = (i+.21)*TAU/12;
    d.stroke(at(a,.414),at(a,.597),.01,.304,leaf);
    const symbol = ([x,y])=> at(a+TAU/24,zodiacRadius+.009*y,.011*x);
    for (const path of zodiac[i]) for(let j=1;j<path.length;j++)
      d.stroke(symbol(path[j-1]),symbol(path[j]),.011,.305,leaf);
  }
  d.marks(120,.548,.59,.009,.308,leaf,0,center);
}

export function astroDial(S,y,r) {
  const d = dialTools(S,y,r);
  d.turn(origin,[[.766,.132],[.779,.20,brass],[.79,.21,leaf],[.866,.21,0x2d343a],
    [.879,.221,leaf],[.973,.221,0x181a20],[.986,.245,gilt],[1,.205,0x503b29],[1.005,.014,iron]],96);
  sky(d);
  d.numerals(24,.826,.063,.008,.227,leaf);
  for (let i=0;i<24;i++) {
    const a=(i-.23)*TAU/24;
    numeral(d,(i+17)%24+1,a,.927,.076,.24,leaf);
    const mark = a+TAU/48;
    d.plate([polar(mark,.91),polar(mark,.927,.012),polar(mark,.944),polar(mark,.927,-.012)],.24,brass);
  }
  ecliptic(d);
  // Static arrangement. Both carriers pass through the axle and place their
  // symbols on the eccentric ring; the small star marks sidereal time.
  for (const [a,moon] of [[.76,false],[2.72,true]]) {
    const z=moon ? .34 : .392;
    const [dx,dy] = zodiacCentre;
    const dot = dx*Math.sin(a)+dy*Math.cos(a);
    const dist = dot+Math.sqrt(zodiacRadius**2-dx**2-dy**2+dot**2);
    const c=polar(a,dist);
    d.hand(a,moon ? .77 : .966,.024,z,moon?0x29221e:brass,.232);
    d.stroke(polar(a,0),polar(a,moon ? .75 : .952),.011,z+.01,moon?0x8e816b:leaf);
    if (moon) {
      d.turn(c,[[0,z+.102],[.038,z+.092,0xd1d4d0],[.064,z+.058,0x90887b],[.071,z+.006,0x292930]],16);
      d.disk([c[0]+.018,c[1]+.01],.053,z+.105,0x302d33);
    } else {
      // Same UV flag as the finials: the facets of the gilt sun reflect
      // the sky, while the much finer painted numerals stay matte.
      const accent = S.k.s.uv1.length;
      for(let j=0;j<16;j++) {
        const p=(a,r)=>[c[0]+Math.sin(a)*r,c[1]+Math.cos(a)*r],b=j*TAU/16;
        d.plate([p(b-.25,.052),p(b,j%2 ? .091 : .117),p(b+.25,.052)],z+.026,leaf);
      }
      d.turn(c,[[0,z+.103],[.041,z+.087,leaf],[.066,z+.052,gilt],[.069,z+.012,brass]],20);
      for (let i=accent+1; i<S.k.s.uv1.length; i+=2) S.k.s.uv1[i]=1;
      for(let j=0;j<4;j++) d.stroke(polar(a,.845,(j-1)*.014),polar(a,j===1 ? .961 : .898,(j-1)*.014),.012,z+.018,leaf);
    }
  }
  d.stroke(origin,polar(-.43,.754),.017,.322,iron);
  const [x,h]=polar(-.43,.75);
  for(let i=0;i<3;i++){
    const a=i*TAU/6;
    d.stroke([x+.048*Math.sin(a),h+.048*Math.cos(a)],[x-.048*Math.sin(a),h-.048*Math.cos(a)],.014,.338,gilt);
  }
  d.turn(origin,[[0,.478],[.021,.467,leaf],[.042,.435,brass],[.047,.25,iron]],14);
}

// Mánes plate: a blue date track, twelve seasonal scenes around a second
// set of smaller roundels, the walled city with three towers in the middle.
export function calendarDial(S,y,r) {
  const d = dialTools(S,y,r);
  const parchment = 0xe7be79, red = 0x7d3423;
  d.turn(origin,[[0,.165],[.263,.165,0x522f2a],[.277,.17,gilt],[.794,.17,0x583526],
    [.809,.184,gilt],[.968,.184,0x56697d],[1,.215,0x292831]],80);
  d.marks(365,.836,.949,.005,.198,0x354153);
  const robes = [0x6a3645,0xa65031,0x3e555e,0x802a25,0x6f7442,0xce8739];
  for(let i=0;i<12;i++){
    const a=TAU*i/12;
    const c=polar(a,.635), e=polar(a+TAU/24,.394);
    d.disk(c,.163,.203,gilt,20);
    d.disk(c,.15,.216,i%3 ? parchment : 0xe4c89e,18);
    const at = (x,h) => polar(a,.635+h,x);
    d.plate([at(-.144,-.01),at(.145,.022),at(.117,-.09),at(.055,-.133),
      at(-.041,-.141),at(-.122,-.082)],.227,i%2 ? 0x814229 : 0x79613e);
    for(const s of [-1,1]){
      const x=s*.05, lean=.02*Math.cos(i*4+s);
      d.plate([at(x-.04,-.092),at(x+lean-.019,.04),at(x+lean+.018,.035),at(x+.032,-.082)],.24,robes[(i+s+1)%6]);
      d.disk(at(x+lean,.062),.025,.252,0x754028,7);
      d.stroke(at(x+lean,.028),at(0,.028*s),.016,.26,0xd18d56);
    }
    d.disk(e,.099,.206,parchment,12);
    const p = ([x,h]) => polar(a+TAU/24,.394+.013*h,.012*x);
    for (const path of zodiac[i]) for(let j=1;j<path.length;j++)
      d.stroke(p(path[j-1]),p(path[j]),.012,.223,red);
    for(const r of [.225,.488,.796]) {
      const t = r===.488 || r===.796 ? a+TAU/24 : a;
      d.plate([polar(t,r-.026),polar(t,r,.018),polar(t,r+.026),polar(t,r,-.018)],.261,leaf);
    }
  }
  d.disk(origin,.17,.208,gilt,24);
  d.disk(origin,.159,.219,red,24);
  for(const x of [-.088,0,.088]){
    const h = x===0 ? .12 : .095;
    d.plate([[x-.028,-.043],[x-.028,h-.03],[x,h],[x+.028,h-.03],[x+.028,-.043]],.23,leaf);
    d.stroke([x,0],[x,h-.044],.016,.245,iron);
  }
  d.plate([[-.13,-.018],[.13,-.018],[.089,-.116],[0,-.153],[-.089,-.116]],.253,gilt);
  d.plate([[-.028,-.137],[-.028,-.081],[0,-.053],[.028,-.081],[.028,-.137]],.27,red);
  d.plate([[-.027,.985],[0,.855],[.027,.985]],.28,leaf);
}
