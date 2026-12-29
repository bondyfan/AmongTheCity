// Czech service estate, 2019 facelift. Metres in the suspension's local frame.
// Reference photos (flank, tailgate and front): genus.cz/n662782 and
// automobilrevue.cz, "Policie modernizuje vozový park", article 47602.
import { rect, ellipse, rrect } from './carbody.js';

const satin = { c:[.31,.355,.39], r:.27, m:.72 };
const charcoal = { c:[.016,.021,.027], r:.46, m:.18 };
const garnet = { c:[.17,.003,.006], r:.14, m:.26 };
const ruby = { c:[.42,.006,.009], r:.16, m:.21 };
const crystal = { c:[.52,.57,.60], r:.14, m:.58 };
const clamp = t => Math.max(0,Math.min(1,t));

// Keep the factory wheelbase, cabin, contact points and roof under the bar.
// The wide tail tapers at the D pillars, then rolls under at the valance.
export const patrolOctavia = {
  pool: 'cz-patrol-combi',
  spec: { plateR:.758, plateRz:2.395, badgeR:null, badgeF:null },
  style: {
    wheel:'patrol', sweepF:.147, sweepR:.101, sweepLenR:.53, crease:.842,
    archGap:.034, ridge:.015, crown:.028,
    sts:[
      [-2.243,.247,.692,.715],[-2.191,.206,.742,.841],[-2.05,.183,.788,.911],
      [-1.77,.165,.838,.963],[-1.32,.159,.892,.989],[-.82,.16,.946,.997],
      [-.6,.16,.965,1],[.6,.16,.995,1],[1.45,.16,1.03,.995],
      [1.92,.195,1.042,.98],[2.2,.213,1.049,.963],[2.36,.231,1.046,.933],
      [2.414,.252,1.038,.902],[2.443,.277,1.02,.859],
    ],
  },
  dress, finish,
};

// Same deformation on the folded hatch, lenses, seams and printed film.
// At centre the registration plane is 32 mm deeper than the stock recess.
function formTail(S) {
  const sweep = S.warp;
  S.warp = p => {
    const [x,y,z] = p, q = Math.abs(x);
    sweep(p);
    if (z <= 2.08) return;
    const across = clamp((.74-q)/.36), back = clamp((z-2.08)/.363);
    const gate = clamp((.564-y)/.03);
    const recess = clamp((.865-y)/.027)*clamp((y-.647)/.03)*clamp((.56-q)/.24);
    p[1] += .067*back*clamp((.425-y)/.145);
    p[2] += back*back*(.032*gate - .032*recess - .075*clamp((.361-y)/.12)
      - .018*clamp((y-.964)/.12) + .008*across*clamp((y-.85)/.03)*clamp((.99-y)/.025));
  };
}

// Match the folds in the reflective film to actual edges in the steel.
export const tailRows = [.277,.343,.442,.534,.542,.564,.647,.677,.758,.838,.865,.884,.964,1.014];
export const halfColumns = 7;
function stampGate(c) {
  const {paint:P,S}=c, z=S.z1;
  // Replace only the factory cap below the belt. The roof and wheel arch
  // triangles share its perimeter and must remain part of the same shell.
  const end = i => P.p[3*i+2]===z && P.p[3*i+1]<=S.fHi(z);
  const keep=[];
  for(let i=0;i<P.i.length;i+=3) {
    const a=P.i[i],b=P.i[i+1],d=P.i[i+2];
    if (!(end(a)&&end(b)&&end(d))) keep.push(a,b,d);
  }
  P.i=keep;
  const rows=new Set(tailRows), rim=new Map();
  for(let j=0;j<=7;j++) {
    const [x,y]=S.edgeAt(z,j);
    rows.add(y);
    rim.set(y,[P.v(-x,y,z),P.v(x,y,z)]);
  }
  // Only attach at actual perimeter vertices. Inserting a halfway vertex
  // there would separate the two panels when the bumper is rolled under.
  let prev, edge;
  for(const y of [...rows].sort((a,b)=>a-b)) {
    const w=S.halfAt(z,y), row=[];
    edge=rim.get(y)??edge;
    row.push(edge[0]);
    for(let i=1-halfColumns;i<halfColumns;i++) row.push(P.v(i*w/halfColumns,y,z));
    row.push(edge[1]);
    if(prev) for(let j=1;j<row.length;j++) P.quad(prev[j-1],prev[j],row[j],row[j-1],0,0,1);
    prev=row;
  }
}

