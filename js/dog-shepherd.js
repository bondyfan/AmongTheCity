import { Matrix4 } from 'three';
import { JOINT as J } from './dog-rig.js';
import { DOWN, RUFF, fade, mix, shepherdMesh } from './dog-shepherd-mesh.js';
import { shepherdHead } from './dog-shepherd-head.js';

const BLACK=0x302b26, SABLE=0x5d4636, RUST=0x955a31, TAN=0xbf8048, HONEY=0xd4a365;
const BRASS=0xb48548, LEATHER=0x562e20;
const sq=x=>x*x;
const blend=(a,b,t)=>[a,b,t];

// Follow the ribs down the flank, rising onto the point of the hip.
// Zone zero keeps the shader's short fibres without the other breeds' bibs.
function saddle(x,y,z) {
  const edge=.396+.12*sq((z+.014)/.32)+.03*Math.sin(16*z+.9)
    +.009*Math.sin(69*z+31*x)+.004*Math.sin(123*z+76*y);
  const border=y-edge;
  const base=mix(TAN,RUST,fade(.28,.47,y));
  const guard=mix(SABLE,BLACK,fade(-.02,.054,border));
  return mix(base,guard,fade(-.049,.032,border));
}

function trunk({loft,close},{y,front:f,rear:b}) {
  const rib=(z,h,w,d,hip=0)=>[
    0,y+h,z,w,d,hip===0 ? J.chest : hip===1 ? J.hip : blend(J.chest,J.hip,hip),
  ];
  loft([rib(f-.156,.015,.033,.062),rib(f-.13,.010,.079,.119),
    rib(f-.077,.004,.106,.157),rib(f,.002,.122,.174),
    rib(f+.099,.003,.121,.159,.09),rib(-.014,.011,.11,.134,.34),
    rib(.081,.026,.092,.107,.69),rib(.147,.024,.094,.108,.9),
    rib(b,.007,.106,.124,1),rib(b+.068,-.006,.086,.102,1),
    rib(b+.108,-.011,.036,.059,1)],
    (x,h,z)=>mix(saddle(x,h,z),HONEY,.64*fade(.334,.261,h)*fade(.215,-.225,z)),
    {round:true,n:close?36:10,fur:(x,h,z)=>[x*.04,-.014,.026,.86]});
}

function neck(mesh,rig) {
  const {loft,oval,close}=mesh;
  const {y,hy,hz,front,neck:r,collarY,collarZ}=rig;
  const station=(t,w,d,bone=J.neck)=>[0,y+t*(hy-y),front+t*(hz-front),w,d,bone];
  const n=close?32:10;
  loft([station(-.13,.098,.124,J.chest),
    station(.09,.124,.168,blend(J.chest,J.neck,.13)),
    station(.25,.125,.169,blend(J.chest,J.neck,.54)),
    station(.41,.116,.147,blend(J.chest,J.neck,.87)),
    station(.52,.105,.114),station(.63,.104,.11),station(.74,.108,.115),
    station(.88,.095,.099,blend(J.neck,J.head,.26)),station(1.02,.077,.079,J.head)],
    (x,h,z,u,v)=>{
      const bib=fade(-.05,.81,v);
      const back=fade(.22,-.63,v+.09*Math.sin(h*58+x*34));
      const cheek=fade(.525,.603,h)*fade(.765,.13,v);
      const base=mix(RUST,HONEY,.19+.60*bib+.14*cheek);
      const ruff=mix(base,mix(SABLE,BLACK,back),back);
      const rib=fade(.512,.342,h)*fade(-.409,-.267,z);
      return mix(ruff,saddle(x,h,z),rib);
    },{axis:RUFF,round:true,n,fur:(x,h,z,u,v)=>{
      const t=((h-y)-(z-front))*.5/(hy-y);
      if (t>.47 && t<.69) return null;
      return [x*.07,-.017-.008*v,.018-.009*v,.95];
    }});
  const band=(t,w,d)=>station(t,r*w,r*d);
  loft([band(.501,1.05,1.144),band(.511,1.077,1.167),
    band(.623,1.067,1.125),band(.637,1.045,1.107)],LEATHER,{n,axis:RUFF,rough:.66});
  if (!close) return;
  for (const [t,w,d] of [[.521,1.08,1.17],[.607,1.074,1.14]]) {
    loft([band(t,w,d),band(t+.008,w,d)],0xb78957,{axis:RUFF,n,rough:.78});
  }
  for (const side of [-1,1]) for (const a of [-.51,0,.51]) {
    const off=.087*Math.sin(a);
    oval(J.neck,BRASS,side*.115*Math.cos(a),collarY+off,collarZ+off,.005,.006,.006,.34);
  }
  oval(J.neck,BRASS,0,collarY+.09,collarZ+.09,.017,.007,.007,.31);
  oval(J.neck,BRASS,0,collarY-.095,collarZ-.095,.013,.017,.004,.34);
}

