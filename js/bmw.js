// G20 saloon, original M Sport nose. Measurements are in the body's local frame.
// All the trim and optics join the existing shared body and lamp buffers.
import { rect, ellipse } from './carbody.js';

export const bmwStyle = {
  wheel: 'star', sweepF: .166, sweepLenF: .66, sweepPow: 2.45, sweepR: .108,
  crown: .029, crease: .855, archGap: .031, fender: .071, ridge: .011,
  gbK: 1.014, gtK: 1.045,
  sts: [
    [-2.35,.143,.657,.739], [-2.30,.139,.719,.84], [-2.19,.137,.755,.923],
    [-1.94,.137,.79,.967], [-1.44,.137,.834,.996], [-.86,.14,.863,.997],
    [-.45,.14,.878,1], [.55,.14,.925,.998], [1.43,.144,.975,1],
    [1.96,.156,.989,.98], [2.26,.179,.987,.922], [2.35,.208,.941,.793],
  ],
};

const sides = [-1, 1];
const steel = { c: [.42,.465,.52], r: .22, m: .72 };
const smoked = { c: [.017,.024,.035], r: .16, m: .32 };
const graphite = { c: [.053,.063,.078], r: .31, m: .56 };
const pewter = { c: [.172,.19,.222], r: .21, m: .57 };
const blue = { c: [.031,.135,.32], r: .15, m: .49 };
const mix = (x,y,t) => x + (y-x)*t;

// Join corresponding points of two polylines. A fresh edge for each bevel
// keeps its highlight sharp. The game mirrors the indicator mesh itself.
function band(soup, mat, rows, gate = 0, signs = sides) {
  for (const sign of signs) {
    let a, b;
    for (const [left, right] of rows) {
      const put = ([x,y,z]) => soup.v(sign*x,y,z,null,mat,gate);
      const u = put(left), v = put(right);
      if (a !== undefined) soup.quad(a,b,v,u,sign*Math.max(0, left[0]-.67)*6,0,-1);
      a = u; b = v;
    }
  }
}

// A pair of rounded openings with a single bridge. The bezel turns inward
// behind a proud outer edge. The bars have a lit side and a dark return.
function kidneys(c,M) {
  const { S, detail } = c;
  const shape = [[.002,.669],[.043,.679],[.174,.684],[.294,.682],[.347,.678],
    [.394,.665],[.427,.644],[.44,.623],[.439,.593],[.421,.55],[.38,.503],
    [.339,.481],[.29,.471],[.102,.462],[.061,.464],[.031,.477],[.014,.504],
    [.007,.531],[.002,.592],[.002,.669]];
  if (c.lod) {
    c.d('front', [[.003,.461],[.332,.475],[.446,.614],[.377,.68],[.003,.68]], M.gloss,
      { mirror:true, h:.3 });
    return;
  }
  const rim = (width,depth) => shape.map(([x,y]) =>
    [mix(x,.21,width),mix(y,.572,width*1.63),S.z0-depth]);
  const ring = (a,b,mat) => band(detail,mat,a.map((p,i)=>[p,b[i]]));
  const lip = rim(0,.019);
  ring(rim(-.026,.001),lip,M.gloss);
  ring(lip,rim(.045,.026),M.chrome);
  ring(rim(.045,.026),rim(.094,.021),steel);
  ring(rim(.094,.021),rim(.131,.008),graphite);
  const inner = rim(.131,.008);
  // A fan would cut back through the curved paint when the nose is swept.
  // Fill the well in short, nearly vertical strips.
  const contour = inner.slice(0,-1);
  const xs = [...new Set(contour.map(p=>p[0]))].sort((a,b)=>a-b);
  const span = (x) => {
    const ys = [];
    for (let k=1; k<inner.length; k++) {
      const [a,y0] = inner[k-1], [b,y1] = inner[k];
      if (x>=Math.min(a,b) && x<=Math.max(a,b) && b!==a) ys.push(mix(y0,y1,(x-a)/(b-a)));
    }
    return [Math.min(...ys),Math.max(...ys)];
  };
  band(detail,M.liner,xs.map(x=>span(x).map(y=>[x,y,S.z0-.008])));
  for (let i=0;i<8;i++) {
    const x = .053 + .044*i;
    const [lo,hi] = span(x);
    const blade = (dx,dz) => [lo,hi].map(y=>[x+dx+.022*(y-.572),y,S.z0-dz]);
    band(detail,M.gloss,[blade(-.013,.008),blade(-.007,.022)]);
    band(detail,steel,[blade(-.007,.022),blade(-.003,.024)]);
    band(detail,pewter,[blade(-.003,.024),blade(.006,.023)]);
    band(detail,M.dark,[blade(.006,.023),blade(.012,.008)]);
  }
  c.d('front',rect(-.012,.528,.012,.67),steel,{eps:.022,h:.18});
}

