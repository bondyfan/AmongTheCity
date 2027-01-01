// European Wildtrak Double Cab. Ford CZ, Ranger Q1 2026, pp. 21-22.
// Axle midpoint is Z=0. The step bumper extends past the rear lamp panel.
import * as T from 'three';
import { Soup, rect, rrect, ellipse } from './carbody.js';
import { mergeBody } from './carmerge.js';
import { RANGER_BED as bed, RANGER_TUB_HALF_GAP as tub, RANGER_HOOKS } from './ranger-bed.js';

export const ranger = {
  len: 5.37, wid: 1.91, axle: 1.635, track: 1.62, wheelR: .3876, wheelW: .265,
  accel: 4.38, vmax: 50, grip: 7.3, driveRear: .5, mass: 2.248, cgH: .71,
  brand: 'ford', badgeF: { size: .292, y: 1.007 },
  plateF: .729, plateR: .64, plateRz: 2.826,
  hull: { sh: .89, bw: .94, yA: .31, yB: .82, sts: [
    [-2.51,.419,1.164,.868], [-2.455,.384,1.21,.942], [-2.265,.366,1.244,.988],
    [-1.635,.386,1.268,.994], [-1.13,.418,1.276,.977], [.59,.418,1.303,.984],
    [.993,.417,1.324,.983], [1.635,.385,1.326,.995], [2.4,.51,1.326,.985],
    [2.639,.568,1.325,.965], [2.715,.617,1.315,.916],
  ] },
  green: { baseW: .906, topW: .758, sts: [
    [-1.186,1.276,1.29], [-.481,1.28,1.793], [-.116,1.29,1.823],
    [.011,1.293,1.827], [.879,1.316,1.803], [.993,1.324,1.339],
  ], segs: ['gp','pg','pp','pg','gp'] },
};
export const rangerStyle = {
  wheel: 'wildtrak', sweepF: .104, sweepR: .027, sweepLenR: .24,
  archGap: .083, ridge: .039, crown: .021, beltIn: .924, openBed: true,
};
export const RANGER_RAIL = { x:.638, y:1.866, width:.042, height:.032 };
export const RANGER_AERIAL_Z = .611;

const finish = (hex,r=.55,m=0) => ({ c:new T.Color(hex).toArray(),r,m });
const graphite = finish(0x42454a,.35,.37), trim = finish(0x282b30,.64);
const black = finish(0x111316,.76), ribs = finish(0x36393c,.82);
const alloy = finish(0x989ea4,.32,.54), silver = finish(0xd0d5da,.3,.62);
const lens = finish(0x22262b,.16,.28);
const pair = { mirror:true, h:.13, hu:.11 };
const box = (s,m,w,h,d,x,y,z) => s.add(new T.BoxGeometry(w,h,d).translate(x,y,z),m);

export function fordBadge(g) {
  for (const [w,h,color] of [[63,27,'#131821'],[61,25,'#d7e1eb'],[58,22,'#08265a'],
    [54,19,'#9babc3'],[53,18,'#0a2656']]) {
    g.beginPath();
    g.ellipse(64,64,w,h,0,0,Math.PI*2);
    g.fillStyle=color;
    g.fill();
  }
  g.font='italic bold 31px "Snell Roundhand", cursive';
  g.textAlign='center';
  g.fillStyle='#fff';
  g.fillText('Ford',62,73,83);
}

// Outside the printed ellipse the atlas shows paint. Clip the decal to
// its border so the dark grille stays visible behind it.
export function fordOval(y,z,rear=false) {
  const geo=new T.CircleGeometry(ranger.badgeF.size*.489,32);
  const uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setY(i,.5+(uv.getY(i)-.5)*.417);
  geo.scale(1,.417,1);
  if(!rear)geo.rotateY(Math.PI);
  return geo.translate(0,y,z);
}

