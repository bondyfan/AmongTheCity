import { Color } from 'three';
import { ease, mix } from '../paths.js';

// Height, half width, muzzle and back of the skull, in head space.
const profile = [
  [-.063,.008,.040,.026],[-.059,.024,.059,.006],
  [-.051,.039,.069,-.021],[-.040,.054,.074,-.039],
  [-.029,.066,.074,-.052],[-.017,.072,.070,-.060],
  [-.005,.074,.066,-.064],[.009,.070,.062,-.067],
  [.023,.068,.060,-.065],[.037,.063,.055,-.059],
  [.050,.054,.043,-.050],[.060,.039,.029,-.039],
  [.066,.018,.010,-.022],[.067,.004,-.002,-.009],
];
function section(y) {
  let i = 1;
  while (i<profile.length-1 && y>profile[i][0]) i++;
  const a = profile[i-1], b = profile[i];
  return a.map((v,k)=>mix(v,b[k],(y-a[0])/(b[0]-a[0])));
}

// Form the two whisker pads, nasal bridge and recessed sockets in the
// same continuous surface. Lids and whisker roots sample that surface.
function depth(x,y,c,front,back) {
  const u = Math.abs(x);
  const pad = Math.exp(-(((u-.020)/.017)**2+((y+.030)/.014)**2));
  const nose = Math.exp(-((x/.012)**2+((y+.013)/.019)**2));
  const socket = Math.exp(-(((u-.030)/.019)**2+((y-.005)/.013)**2));
  return mix(back,front,.5+.5*c)+Math.max(0,c)*(.011*pad+.009*nose-.006*socket);
}
function surface(x,y) {
  const [,w,front,back] = section(y);
  return depth(x,y,Math.sqrt(Math.max(0,1-(x/w)**2)),front,back);
}

const honey = new Color(0xe4a162), rust = new Color(0x783c21);
const ivory = new Color(0xffefd7), tawny = new Color(0xf5c381);
function skull(skin,head,mobile) {
  const color = new Color(), h = head.position, n = mobile ? 40 : 66;
  const rows = Array.from({length:n+1},(_,i)=>section(mix(-.063,.067,i/n)));
  skin.sweep(rows.length,mobile ? 64 : 104,(i,s,c,v)=>{
    const [y,w,front,back] = rows[i], x = w*s;
    const z = depth(x,y,c,front,back);
    const u = Math.abs(x), face = ease(c,.14,.67);
    const brows = Math.hypot((u-.031)/.022,(y-.005)/.016);
    const fleck = .0013*Math.sin(x*591+y*203);
    const stripe = Math.cos(315*u+1.6*Math.sin(81*y)+fleck*350);
    const crown = ease(y,.019,.044)*ease(stripe,-.16,.60);
    const cheek = ease(u,.041,.054)*(1-ease(Math.abs(y+.004),.016,.031))
      * ease(Math.cos(355*y-70*z+fleck*174),.18,.74);
    const blaze = 1-ease(u+fleck,.004,.010);
    const muzzle = 1-ease(y+.56*u+fleck,-.013,-.007);
    color.copy(honey).lerp(tawny,face*.43)
      .lerp(rust,.87*Math.max(crown,cheek))
      .lerp(ivory,Math.max(face*blaze*(1-ease(y,-.002,.019)),muzzle*ease(c,-.2,.53)))
      .lerp(ivory,face*.65*(1-ease(brows,.98,1.32)))
      .lerp(rust,face*.90*(1-ease(brows,.73,1.01)));
    skin.vertex(x,h.y+y,-h.z-z,color,head.slot,(y+.063)*7,v*1.52);
  });
}

function pinna(skin,joint,head,side,mobile) {
  const ear = joint('Ear',side*.045,.032,-.004,head);
  const color = new Color(), flesh = new Color(0xdd8e79);
  const count = mobile ? 12 : 20;
  const {y,z} = head.position;
  // A dished front with a rolled pale lip and a convex furry back.
  skin.sweep(count+1,mobile ? 20 : 32,(i,s,c,v)=>{
    const t = i/count;
    const w = .001+.032*(1-t**1.45);
    const x = side*(.044+.022*t) + w*s;
    const rim = ease(Math.abs(s),.52,.88);
    const front = .004+.014*rim;
    const dz = .002-.019*t + (c>0 ? front : .022)*c*(1-.89*t);
    const inside = ease(c,.16,.56)*ease(t,.10,.34)*(1-ease(t,.78,.96));
    color.copy(honey).lerp(rust,.3+.47*t)
      .lerp(ivory,ease(c,.07,.27)*rim*.8)
      .lerp(flesh,inside*(1-.77*rim)).multiplyScalar(.64+.36*ease(t,.15,.65));
    skin.vertex(x,y+.021+.092*t,-z-dz,color,[head.slot,ear.slot,ease(t,0,.24)],t*.74,v*.56);
  });
  return ear;
}