// Bottom and top rails of one lamp. The relief between projectors is the
// notch cut into the lower lens edge. The wing end rolls onto the side.
function headlights(c,M) {
  const {S,detail} = c;
  const start = detail.p.length/3;
  const rail = [
    [.383,.505,.61], [.433,.508,.624], [.497,.512,.637], [.53,.515,.644],
    [.567,.539,.652], [.596,.54,.658], [.603,.522,.66], [.679,.525,.676],
    [.731,.536,.686], [.774,.554,.695], [.808,.583,.701],
    [.834,.615,.705], [.852,.655,.705], [.861,.694,.701],
  ];
  // Parameters along the rail interpolate measured sections. The two
  // layers use exactly the same stations around the corner of the wing.
  const stations = rail.map(([x,l,h]) => [x,l,h,S.endZ(x,l,1),S.endZ(x,h,1)]);
  const point = (t,v,d) => {
    const i = Math.min(Math.floor(t),stations.length-2);
    const [x,l,h,z0,z1] = stations[i].map((a,j)=>mix(a,stations[i+1][j],t-i));
    const y = mix(l,h,v), turn = Math.max(0,Math.min(1,(x-.68)*5.5));
    const z = c.lod ? mix(z0,z1,v) : Math.min(mix(z0,z1,v), S.endZ(x,y,1));
    return [x+turn*d,y,z-d*(1-.37*turn)];
  };
  const strip = (soup,mat,ts,lo,hi,d,gate=0) => {
    const pt = (t,f) => point(t,typeof f==='function'?f(t):f,d);
    band(soup,mat,ts.map(t=>[pt(t,lo),pt(t,hi)]),gate,soup===c.indicator ? [1] : sides);
  };
  const all = rail.map((_,i)=>i);
  if (c.lod) {
    // The distance optics and the bezel must meet on the same chords.
    const ts = [0,1,4,7,8,9,10,12,13];
    strip(detail,M.lens,ts,0,1,.028);
    strip(c.head,null,ts,.09,.28,.034);
    strip(c.head,null,ts.slice(1,6),.33,.75,.034,1);
    strip(c.indicator,null,ts.slice(2,8),.66,.89,.038);
  } else {
    strip(detail,M.gloss,all,0,1,.009);
    strip(detail,graphite,all,.055,.927,.012);
    strip(detail,smoked,all.slice(1,-1),.115,.79,.014);
    strip(detail,steel,all.slice(1,13),.816,.894,.016);
    strip(detail,graphite,all.slice(1,12),.76,.81,.016);
    strip(c.indicator,null,all.slice(1,13),.773,.908,.022);
    for (const [x,y] of [[.49,.579],[.677,.598]]) {
      // Recessed trapezoidal reflectors. A thin blue ledge separates the
      // upper projector from the lower return facing the ground.
      const lens = (soup,mat,rows,d,gate=0) => {
        band(soup,mat,rows.map(([dx,lo,hi])=>{
          const u = x+dx;
          return [lo,hi].map(dy=>{
            const v = y+dy+dx*.145;
            return [u,v,S.endZ(u,v,1)-d];
          });
        }),gate);
      };
      lens(detail,pewter,[[-.055,-.032,.024],[.038,-.033,.026],[.057,-.007,.024]],.016);
      lens(detail,M.lens,[[-.047,-.029,.026],[.029,-.028,.026],[.049,-.004,.024]],.018);
      lens(detail,blue,[[-.048,-.008,-.002],[.042,-.011,-.003]],.021);
      lens(detail,steel,[[-.024,-.027,-.01],[.018,-.028,-.012],[.027,-.012,-.011]],.022);
      lens(detail,M.satin,[[-.041,.001,.012],[-.029,.001,.024],[.029,.001,.024],[.036,.001,.012]],.021);
      lens(c.head,null,[[-.026,.004,.014],[-.019,.001,.022],[.019,.001,.022],[.026,.004,.014]],.023,1);
    }
    // Each hexagonal light guide has a fine aluminium border under the LED.
    for (const path of [
      [[1,.155],[2,.15],[2.85,.17],[3.56,.36],[4.07,.59],[3.78,.723]],
      [[6.36,.152],[7,.15],[7.94,.175],[8.65,.296],[9.40,.608],[9.15,.751]],
    ]) {
      for (const [soup,mat,w,d] of [[detail,steel,.059,.022],[c.head,null,.035,.024]]) {
        const pts = path.map(([t,f])=>point(t,f,d));
        band(soup,mat,pts.map(([x,y,z],i)=>{
          const a = pts[Math.max(i-1,0)], b = pts[Math.min(i+1,pts.length-1)];
          const dx = b[0]-a[0], dy = b[1]-a[1], k = w*.128/Math.hypot(dx,dy);
          return [[x-dy*k,y+dx*k,z],[x+dy*k,y-dx*k,z]];
        }));
      }
    }
    strip(detail,pewter,[10,11,12],.27,.69,.02);
  }
  c.shotParts.push([start,detail.p.length/3,'head']);
}