// The clear reversing insert sits inside the C guide. Continue the same
// sections round the quarter panel instead of floating a lens off its corner.
function rearLights(c,M) {
  const S=c.S, start=c.detail.p.length/3;
  const stops=c.lod ? [.86,1,1.25] : [.29,.62,.82,.94,1,1.08,1.19,1.35,1.62];
  function band(soup,mat,a,b,low,high,lift,gate=0) {
    for (const sign of soup===c.indicator ? [1] : [-1,1]) {
      let prev;
      for (const t of [a,...stops.filter(x=>x>a&&x<b),b]) {
        const k=clamp(t), side=clamp(t-1), z=S.z1-.306*side;
        const vertex=f=>{
          const lo=.681+.020*k+.076*side, hi=.961+.012*k-.018*side;
          const y=lo+(hi-lo)*f;
          const inner=.544+.045*f, w=S.halfAt(z,y);
          const x=inner+(w-inner)*k+lift*clamp((t-.85)*4);
          return soup.v(sign*x,y,z+lift*clamp((1.26-t)*4),null,mat,gate);
        };
        const row=[vertex(low)];
        // The wing changes slope at the shoulder. Keep an intermediate
        // edge there, otherwise the housing cuts through it in profile.
        if(!c.lod && high-low>.22) row.push(vertex(low+(high-low)*.56));
        if(!c.lod && high-low>.7) row.push(vertex(low+(high-low)*.81));
        row.push(vertex(high));
        if(prev) for(let j=1;j<row.length;j++) soup.quad(prev[j-1],row[j-1],row[j],prev[j],sign*k,0,1-side);
        prev=row;
      }
    }
  }
  band(c.detail,M.gloss,0,2,0,1,.005);
  band(c.detail,ruby,.065,1.92,.081,.922,.012);
  if(!c.lod) {
    band(c.detail,garnet,.07,1.73,.201,.772,.015);
    band(c.detail,crystal,.052,.68,.426,.585,.017);
  }
  band(c.tail,null,.083,1.88,.805,.89,.018,.65);
  band(c.tail,null,.087,1.65,.116,.193,.018,.65);
  band(c.tail,null,.784,.884,.19,.81,.019,.65);
  band(c.indicator,null,.09,.69,.438,.57,.021);
  c.near(()=>{
    band(c.brake,null,.109,.747,.639,.766,.018);
    band(c.brake,null,.91,1.69,.55,.758,.018);
    for(let n=0;n<6;n++) band(c.detail,satin,.119+n*.086,.141+n*.086,.442,.568,.018);
    band(c.detail,ruby,.084,.719,.281,.331,.017);
  });
  c.shotParts.push([start,c.detail.p.length/3,'tail']);
}

function hatch(c,T) {
  const {M}=T, S=c.S, G=S.green;
  const rear=(poly,mat,eps=.005,mirror=false)=>c.d('rear',poly,mat,{eps,mirror,h:.035,hu:.082});
  rearLights(c,M);
  rear([[-.725,.303],[.725,.303],[.655,.36],[.54,.369],[-.54,.369],[-.655,.36]],M.dark);
  c.near(()=>{
    // Gasket under the spoiler, satin roof rails, rear wash/wipe arm and blade.
    const top=(poly,mat,eps)=>c.d('top',poly,mat,{eps,h:.043,hu:.132});
    top(rect(-.583,G.cZ-.016,.583,G.cZ+.052),M.gloss,.014);
    top(rect(-.576,G.cZ-.02,.576,G.cZ+.03),satin,.018);
    top([[-.439,2.307],[-.041,2.318],[-.041,2.329],[-.439,2.317]],M.dark,.023);
    top([[-.225,2.307],[.018,2.338],[.018,2.353],[-.225,2.321]],charcoal,.026);
    top(ellipse(.012,2.344,.024,.017,12),M.dark,.032);
    for (const sg of [-1,1]) {
      const x=sg*.514;
      c.detail.add(T.box(.041,.023,1.81,x,1.44,.978,0,.013),charcoal);
      c.detail.add(T.box(.034,.009,1.8,x,1.454,.978,0,.013),satin);
      for(const z of [.096,.95,1.85]) c.detail.add(T.box(.04,.044,.094,x,S.topAt(z,x)+.008,z),M.dark);
    }
    rear(rrect(-.274,.696,.274,.821,.007,2),M.dark,.007);
    rear(rect(-.132,.832,.132,.842),charcoal,.008);
    rear(rect(-.537,.535,.537,.542),M.gloss);
    rear([[.53,.535],[.537,.535],[.552,.68],[.545,.68]],M.gloss,.006,true);
    rear([[.581,.951],[.589,.951],[.655,1.029],[.647,1.029]],M.gloss,.006,true);
    rear([[-.529,.516],[.529,.516],[.537,.524],[-.537,.524]],satin);
    rear([[.551,.389],[.756,.403],[.777,.43],[.566,.418]],charcoal,.008,true);
    rear([[.564,.395],[.751,.407],[.762,.425],[.578,.414]],ruby,.011,true);
    rear(rect(-.5,.341,.5,.347),charcoal,.008);
    for(const x of [.389,.691]) rear(ellipse(x,.474,.011,.011,9),satin,.006,true);
  });
}

