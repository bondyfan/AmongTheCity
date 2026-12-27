import { JOINT as J } from './dog-rig.js';
import { DOWN, fade, mix } from './dog-shepherd-mesh.js';

const SABLE=0x493729, BLACK=0x221f1c, MASK=0x2a2523, TAN=0xb77841, CREAM=0xd7ac75;
const LIP=0x201719, NOSE=0x231f20;
const sq=x=>x*x;
const spot=(x,y)=>Math.exp(-sq(x)-sq(y));

function ear({loft,close},side,hy,hz) {
  const bone=side<0 ? J.earL : J.earR;
  const ring=(x,y,z,w,d)=>[side*x,hy+y,hz+z,w,d,bone];
  // The helix curls forward at the edges of a recessed, warm inner shell.
  loft([
    ring(.075,.198,.022,.002,.003),
    ring(.075,.19,.024,.009,.006),
    ring(.073,.159,.029,.021,.013),
    ring(.071,.123,.032,.035,.021),
    ring(.063,.095,.028,.042,.028),
    ring(.058,.067,.020,.039,.034),
    ring(.048,.025,.024,.025,.027),
  ],(x,y,z,u,v)=>{
    const rim=mix(BLACK,SABLE,fade(.185,.085,y-hy));
    const lining=mix(0x42322b,0x856258,fade(.091,.165,y-hy));
    const edge=fade(-.59,-.84,v)*fade(.191,.145,y-hy);
    const fluff=spot((u*side+.47)/.48,(y-hy-.096)/.037);
    return mix(mix(rim,lining,edge),0xb28e6c,fluff*fade(.1,-.68,v));
  },{axis:DOWN,round:true,n:close?32:10,
    warp:(x,y,z,u,v)=>[x,y,z+.016*side*u*fade(.21,.105,y-hy)
      +.027*fade(-.52,-1,v)*fade(.198,.113,y-hy)],
    fur:(x,y,z,u,v)=>v<-.32 && y-hy<.146
      ? [side*.004,.009,-.007,.79] : [side*.002,.007,.002,.43]});
}

function eye({oval,close},side,hy,hz) {
  const x=.045*side, y=hy+.017, z=hz-.087;
  // Cant the outer canthus up and back. The iris, lids and glint share
  // the existing blink pivot so the corners meet when the eye closes.
  function socket(X,Y,Z) {
    const u=(X-x)*side;
    return [X,Y+u*.22,Z+u*.79+8*u*u];
  }
  oval(J.eyes,0x181313,x,y,z,.018,.0095,.006,.54,socket,close?16:8);
  if (!close) return;
  oval(J.eyes,0x885327,x,y,z-.003,.0104,.0083,.0048,.34,socket,14);
  oval(J.eyes,0x100b08,x,y+.0008,z-.004,.0063,.0064,.005,.24,socket);
  oval(J.eyes,0xd4cdc0,x+.002,y+.0035,z-.0088,.00135,.00125,.0009,.2,socket,7);
}