function nose(c,M) {
  const panel = (poly,mat,eps,mirror=false,shotPart) =>
    c.d('front',poly,mat,{eps,mirror,shotPart,h:.076,hu:.085});
  // Anthracite surround continues down the two cheeks to the skid plate.
  panel([[-.667,.766],[-.654,1.05],[-.535,1.164],[.535,1.164],[.654,1.05],[.667,.766]],graphite,.006);
  panel([[.555,.426],[.731,.426],[.654,.793],[.461,.805]],graphite,.011,true);
  panel([[-.586,.426],[.586,.426],[.465,.763],[-.465,.763]],black,.009);
  panel([[-.545,.435],[.545,.435],[.525,.525],[.456,.559],[-.456,.559],[-.525,.525]],alloy,.016);
  panel([[-.51,1.176],[.51,1.176],[.553,1.068],[.495,.844],[.341,.801],[-.341,.801],[-.495,.844],[-.553,1.068]],M.gloss,.014);
  if (!c.lod) {
    // Recessed grille cells, in staggered rows above and below the bars.
    for(const [row,y] of [.851,.909,1.102,1.152].entries()) {
      for(let j=-4;j<=4;j++) {
        const x=(j+(row%2)*.5)*.11;
        if(Math.abs(x)>(row===0?.37:.465))continue;
        panel([[x-.049,y],[x-.032,y-.02],[x+.032,y-.02],[x+.049,y],[x+.032,y+.02],[x-.032,y+.02]],trim,.016);
        panel(rect(x-.032,y-.009,x+.032,y+.009),M.liner,.019);
      }
    }
    for (const y of [.583,.625,.665]) panel(rect(-.456,y,.456,y+.011),trim,.014);
    panel(rrect(.311,.437,.469,.487,.024,2),M.dark,.021,true);
    panel(rrect(.65,.553,.837,.731,.036,2),trim,.008,true);
    panel(rrect(.682,.574,.822,.695,.032,2),M.gloss,.014,true);
    c.put(c.head,'front',ellipse(.761,.628,.034,.016,8),null,{...pair,eps:.029,gate:1});
  }
  panel(rect(-.283,.658,.283,.797),M.dark,.01);
  // Two stacked projectors inside a three-sided daytime signature.
  panel(rrect(.568,.827,.887,1.161,.046,3),M.gloss,.015,true,'head');
  panel(rrect(.581,.843,.866,1.15,.036,3),lens,.019,true,'head');
  if (!c.lod) {
    for (const y of [.918,1.083]) {
      panel(rrect(.744,y-.041,.835,y+.04,.023,2),alloy,.022,true,'head');
      panel(rect(.755,y-.029,.821,y+.03),M.gloss,.025,true,'head');
      c.put(c.head,'front',rect(.767,y-.018,.807,y+.017),null,{...pair,eps:.029,gate:1});
    }
  }
  for(const p of [
    [[.518,1.121],[.823,1.121],[.858,1.105],[.847,1.136],[.822,1.146],[.523,1.146]],
    [[.84,.889],[.857,.867],[.867,.921],[.867,1.107],[.843,1.135]],
    [[.651,.851],[.826,.851],[.858,.869],[.85,.902],[.818,.876],[.651,.876]],
  ]) c.put(c.head,'front',p,null,{...pair,eps:.031,gate:0});
  c.put(c.indicator,'front',rect(.643,.87,.824,.898),null,{eps:.034});
  panel(rrect(-.732,.937,.732,1.075,.046,2),M.gloss,.027);
  panel(rrect(-.716,.952,.716,1.061,.035,2),graphite,.029);
  panel(rect(-.678,.987,.678,1.022),M.liner,.032);
  panel(ellipse(0,1.007,.16,.079,18),black,.035);
}

function arches(c) {
  const {S,detail:s}=c;
  for (const z of S.arches) for(const side of [-1,1]) {
    const n=c.lod ? 7 : 20;
    let prev;
    for(let i=0;i<=n;i++) {
      const a=i*Math.PI/n;
      const row=[0,.055].map((offset,j)=>{
        const r=S.R+offset, zz=z+r*Math.cos(a), y=S.wheelR+r*Math.sin(a);
        const x=Math.max(S.halfAt(zz,Math.max(y,S.fLo(zz)+.048)),.914);
        return s.v(side*(x+(j?.014:.022)),y,zz,null,j?trim:black);
      });
      if(prev) s.quad(...prev,row[1],row[0],side,0,0);
      prev=row;
    }
  }
}