// M Sport front bumper. The lower lip runs continuously beneath three ducts.
function apron(c,M) {
  const {S,detail,paint} = c;
  const z = S.z0;
  const mouth = [[0,.168,.322],[.298,.169,.323],[.367,.176,.327],[.405,.196,.329],
    [.442,.246,.333],[.489,.334,.338]];
  const vents = [[.493,.217,.217],[.544,.211,.287],[.608,.205,.371],[.647,.206,.399],
    [.69,.209,.414],[.759,.219,.426],[.78,.229,.421],[.792,.271,.385],[.795,.313,.348]];
  // A body-coloured chamfer rolls into the air curtain, with a second
  // dark bevel down to the tightly spaced vanes in the back of the duct.
  const duct = (rows,center) => {
    const rim = (f,d) => rows.map(([x,lo,hi])=>[lo,hi].map(y=>{
      const u=mix(x,center,f), v=mix(y,center===0 ? .243 : .307,f*1.6);
      return [u,v,S.endZ(u,v,1)-d];
    }));
    if (c.lod) {
      band(detail,M.liner,rim(0,.026));
      return;
    }
    const connect = (a,b,soup,mat) => {
      for (const j of [0,1]) band(soup,mat,a.map((r,i)=>[r[j],b[i][j]]));
    };
    const edge = rim(.01,.024), well = rim(.081,.012);
    connect(rim(-.066,-.002),edge,paint,null);
    connect(edge,well,detail,M.gloss);
    band(detail,M.liner,well);
  };
  duct(mouth,0); duct(vents,.65);
  if (c.lod) return;
  const patch = (poly,mat,eps) => c.d('front',poly,mat,{mirror:true,eps,h:.12,hu:.07});
  for (let k=0;k<5;k++) {
    const y=.193+k*.025;
    patch(rect(0,y,.362+.017*k,y+.005),graphite,.019);
    if (k<3) patch(rect(.566+.018*k,y+.043,.758,y+.049),graphite,.02);
  }
  for (const x of [.258,.279]) {
    patch([[x,.19],[x+.009,.19],[x+.071,.314],[x+.061,.314]],pewter,.023);
  }
  patch([[.574,.285],[.757,.293],[.765,.333],[.611,.326]],graphite,.024);
  patch([[.597,.294],[.745,.302],[.75,.326],[.62,.319]],steel,.027);
  for (let k=0;k<5;k++) patch(rect(.625+k*.025,.302+k*.001,.64+k*.025,.317+k*.001),M.white,.029);
  // PDC sensors and the towing eye cover.
  for (const [x,y,r] of [[.301,.402,.012],[.782,.479,.012],[.407,.41,.031]]) {
    c.d('front',ellipse(x,y,r,r,12),M.dark,{mirror:x!==.407,eps:.008,h:.08});
    c.put(paint,'front',ellipse(x,y,r-.003,r-.003,12),null,{mirror:x!==.407,eps:.011,h:.08});
  }
  const lip = [[0,.139,.149],[.352,.135,.146],[.461,.14,.155],[.663,.143,.167],[.768,.157,.171]];
  band(detail,M.dark,lip.map(([x,lo,hi])=>[lo,hi].map(y=>[x,y,(S.endZ(x,hi,1)??z)-.02])));
}

