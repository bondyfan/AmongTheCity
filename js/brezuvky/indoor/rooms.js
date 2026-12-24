import { WOOD,BRASS,RUG,LAMP_ROOM,LANDSCAPE,TILE,oak,walnut,black,gold,ivory } from './studio.js';
import { sofa,plant,table } from './fittings.js';
import { attic as y,alongX } from './layout.js';

function portal(k,a,b,z,side,id) {
  const {box,solid,label}=k;
  const x=a+1.18;
  for(const [u,v] of [[a,x-.733],[x+.733,b]])
    solid((u+v)/2,y+1.303,z,v-u,2.606,.127,ivory);
  box(x,y+2.466,z,1.48,.281,.127,ivory);
  for(const s of [-1,1])box(x+s*.751,y+1.164,z,.088,2.337,.199,walnut,WOOD);
  box(x,y+2.301,z,1.592,.106,.204,walnut,WOOD);
  label(id,x+1.135,y+1.534,z+side*.077,.536,.242,side>0?0:Math.PI);
  box(x+.848,y+1.162,z-side*.079,.115,.138,.049,ivory);
  box(x+.848,y+1.162,z-side*.115,.08,.096,.029,black);
  // Open door, hinged into the room.
  solid(x-.722,y+1.138,z-side*.686,.084,2.276,1.372,0x423436,WOOD);
  for(const h of [y+.32,y+1.995])box(x-.675,h,z-side*.686,.022,.035,1.214,gold,BRASS);
  k.rod(x-.608,y+1.032,z-side*1.262,x-.608,y+1.032,z-side*1.086,.034,gold);
}

function bed(k,x,z,side,index,wideRoom=false) {
  const {box,ball,cyl,block}=k;
  const w=wideRoom?1.706:2.03;
  const cover=[0x3e598e,0x8e4242,0x426674,0xdaad85][index%4];
  block(x,z,w,2.206,y+.65,y);
  box(x,y+.22,z,w,.421,2.206,0x822d29,WOOD);
  box(x,y+.513,z,w-.079,.211,2.132,0xf5e5c4);
  box(x,y+.64,z-side*.371,w-.056,.132,1.461,cover,RUG);
  box(x,y+.56,z+side*1.115,w+.046,1.121,.119,0x892428,WOOD);
  for(const s of [-1,1]) {
    ball(x+s*.48,y+.719,z+side*.742,.919,.28,.572,ivory,0,-.18*side);
    box(x+s*.507,y+.702,z-side*.377,.076,.022,1.431,ivory);
    if(wideRoom)continue;
    const u=x+s*1.309,v=z+side*.837;
    box(u,y+.271,v,.506,.546,.54,oak,WOOD);
    block(u,v,.506,.54,y+.559,y);
    cyl(u,y+.696,v,.049,.289,.049,gold,BRASS);
    k.cone(u,y+.896,v,.322,.283,.322,0xffcb97,LAMP_ROOM);
  }
  if(wideRoom) {
    box(x,y+1.112,z+side*1.125,1.462,.433,.071,walnut,WOOD);
    box(x,y+1.112,z+side*1.075,1.364,.379,.045,0xacc5ca,LANDSCAPE);
    return;
  }
  for(const dx of [-1.311,1.311])k.light(x+dx,z+.837*side,.99,.1,.16,2);
}

function consoleUnit(k,x,z,side) {
  k.solid(x,y+.327,z,1.45,.654,.489,oak,WOOD);
  k.box(x,y+.749,z,.137,.232,.13,black);
  k.box(x,y+1.105,z,1.002,.572,.087,black);
  k.box(x,y+1.105,z+side*.054,.926,.511,.034,0x172636,BRASS);
}

function suite(k,x) {
  sofa(k,x+5.029,-2.102,1.616,-1,y);
  table(k,x+5.029,-3.174,1.39,y);
  // Tiled corner bath with a brass spout and folded linen.
  const a=x+6.886,z=-2.633;
  k.cyl(a,y+.377,z,1.743,.757,1.694,0xedc595,TILE);
  k.cyl(a,y+.769,z,1.681,.081,1.638,ivory);
  k.cyl(a,y+.817,z,1.419,.031,1.394,0x80b5b8,BRASS);
  k.rod(a,y+.793,z-.676,a,y+1.078,z-.676,.053,gold);
  k.rod(a,y+1.078,z-.676,a,y+1.078,z-.465,.067,gold);
  k.block(a,z,1.69,1.67,y+.84,y);
  k.box(a,y+.858,z+.681,.676,.104,.182,ivory,RUG);
}