function bedDetails(c) {
  const {front:f,back:b,top:t,floor:y,halfWidth:w}=bed;
  const d=c.detail, mid=(f+b)/2;
  box(d,trim,2*w,.116,b-f,0,y-.058,mid);
  // Steel bulkhead behind the rear bench, with liner on the bed side.
  box(c.paint,null,1.712,.855,.048,0,.893,f-.041);
  box(d,trim,1.73,t-y,.019,0,(y+t)/2,f-.0095);
  box(c.paint,null,1.593,.108,.122,0,y-.061,b+.023);
  box(d,black,1.76,.114,.129,0,y-.057,b+.042);
  for(const sign of [-1,1]){
    const x=sign*.853;
    box(d,trim,.045,t-y,b-f,sign*(w+.022),(y+t)/2,mid);
    box(d,black,.126,.055,1.69,x,t-.027,1.858);
    // Moulded sports hoop and the bright hand rail down each bed side.
    d.add(new T.BoxGeometry(.111,.479,.178).rotateX(-.265).translate(sign*.808,1.548,1.122),graphite);
    if(!c.lod)d.add(new T.BoxGeometry(.009,.345,.128).rotateX(-.265).translate(sign*.865,1.532,1.138),trim);
    box(d,alloy,.036,.027,1.336,x,t+.023,1.87);
    box(c.paint,null,.128,.589,.124,sign*.769,1.023,2.638);
    box(c.paint,null,.181,.113,.1,sign*.795,.797,2.668);
    box(d,trim,.17,.027,.128,sign*.785,t-.014,2.649);
    if(c.lod)continue;
    for(const z of [1.235,2.494]) box(d,graphite,.061,.055,.086,x,t+.008,z);
    box(d,alloy,RANGER_RAIL.width,RANGER_RAIL.height,1.321,sign*RANGER_RAIL.x,RANGER_RAIL.y,.197);
    for(const z of [-.407,.798]){
      box(d,trim,.058,.036,.142,sign*.638,1.825,z);
      d.add(new T.BoxGeometry(.049,.034,.127).rotateX(z>0?.29:-.29).translate(sign*.638,1.852,z),alloy);
    }
    // Wheel tubs rise into the tray. Flat section in the middle, tapered ends.
    const corners=[[1.187,y],[1.324,y+.16],[1.391,y+.205],[1.878,y+.205],[1.945,y+.16],[2.083,y]];
    const outline=new T.Shape(corners.map(([z,h])=>new T.Vector2(z,h)));
    const cover=new T.ExtrudeGeometry(outline,{depth:w-tub,bevelEnabled:false});
    d.add(cover.rotateY(-Math.PI/2).translate(sign>0?w:-tub,0,0),ribs);
    for(const hook of [...RANGER_HOOKS,...[1.14,2.43].map(z=>({...RANGER_HOOKS[1],z}))]) {
      box(d,black,.018,.104,.081,sign*(hook.x+.021),hook.y,hook.z);
      d.add(new T.TorusGeometry(.031,.006,4,8).rotateY(Math.PI/2).translate(sign*hook.x,hook.y,hook.z),silver);
    }
    box(d,graphite,.019,.045,1.405,sign*.784,t-.107,mid);
    for(const z of [1.195,2.31])box(d,silver,.026,.057,.088,sign*.765,t-.108,z);
    box(d,black,.255,.331,.033,sign*.799,.415,2.127);
  }
  box(d,graphite,1.668,.079,.117,0,1.771,1.044);
  if(c.lod) {
    box(c.paint,null,1.4,t-y,.116,0,(t+y)/2,b+.058);
    return;
  }
  for(let i=-9;i<=9;i++){
    const length=Math.abs(i)>7?.348:b-f-.029;
    box(d,ribs,.039,.014,length,i*.074,y+.004,b-.014-length/2);
    box(d,ribs,.039,.364,.014,i*.074,y+.241,f+.004);
  }
  // Diff housings are the lowest hard points, 229 mm off the road.
  for(const z of c.S.arches) {
    box(d,black,1.565,.1,.132,0,.371,z);
    d.add(new T.SphereGeometry(.154,10,6).scale(1.34,1,1).translate(0,.383,z),trim);
  }
  for(const x of [-.498,.498])box(d,black,.102,.136,4.105,x,.378,.15);
  d.add(new T.CylinderGeometry(.378,.378,.208,20).translate(0,.492,2.197),black);
  d.add(new T.CylinderGeometry(.028,.046,.039,8).translate(0,1.852,RANGER_AERIAL_Z),trim);
  d.add(new T.CylinderGeometry(.003,.007,.176,6).rotateX(.497).translate(0,1.943,.652),black);
}