function details(c,T,gh) {
  const {M} = T, {S} = c;
  const seam = (view,poly,mat=M.gloss,eps=.005) =>
    c.d(view,poly,mat,{mirror:true,eps,h:.1,hu:.092});
  // Hood-to-wing joint rising from the outer lens corner to the A pillar.
  const joint = [[.632,-2.35],[.677,-2.236],[.705,-2.056],[.735,-1.62],
    [.75,-1.14],[.764,-.78],[.76,S.green.z0+.012]];
  for (let i=1;i<joint.length;i++) {
    const [x0,z0]=joint[i-1], [x1,z1]=joint[i];
    seam('top',[[x0,z0],[x1,z1],[x1+.005,z1],[x0+.005,z0]]);
  }
  c.d('top',rect(-.75,S.green.z0-.009,.75,S.green.z0+.001),M.dark,{eps:.006,hu:.09});
  // Windshield ceramic sensor pad and a parked pair of overlapping blades.
  const end = S.green.hdrZ-.085;
  c.d('top',[[-.044,end-.11],[.044,end-.11],[.088,end],[-.088,end]],M.gloss,{h:.04,eps:.014});
  const base = S.green.z0+.068;
  for (const [x0,x1] of [[-.677,-.045],[-.026,.568]]) {
    c.d('top',[[x0,base+.029],[x1,base],[x1,base+.01],[x0,base+.038]],M.dark,{eps:.016,hu:.093});
  }
  // Slim pillar return and the crease in the lower half of each door.
  seam('side',[[gh.zE-.219,gh.belt(gh.zE)-.001],[gh.zE-.196,gh.belt(gh.zE)],
    [gh.zE-.117,gh.belt(gh.zE)+.223],[gh.zE-.14,gh.belt(gh.zE)+.223]],M.gloss,.014);
  const a = S.arches[0]+S.R+.022, b = S.arches[1]-S.R-.022;
  const rocker = [[a,.20],[a+.15,.241],[.38,.29],[b,.337]];
  for (let i=1;i<rocker.length;i++) {
    const [z0,h0]=rocker[i-1], [z1,h1]=rocker[i];
    c.put(c.paint,'side',[[z0,h0-.048],[z1,h1-.048],[z1,h1],[z0,h0]],null,
      {mirror:true,eps:.008,h:.018,hu:.24});
  }
  for (const z of [gh.zs0-.1,(gh.zB0+gh.zB1)*.5]) {
    seam('side',rect(z-.0025,gh.belt(z)-.145,z+.0025,gh.belt(z)+.001),M.gloss,.009);
  }
  // A real boot opening around the outer lamps, reflectors and twin pipes.
  c.d('rear',rect(-.47,.551,.47,.558),M.gloss,{eps:.006,h:.08,hu:.09});
  seam('rear',[[.469,.551],[.476,.551],[.549,.657],[.542,.657]]);
  seam('rear',[[.54,.87],[.546,.87],[.601,.937],[.594,.937]]);
  seam('top',[[.59,2.315],[.597,2.315],[.734,S.green.z1-.014],[.728,S.green.z1-.014]]);
  seam('rear',[[.622,.414],[.777,.46],[.78,.483],[.632,.444]],M.ruby,.011);
  for (const x of [-.598,.598]) {
    const z=S.z1-.04;
    c.detail.add(T.cylZ(.052,.105,x,.246,z,16),M.chrome);
    c.detail.add(T.cylZ(.044,.014,x,.246,z+.049,16),M.liner);
  }
}

// Draw the paired bonnet creases in the sheet metal. Slide two existing
// longitudinal rows towards each other to catch a narrow strip of light.
// The cowl and leading edge stay fixed at the glass and grille.
function bonnet(c) {
  const {S} = c;
  c.paint.warp(p=>{
    const z=p[2], x=Math.abs(p[0]);
    if (z<=S.z0 || z>=S.green.z0 || p[1]<S.fHi(z) || x<.2 || x>.603) return;
    const t=(z-S.z0)/(S.green.z0-S.z0);
    const strength=Math.min(1,t*9,(1-t)*7);
    const outer=x>S.edgeAt(z,9)[0]*.6;
    const crease=.218+.268*t;
    p[0]=Math.sign(p[0])*mix(x,crease+(outer ? .023 : -.018),strength);
    p[1]+=Math.sin(Math.PI*t)*(outer ? .009 : -.002);
  });
}

export function dressBMW(c,T) {
  const {M} = T;
  c.near(()=>bonnet(c));
  // Give the ceramic border and glass the same sampling density across
  // the screen so the outer strip stays visible along both A pillars.
  const screen = c.lod ? c : {
    ...c,
    frame(view,poly,mat,o) {
      c.frame(view,poly,mat,view==='top' ? {...o,hu:.15,eps:.005} : o);
    },
    g(view,poly,o) {
      c.g(view,poly,view==='top' ? {...o,hu:.15,eps:.01} : o);
    },
  };
  const gh = T.greenhouse(screen,{sideBack:.36,sideEnd:.153,screenTop:.906,backEnd:.042});
  T.flanks(c,gh,{sill:.044,mirrorS:1.04});
  T.fin(c,1.08);
  headlights(c,M);
  kidneys(c,M);
  apron(c,M);
  T.plinth(c,false,c.K.plateF,.554,.136);
  T.taillamp(c,.263,.811,.753,.84,.703,.884,{t:.026});
  T.plinth(c,true,c.K.plateR,.578,.145);
  c.d('rear',[[-.697,.195],[.697,.195],[.727,.316],[.675,.363],[-.675,.363],[-.727,.316]],M.dark,{eps:.008,h:.05,hu:.118});
  c.near(()=>details(c,T,gh));
}