function mouth({loft,oval,close},hy,hz,m) {
  const face=(z,dy,rx,ry,bone=J.head)=>[0,hy+dy,hz+z,rx,ry,bone];
  // Dimple the leather above the philtrum and inset the nostrils.
  loft([face(-m-.021,-.012,.013,.011),face(-m-.019,-.011,.023,.016),
    face(-m-.012,-.01,.029,.018),face(-m+.009,-.009,.028,.018)],
    NOSE,{n:close?28:8,rough:.61,round:true,warp:(x,y,z,u,v)=>{
      const cleft=spot(x/.003,(y-hy+.02)/.014);
      const nostril=spot((Math.abs(x)-.015)/.006,(y-hy+.009)/.005);
      return [x*(1+.18*v),y,z+.002*cleft+.003*nostril];
    }});
  loft([face(-m,-.049,.021,.006),face(-m+.019,-.053,.037,.009),
    face(-.128,-.053,.044,.011),face(-.086,-.046,.05,.011),face(-.054,-.038,.052,.009)],
    LIP,{round:true,rough:.55});
  const jaw=(z,dy,rx,ry,bone=J.jaw)=>face(z,dy,rx,ry,bone);
  loft([jaw(-m+.008,-.062,.018,.009),jaw(-m+.023,-.065,.029,.013),
    jaw(-.116,-.067,.035,.016),jaw(-.08,-.061,.044,.024),
    jaw(-.032,-.051,.059,.029,[J.head,J.jaw,.47])],
    (x,y,z,u,v)=>mix(BLACK,0x675044,fade(-.139,-.04,z-hz)*fade(0,-1,v)),{round:true});
  loft([jaw(-m+.009,-.055,.019,.006),jaw(-.145,-.053,.035,.008),
    jaw(-.096,-.049,.041,.011),jaw(-.06,-.045,.047,.016,[J.head,J.jaw,.5])],
    0x482226,{rough:.5,n:close?12:6});
  if (!close) return;
  loft([jaw(-m+.004,-.046,.009,.003),jaw(-.175,-.044,.021,.006),
    jaw(-.13,-.042,.024,.007),jaw(-.068,-.044,.023,.011)],
    (x,y,z)=>mix(0x87333e,0xc96a74,fade(-.09,-.18,z-hz)*fade(0,.006,Math.abs(x))),
    {round:true,rough:.56,n:14});
  for (const side of [-1,1]) {
    oval(J.head,0x080606,.0155*side,hy-.010,hz-m-.020,.0075,.0044,.0018,.77,
      (x,y,z)=>[x,y-.21*(side*x-.015),z+.17*(side*x-.015)]);
    oval(J.head,0x322c28,.022*side,hy-.037,hz-m+.036,.023,.022,.041,.86);
    for (let i=0;i<5;i++) {
      const t=i*.008;
      oval(J.head,0x191616,side*(.041+.004*Math.sin(74*t)),hy-.036+.005*(i%2),
        hz-m+.016+t,.0017,.0014,.0016,.74,undefined,5);
    }
    for (const dz of [0,.023,.034]) {
      const x=side*(.026+dz*.11), z=hz-.151+dz, h=hy-.05;
      loft([[x,h+.004,z,.004,.006,J.head],[x,h-.005,z,.0037,.0045,J.head],
        [x,h-(dz ? .009 : .013),z+.003,.0008,.001,J.head]],0xdfceac,{axis:DOWN,n:7,rough:.46});
    }
  }
}

export function shepherdHead(mesh,{hy,hz,muzzle}) {
  const {loft,close}=mesh;
  const face=(z,h,w,d)=>[0,hy+h,hz+z,w,d,J.head];
  // One continuous surface from the bridge to the occiput. Form the
  // brow ridge in the skull to keep the lids nestled in the eye sockets.
  loft([face(-muzzle-.004,-.025,.027,.024),face(-muzzle+.013,-.024,.039,.031),
    face(-muzzle+.04,-.023,.043,.034),face(-.119,-.020,.043,.036),
    face(-.101,-.016,.047,.042),face(-.087,-.008,.055,.054),
    face(-.071,-.001,.069,.068),face(-.048,.000,.083,.074),
    face(-.021,.000,.091,.081),face(.006,.002,.096,.084),
    face(.038,.004,.094,.087),face(.075,.006,.078,.073),face(.105,.005,.037,.04)],
    (x,y,z)=>{
      const h=y-hy,d=z-hz,w=Math.abs(x);
      const cheeks=fade(-.097,-.022,d)*fade(.005,.076,w);
      const crown=fade(.06,.018,d)*fade(.023,.081,h);
      const stripe=fade(.033,.009,w)*fade(-.015,.079,h);
      const brow=spot((w-.043)/.022,(h-.039)/.012)*fade(-.05,-.077,d);
      const cheekbone=spot((d+.031)/.039,(h+.022+d*.4)/.019);
      const temple=fade(-.033,.037,d+h*.34)*fade(.02,.068,h-d*.39);
      const streak=spot((d+.027)/.058,(h-.044-d*.4)/.013);
      const tear=spot((d+.056)/.038,(h-.001-d*.25)/.012);
      let coat=mix(MASK,TAN,Math.max(cheeks,crown)*.88);
      coat=mix(coat,SABLE,.91*Math.max(stripe,fade(.036,.087,d),temple,streak*.85));
      coat=mix(coat,CREAM,.56*cheeks*Math.max(cheekbone,fade(.016,-.05,h)));
      const mask=spot((d+.074)/.057,(h-.011)/.029);
      coat=mix(coat,BLACK,.93*Math.max(tear,mask));
      return mix(coat,TAN,.87*brow);
    },{round:true,n:close?48:12,warp:(x,y,z)=>{
      const w=Math.abs(x), h=y-hy;
      const brow=spot((w-.041)/.028,(h-.036)/.014);
      const orbit=spot((w-.044)/.016,(h-.017)/.009);
      return [x,y,z+(.005*orbit-.011*brow)*fade(-.043,-.076,z-hz)];
    },fur:(x,y,z)=>z-hz>-.061 ? [.003*Math.sign(x),-.008,.015,.75] : null});
  for (const side of [-1,1]) {
    eye(mesh,side,hy,hz);
    ear(mesh,side,hy,hz);
  }
  mouth(mesh,hy,hz,muzzle);
}