function nose(c,T) {
  const {M}=T;
  function front(poly,mat,eps=.006,mirror=false) {
    c.d('front',poly,mat,{eps,mirror,h:.065,hu:.093});
  }
  const grille=d=>[[-.329+d,.48+d],[.329-d,.48+d],[.398-d,.674-d],
    [.106,.704-d],[0,.679-d],[-.106,.704-d],[-.398+d,.674-d]];
  front(grille(0),M.chrome);
  front(grille(.014),M.gloss,.009);
  front([[-.657,.268],[.657,.268],[.731,.394],[.319,.399],[.266,.451],
    [-.266,.451],[-.319,.399],[-.731,.394]],M.dark);
  T.plinth(c,false,c.K.plateF,.554,.136);
  // Split facelift headlamps, with separate low and high beam reflectors.
  const lamps=[[[.376,.515],[.459,.518],[.536,.71],[.414,.693]],
    [[.488,.53],[.746,.572],[.769,.741],[.567,.708]]];
  for (const poly of lamps) {
    const mid=poly.reduce(([x,y],[a,b])=>[x+a/4,y+b/4],[0,0]);
    const inset=k=>poly.map(([x,y])=>[x+(mid[0]-x)*k,y+(mid[1]-y)*k]);
    front(poly,M.lens,.009,true);
    front(inset(.112),satin,.013,true);
    front(inset(.235),charcoal,.016,true);
    const [x,y]=mid;
    if(!c.lod) {
      front(ellipse(x,y,.038,.043,10),satin,.019,true);
      front(ellipse(x,y,.031,.036,10),M.lens,.021,true);
    }
    c.put(c.head,'front',ellipse(x,y,.022,.026,10),null,{eps:.023,gate:1,mirror:true});
  }
  c.put(c.head,'front',[[.514,.554],[.742,.592],[.744,.608],[.52,.571]],null,{mirror:true,eps:.022});
  c.put(c.indicator,'front',[[.691,.644],[.747,.653],[.754,.703],[.7,.695]],null,{eps:.022});
  c.near(()=>{
    for(let i=1;i<=7;i++) {
      const x=i*.046;
      front([[x,.5],[x+.009,.5],[x*1.08+.009,.661],[x*1.08,.661]],satin,.013,true);
    }
    for(const y of [.293,.316,.339]) front(rect(-.528,y,.528,y+.006),charcoal,.011);
    front([[.46,.337],[.667,.342],[.69,.38],[.487,.38]],crystal,.014,true);
    front([[.55,.29],[.696,.299],[.713,.31],[.55,.305]],satin,.015,true);
    front([[.688,.613],[.731,.621],[.747,.71],[.702,.702]],satin,.019,true);
    c.d('top',[[.547,-2.048],[.551,-2.048],[.64,-.934],[.636,-.934]],satin,{mirror:true,eps:.004,h:.19});
  });
}

function dress(c,T) {
  formTail(c.S);
  if (!c.lod) {
    stampGate(c);
    c.S.panelZs=c.zs;
  }
  const panes=c.lod ? c : {
    ...c,
    frame:(view,poly,mat,o)=>c.frame(view,poly,mat,{...o,eps:.006,hu:.24}),
    g:(view,poly,o)=>c.g(view,poly,{...o,eps:.011,hu:.24}),
    put:(soup,view,poly,mat,o)=>c.put(soup,view,poly,mat,{...o,eps:.015}),
  };
  const gh=T.greenhouse(panes,{backTop:.068,backEnd:.035,backIn:.043,cPillar:1.336,
    sideMax:2.025,sideStart:.134,sideEnd:.067});
  T.flanks(c,gh,{sill:.038,handleDrop:.122,lines:[-.719,.33,1.35],handles:[.137,1.15]});
  c.near(()=>{
    c.d('side',[[-.954,.247],[.966,.247],[.948,.267],[-.945,.265]],satin,{mirror:true,eps:.004,hu:.15});
    c.d('side',[[-.909,.292],[.932,.3],[.911,.305],[-.909,.298]],charcoal,{mirror:true,eps:.004,hu:.15});
  });
  T.wipers(c,gh);
  nose(c,T);
  hatch(c,T);
}

// First construction only. Use the existing packed paint/clearcoat pipeline.
// A cooler silver base in the folds lets reflections travel across the panel.
function finish({near,far}) {
  for(const body of [near,far]) {
    const {position:p,cfx,cpbr,color,normal:n}=body.attributes;
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      if (cfx.getX(i)===1) {
        const shade=clamp((.42-y)/.23)+.55*clamp(1-Math.abs(y-.808)/.087);
        cfx.setX(i,.71-.25*shade);
        color.setXYZ(i,.159,.196,.24);
        cpbr.setXYZ(i,.21,.62,1.7);
      } else if (cpbr.getZ(i)>2) {
        // Bow the backlight and side windows between the pressed pillars.
        const v=1-2*clamp((y-1.02)/.4);
        const nx=n.getX(i)+(z>2.08?.13*x:0), ny=n.getY(i)-v*.061;
        const nz=n.getZ(i)+(Math.abs(x)>.55?.042*(z-.5):0);
        const length=Math.hypot(nx,ny,nz)||1;
        n.setXYZ(i,nx/length,ny/length,nz/length);
      }
    }
  }
}