function leg({loft,oval,close},{width,y,front,rear},i) {
  const hind=i>=2, side=i%2 ? 1 : -1;
  const x=side*width*(hind ? .57 : .63), z=hind ? rear : front;
  const upper=J.leg+i*3, mid=upper+1, foot=upper+2;
  const anchor=hind ? J.hip : J.chest;
  const muscle=t=>blend(anchor,upper,t), shin=t=>blend(upper,mid,t);
  const ring=(h,dz,w,d,bone,lateral=1)=>[x*lateral,h,z+dz,w,d,bone];
  const stations=hind ? [
    ring(y+.106,-.025,.022,.038,anchor,.53),
    ring(y+.056,-.006,.050,.088,anchor,.84),
    ring(y-.018,-.003,.061,.113,muscle(.15),.93),
    ring(y-.092,-.023,.053,.101,muscle(.60)),
    ring(.265,-.050,.042,.065,upper),
    ring(.235,-.035,.037,.053,shin(.16)),
    ring(.195,.011,.032,.045,shin(.52)),
    ring(.155,.066,.025,.036,shin(.88)),
    ring(.128,.072,.022,.028,mid),
    ring(.093,.057,.020,.023,blend(mid,foot,.39)),
    ring(.049,.039,.021,.025,foot),
    ring(.029,.031,.023,.026,foot),
  ] : [
    ring(y+.124,.045,.02,.032,anchor,.62),
    ring(y+.057,.011,.044,.074,anchor,.93),
    ring(y-.01,-.014,.049,.081,muscle(.14)),
    ring(y-.086,.002,.043,.065,muscle(.61)),
    ring(.287,.025,.037,.051,upper),
    ring(.242,.020,.031,.039,shin(.19)),
    ring(.172,.007,.024,.029,shin(.61)),
    ring(.112,.003,.021,.025,mid),
    ring(.082,.005,.023,.026,blend(mid,foot,.36)),
    ring(.048,-.006,.021,.026,foot),
    ring(.029,-.011,.024,.025,foot),
  ];
  loft(stations,(X,h,Z,u,v)=>{
    const coat=mix(HONEY,TAN,fade(.09,.25,h)*(.66+.31*side*u));
    const ruff=hind ? fade(.25,.475,h)*(.96+.04*v) : fade(.29,.475,h)*(.90+.10*v);
    return mix(coat,saddle(X,h,Z),ruff);
  },{axis:DOWN,round:true,n:close?18:7,fur:(X,h,Z,u,v)=>
    h>.18 && v>.02 ? [.002*side,-.018,hind ? .019 : .009,.76] : null});
  const pawZ=z+(hind ? .014 : -.02);
  oval(foot,mix(TAN,HONEY,.61),x,.029,pawZ,.037,.028,.045);
  if (!close) return;
  oval(foot,0x42322b,x,.013,pawZ,.032,.013,.04,.74);
  for (const j of [-1.5,-.5,.5,1.5]) {
    const toeX=x+.017*j, toeZ=pawZ-.043+.010*Math.abs(j);
    oval(foot,HONEY,toeX,.020,toeZ,.012,.020,.022);
    oval(foot,0x47372b,toeX,.012,toeZ-.020,.005,.006,.009,.52,undefined,6);
  }
}

function tail({loft,close},{y,rear}) {
  const tuft=(h,z,w,d,bone)=>[0,y+.064+h,rear+.102+z,w,d,bone];
  loft([tuft(-.012,-.048,.03,.044,J.hip),tuft(-.002,0,.039,.043,J.tail),
    tuft(-.023,.064,.043,.054,J.tail),tuft(-.081,.121,.046,.069,blend(J.tail,J.tip,.24)),
    tuft(-.148,.168,.044,.066,blend(J.tail,J.tip,.72)),tuft(-.210,.219,.039,.056,J.tip),
    tuft(-.245,.275,.032,.039,J.tip),tuft(-.251,.328,.017,.021,J.tip),
    tuft(-.239,.361,.002,.005,J.tip)],
    (x,h,z,u,v)=>mix(BLACK,mix(RUST,HONEY,fade(.43,.29,h)),fade(-.17,-.9,v)*fade(.66,.53,z)),
    {axis:[.81,.59],round:true,n:close?21:7,fur:(x,h,z)=>[.005*Math.sign(x),-.023,.034,.96]});
}

// The shepherd's brush hangs much lower than the short tail in the shared
// bind pose. Fit it to the seated silhouette without changing the gait.
const fit=new Matrix4(), pose=new Matrix4();
export function fitShepherdTail(rows,rig,sit) {
  if (!(sit>.35)) return;
  const y=rig.y+.064, z=rig.rear+.102;
  fit.makeRotationX(-.68*fade(.35,1,sit));
  const e=fit.elements;
  fit.setPosition(0,y-e[5]*y-e[9]*z,z-e[6]*y-e[10]*z);
  for (const index of [J.tail,J.tip]) {
    pose.fromArray(rows,index*16).multiply(fit).toArray(rows,index*16);
  }
}

export function shepherdShape(rig,close) {
  const mesh=shepherdMesh(close);
  trunk(mesh,rig);
  neck(mesh,rig);
  shepherdHead(mesh,rig);
  for (let i=0;i<4;i++) leg(mesh,rig,i);
  tail(mesh,rig);
  return mesh.geometry();
}