function rear(c,M) {
  const d=c.detail;
  box(d,trim,1.782,.203,.286,0,.644,2.672);
  box(d,black,1.813,.052,.301,0,.735,2.672);
  box(d,black,.59,.145,.035,0,.64,2.81);
  for(const s of [-1,1]){
    box(d,graphite,.561,.139,.066,s*.601,.64,2.827);
    if(!c.lod){
      box(d,black,.225,.043,.245,s*.813,.49,2.35);
      for(const z of [2.253,2.296,2.339,2.382,2.425])box(d,trim,.201,.01,.024,s*.813,.515,z);
      for(const x of [.43,.811])d.add(new T.CylinderGeometry(.012,.012,.007,8).rotateX(Math.PI/2).translate(s*x,.652,2.861),black);
    }
  }
  // The lens wraps onto the side around the cut end of the bed.
  // Build its strips on one bevel, including the actual damage targets.
  const path=[[.705,2.724],[.724,2.724],[.752,2.724],[.875,2.724],
    [.911,2.708],[.93,2.667],[.94,2.563],[.94,2.527]];
  const start=d.p.length/3;
  for(const sign of [-1,1]){
    const band=(s,mat,lo,hi,a=0,b=7,offset=0)=>{
      const v=(i,y)=>s.v(sign*(path[i][0]+(i>3?offset:0)),y,
        path[i][1]+(i<6?offset:0),null,mat,.64);
      for(let i=a;i<b;i++)s.quad(v(i,lo),v(i+1,lo),v(i+1,hi),v(i,hi),sign,0,1);
    };
    band(d,M.ruby,.851,1.277);
    band(c.tail,null,1.177,1.245,1,7,.006);
    band(c.tail,null,.958,1.177,1,2,.006);
    if(sign>0)band(c.indicator,null,1.078,1.13,2,4,.01);
    if(c.lod)continue;
    band(d,lens,.978,1.164,2,4,.003);
    band(d,M.white,1.019,1.063,2,4,.005);
    band(d,alloy,1.078,1.13,2,4,.005);
    band(c.brake,null,.879,.958,1,6,.006);
  }
  c.shotParts.push([start,d.p.length/3,'tail']);
  if(!c.lod)box(c.brake,null,.31,.022,.032,0,1.774,1.1);
}

export function dressRanger(c,T) {
  const { M }=T;
  const gh=T.greenhouse(c,{sideMax:.761,backTop:.02,backEnd:.004,backIn:.068});
  T.flanks(c,gh,{sill:.057,mirrorS:1.09,mirrorMat:graphite,lines:[],handles:[]});
  T.wipers(c,gh);
  nose(c,M);
  arches(c);
  bedDetails(c);
  rear(c,M);
  for(const sign of [-1,1]){
    box(c.detail,black,.18,.061,2.078,sign*.904,.368,-.084);
    if(!c.lod){
      wildtrak(c.detail,(x,row)=>{
        const z=-.904-sign*x, y=.568+row;
        return [sign*(c.S.halfAt(z,y)+.007),y,z];
      },sign);
      box(c.detail,graphite,.017,.024,2.044,sign*.991,.382,-.084);
      for(let i=0;i<21;i++)box(c.detail,trim,.12,.012,.029,sign*.928,.402,-1.051+i*.096);
    }
  }
  if(c.lod)return;
  for(const z of [gh.zs0-.1,(gh.zB0+gh.zB1)/2,gh.zE+.053]){
    c.d('side',rect(z-.004,.456,z+.004,gh.belt(z)-.018),trim,{...pair,eps:.011,h:.037});
  }
  for(const z of [gh.zB0-.17,gh.zE-.2]){
    const y=gh.belt(z)-.101;
    c.d('side',ellipse(z,y,.096,.029,12),trim,{...pair,eps:.013,h:.025});
    for(const sign of [-1,1]) {
      const x=sign*(c.S.halfAt(z,y)+.022);
      box(c.paint,null,.031,.023,.163,x,y+.007,z);
      for(const end of [-1,1])box(c.paint,null,.035,.026,.027,x-sign*.012,y+.004,z+end*.072);
    }
  }
  c.d('side',rect(.981,.447,.999,1.314),black,{...pair,eps:.012});
  c.d('side',[[-1.302,.98],[-1.221,.912],[-1.158,.915],[-1.158,1.167],[-1.29,1.16]],trim,pair);
  for(const y of [1.015,1.06,1.105])c.d('side',rect(-1.272,y,-1.163,y+.016),black,{...pair,eps:.01});
  c.d('side',rrect(1.088,1.036,1.283,1.219,.047,3),trim,{flip:true});
  c.put(c.paint,'side',rrect(1.094,1.042,1.277,1.213,.045,3),null,{flip:true,eps:.01});
}