function features(skin,head,ears,mobile) {
  const h = head.position;
  function line(color,points,bone=head.slot) {
    skin.tube(points.map(([x,y,z,r])=>[x,h.y+y,-h.z-z,r,r,color,bone]),5);
  }
  function dot(color,x,y,z,w,r,d) {
    skin.oval(x,h.y+y,-h.z-z,w,r,d,color,head.slot,8);
  }
  const dark = 0x4b2c26;
  // Soft triangular nose leather, philtrum and split lip.
  skin.tube([
    [0,h.y-.015,-h.z-.076,.008,.004,0xb96557,head.slot],
    [0,h.y-.018,-h.z-.079,.011,.005,0xe68c7f,head.slot],
    [0,h.y-.021,-h.z-.080,.009,.005,0xd87868,head.slot],
    [0,h.y-.026,-h.z-.078,.002,.003,dark,head.slot],
  ],14);
  line(dark,[[-.0001,-.025,.080,.0011],[0,-.035,.078,.00085]]);
  for (const [i,s] of [-1,1].entries()) {
    dot(dark,.006*s,-.020,.083,.0026,.0014,.0015);
    line(dark,[0,.005,.010,.016,.023].map((u,j)=>{
      const y = [-.035,-.038,-.039,-.039,-.037][j];
      return [u*s,y,surface(u,y)+.00065,j===4 ? .0003 : .001];
    }));
    // Both rows of vibrissae taper away from the face. Let the ends
    // droop unevenly, with shorter guard hairs above the eye and ear.
    const count = mobile ? 5 : 8;
    for (let k=0;k<count;k++) {
      const t = k/(count-1), x = .019+.006*(k%3), y = -.022-.013*t;
      const z = surface(x,y);
      dot(0x67412d,x*s,y,z,.00125,.00115,.0011);
      line(k%3 ? 0xfbe9d1 : 0xd7bba1,[
        [s*x,y,z,.00057],[s*.049,y+.006-.008*t,.084-.002*t,.00053],
        [s*.098,.004-.049*t,.086-.014*t,.0004],
        [s*(.139-.022*t+.006*Math.sin(k*7)),.007-.074*t,.056-.018*t,.00010],
      ]);
    }
    for (let k=0;k<3;k++) {
      const x = .029+.006*k;
      line(0xffe6c6,[[s*x,.027,surface(x,.027),.00046],
        [s*(x+.010),.043,.056,.00034],[s*(x+.030),.067-.007*k,.048,.00008]]);
    }
    const strands = mobile ? 5 : 10;
    for (let k=0;k<strands;k++) {
      const t = k/strands, u = Math.sin(k*24);
      const earHeight = .30+.4*t;
      line(k%3 ? 0xf7debe : 0xac6937,[
        [s*(.064+.004*t),.021+.092*earHeight,.002-.019*earHeight,.0011],
        [s*(.047+.012*t+.005*u),.054+.037*t,.014-.013*t,.0001],
      ],ears[i].slot);
      const y = .003-.037*t;
      line(k%2 ? 0xf3cb97 : 0xc07d41,[
        [s*(.066-.011*t),y,.013,.0024],
        [s*(.077-.009*t+.003*u),y-.010,-.002,.00012],
      ]);
    }
  }
}

// A radial cornea fitted to the sloping cheek. The boundary of the
// pupil dilates inside the iris while the limbal ring stays with the lids.
function eye(skin,joint,head,s,mobile) {
  const cx = s*.0305, cy = .006;
  const lid = joint('Blink',cx,cy,0,head);
  const pupil = joint('Pupil',0,0,0,lid);
  const h = head.position, color = new Color();
  const rings = [
    // horizontal and vertical radii, convexity, pigment, pupil weight
    [.0001,.0001,.0077,0x101416,1],[.0056,.0091,.0065,0x111416,1],
    [.0062,.0094,.0063,0x78652f,1],[.0094,.0102,.0057,0xc0ad57,.55],
    [.0125,.0113,.0045,0xb8bd69,.14],[.0144,.0118,.0030,0x808340,0],
    [.0153,.0122,.0023,0x343b26,0],[.0168,.0134,.0016,0x36211c,0],
    [.0177,.0143,.0001,0x794731,0],[.0180,.0145,-.0012,0xa76635,0],
  ];
  skin.sweep(rings.length,mobile ? 32 : 56,(i,sin,cos)=>{
    const [w,r,d,tint,k] = rings[i];
    const x = cx+w*sin, y = cy+r*cos*(1-.31*sin*sin)+s*.23*w*sin;
    const grain = .17*Math.sin(53*sin+17*cos)+.09*Math.cos(81*cos);
    color.setHex(tint);
    if (i>=2 && i<=5) color.multiplyScalar(.84-.29*cos+grain);
    skin.vertex(x,h.y+y,-h.z-surface(x,y)-d,color,[lid.slot,pupil.slot,k],0,0);
  });
  for (const [dx,dy,r] of [[-.004,.004,.0021],[.004,.003,.00085]]) {
    const x = cx+dx, y = cy+dy;
    skin.oval(x,h.y+y,-h.z-surface(x,y)-.0071,r,r,.0009,0xf5fbff,lid.slot);
  }
  return {lid,pupil};
}

export function makeFace(skin,joint,head,mobile) {
  skull(skin,head,mobile);
  const ears = [-1,1].map(s=>pinna(skin,joint,head,s,mobile));
  features(skin,head,ears,mobile);
  const eyeStart = skin.indices.length;
  const eyes = [-1,1].map(s=>eye(skin,joint,head,s,mobile));
  return {ears,eyes,eyeStart};
}