// The roof is lower over the bed heads. Keep all vertical room dividers
// beneath both slopes and leave the full width of the stairway open.
function partition(k,x,z,side) {
  const {box,block}=k;
  const length=side<0?3.37:-1.56-z;
  block(x,z+side*length/2,.132,length,y+2.597,y);
  const step=length/24;
  for(let i=0;i<24;i++) {
    const v=z+side*(i+.5)*step,h=Math.min(2.62,4.276-.797*Math.abs(v+5.6));
    box(x,y+h/2,v,.13,h,step+.003,ivory);
  }
}

export function rooms(k) {
  const {box,solid,flush,cyl}=k;
  for(const [a,b,c,d] of [[-5.2,28.8,-9.6,-3.86],[-5.2,10.104,-3.86,-2.18],
    [14.86,28.8,-3.86,-2.18],[-5.2,28.8,-2.18,-1.49]]) {
    box((a+b)/2,y-.105,(c+d)/2,b-a,.21,d-c,0x776659);
    box((a+b)/2,y+.006,(c+d)/2,b-a,.012,d-c,0x26554c,RUG);
  }
  box(11.8,y+2.633,-5.6,34,.085,4.212,ivory);
  for(const side of [-1,1]) {
    const z=-5.6+side*3.052;
    box(11.8,y+1.851,z,34,.111,3.012,ivory,0,side*.674);
    solid(11.8,y+.545,-5.6+side*4.011,34,1.09,.135,walnut,WOOD);
    for(let i=0;i<9;i++) {
      const x=-3.51+3.89*i;
      box(x,y+1.741,z,.102,.127,2.755,oak,WOOD,side*.674);
    }
  }
  for(const x of [-5.119,28.712]) {
    partition(k,x,-6.276,-1);
    partition(k,x,-3.989,1);
    solid(x,y+1.31,-5.132,.135,2.62,2.297,ivory);
  }
  for(let i=0;i<8;i++)k.lamp(-3.13+4.327*i,-5.13,y+2.589,.274);
  for(const z of [-5.855,-4.402])box(11.8,y+.018,z,33.76,.013,.035,0xd1a678);
  flush('Podkroví a chodba');
  const stops=[];
  for(let i=0;i<7;i++) {
    const a=-1.51+i*4.32,b=a+4.32;
    partition(k,a,-6.276,-1);
    portal(k,a,b,-6.276,1,'10'+(i+1));
    box(a+2.16,y+.016,-7.952,4.233,.017,3.25,i%2?0x425b70:0x435067,RUG);
    bed(k,a+2.621,-8.311,-1,i);
    consoleUnit(k,a+3.156,-6.651,-1);
    plant(k,a+.472,-8.68,y,1.206);
    cyl(a+2.369,y+2.491,-6.973,.381,.151,.381,0xffdca1,LAMP_ROOM);
    stops.push({x:a+1.18,z:-7.129,id:i});
    flush('Pokoj 10'+(i+1));
  }
  for(const [i,a] of [-4.753,16.91].entries()) {
    partition(k,a,-4.585,1);
    partition(k,a+7.96,-4.585,1);
    portal(k,a,a+7.96,-4.585,-1,'A'+(i+1));
    box(a+3.98,y+.016,-3.095,7.85,.017,2.901,0x314d68,RUG);
    bed(alongX(k,a+2.979,0,-2.474),0,0,1,i+4,true);
    suite(k,a);
    cyl(a+3.91,y+2.448,-3.599,.444,.164,.444,0xffdca1,LAMP_ROOM);
    stops.push({x:a+1.18,z:-3.721,id:7+i});
    flush('Apartmá A'+(i+1));
  }
  for(const x of [5.21,8.343,26.78]) {
    sofa(k,x,-2.184,2.342,-1,y);
    table(k,x,-3.41,1.443,y);
  }
  flush('Odpočívadlo pod střechou');
  return stops;
}