const glyphs={
  R:[[0,0,0,1, .85,1, 1,.78, .85,.54, 0,.54],[.58,.54, 1,0]],
  A:[[0,0,.4,1,.6,1,1,0],[.2,.43,.8,.43]],
  N:[[0,0,0,1,1,0,1,1]],
  G:[[1,.84,.83,1,.19,1,0,.8,0,.16,.17,0,1,0,1,.45,.56,.45]],
  W:[[0,1,.16,0,.49,.59,.78,0,1,1]],
  I:[[.5,1,.5,0]],
  L:[[0,1,0,0,1,0]],
  D:[[0,0,0,1,.77,1,1,.8,1,.2,.77,0,0,0]],
  T:[[0,1,1,1],[.5,1,.5,0]],
  K:[[0,0,0,1],[1,1,0,.36],[.44,.63,1,0]],
  E:[[1,1,0,1,0,0,1,0],[0,.5,.75,.5]],
};

function stamp(word,advance,w,h,draw) {
  for(const [j,key] of Array.from(word).entries()) {
    for(const path of glyphs[key])for(let i=2;i<path.length;i+=2){
      const dx=(path[i]-path[i-2])*w,dy=(path[i+1]-path[i-1])*h;
      const x=(j-(word.length-1)/2)*advance+(path[i]-.5)*w-dx/2;
      draw(x,path[i+1]*h-dy/2,Math.atan2(dy,dx),Math.hypot(dx,dy)+.002);
    }
  }
}

// Slanted, dark grade lettering in the trim mesh. Both doors read left to right.
function wildtrak(s,point,side) {
  stamp('WILDTRAK',.032,.024,.021,(x,y,a,w)=>{
    const v=(u,h)=>{
      const row=y+u*Math.sin(a)+h*Math.cos(a);
      return s.v(...point(x+u*Math.cos(a)-h*Math.sin(a)+row*.23,row),null,black);
    };
    s.quad(v(-w/2,-.002),v(w/2,-.002),v(w/2,.002),v(-w/2,.002),side,0,side?0:1);
  });
}

// A shared, independently hinged panel. Bake its handle, oval, pressed
// lettering and ribbed inner skin into the same material as the body.
let gate;
function tailgateGeometry() {
  const panel=new Soup(), d=new Soup(true);
  const {floor:y,top:t,back:z}=bed, h=t-y;
  box(panel,null,1.399,h-.014,.086,0,y+h/2,z+.045);
  box(panel,null,1.396,.322,.03,0,t-.172,z+.098);
  box(d,trim,1.405,.027,.119,0,t-.013,z+.057);
  box(d,trim,1.341,h-.055,.014,0,y+h/2,z+.007);
  for(let i=-9;i<=9;i++)box(d,ribs,.038,h-.097,.014,i*.07,y+h/2,z);
  box(d,black,.338,.089,.023,0,t-.061,z+.117);
  box(d,graphite,.214,.027,.017,0,t-.051,z+.131);
  box(d,black,.115,.013,.018,0,t-.083,z+.13);
  const badge=fordOval(t-.226,z+.117,true);
  stamp('RANGER',.2,.133,.061,(x,row,angle,width)=>{
    panel.add(new T.BoxGeometry(width,.014,.013).rotateZ(angle).translate(x,y+.092+row,z+.092));
  });
  wildtrak(d,(x,row)=>[.476+x,t-.127+row,z+.116],0);
  return mergeBody([{geo:panel.build(),kind:'paint'},{geo:d.build(),kind:'detail'},{geo:badge,kind:'badge'}]);
}

export function mountRangerTailgate(group,near,dress) {
  const pivot=new T.Group();
  pivot.name='ranger-tailgate';
  pivot.position.set(0,bed.floor,bed.back);
  const panel=new T.Mesh(gate ??= tailgateGeometry(),dress.hulls[0].material);
  panel.position.copy(pivot.position).negate();
  panel.castShadow=panel.receiveShadow=true;
  pivot.add(panel);
  near.add(pivot);
  group.userData.rangerTailgate=pivot;
  if(dress.state) dress.state.rangerPanel=panel;
}
