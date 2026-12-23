// Pairs of polychrome figures flanking each register. All proportions are
// local to a corbel. Faces, sleeves, implements and folds catch separate light.
import { K } from './landmarkskit.js';
import { circle, rect } from './landmarks-parts.js';

const gilt = 0xe7b963, skin = 0xb98965, ebony = 0x392722, ivory = 0xd4c3a0;
const coats = [0x44576a,0x674136,ivory,0x773b2a,0x553535,0xc1a06e,0x355266,0x535f40];
const mantles = [0x784132,0x483a2d,ivory,0x385347,0x724332,0xf2daac,0xe4c28b,0x692d29];

function carving(S, id) {
  const k = S.k, dir = id%4<2 ? 1 : -1;
  const bone = id===2, angel = id===5 || id===8, stone = id===8;
  const coat = coats[id], mantle = mantles[id], face = bone ? ivory : skin;
  function paint(hex) { k.set(stone ? 0x987d60 : hex, stone ? K.stone : K.wood); }
  function round(x,v,section,hex,n=7) {
    paint(hex);
    k.lathe(...S.xz(x,v),section.map(([r,y])=>[r,y+S.y]),n);
  }
  function rod(a,b,w,v,hex) {
    const [x,y]=a, dx=b[0]-x, dy=b[1]-y, f=w*.5/Math.hypot(dx,dy);
    const p=(pt,s)=>[pt[0]+s*dy*f,pt[1]-s*dx*f];
    paint(hex);
    S.slab([p(a,-1),p(a,1),p(b,1),p(b,-1)],v,v+w*.78);
  }
  if (bone) {
    for (const sign of [-1,1]) {
      rod([sign*.086,.02],[sign*.118,.4],.053,0,ivory);
      rod([sign*.118,.4],[sign*.072,.747],.061,0,ivory);
      rod([sign*.11,.068],[sign*.05,.03],.057,.05,ivory);
    }
    round(0,0,[[.085,.65],[.145,.749],[.075,.82]],ivory);
    rod([0,.72],[0,1.26],.056,0,ivory);
    for(let i=0;i<5;i++){
      const r=.092+.065*Math.sin(.63*i), y=.865+i*.065;
      round(0,0,[[r-.028,y],[r,y+.021],[r-.012,y+.042]],ivory,6);
    }
  } else {
    // Uneven hem and a contrasting diagonal wrap across the breast.
    for(const s of [-1,1]) round(.091*s,.036,[[.065,0],[.083,.062],[.063,.355]],ebony,5);
    const hem = id===6 || id===0 ? .32 : .11;
    round(0,0,[[.178,hem],[.201,hem+.055],[.136,.786],[.186,1.08],[.083,1.188]],coat,9);
    round(0,0,[[.203,hem+.018],[.207,hem+.059]],gilt,9);
    round(0,0,[[.145,.742],[.15,.786]],gilt,8);
    paint(mantle);
    for (const side of [-1,1]) {
      k.tri(S.P(side*.137,.045,.926),S.P(side*.029,.198,hem+.063),
        S.P(side*.173,.13,hem),S.nx,0,S.nz);
    }
    // Ridges running down the skirt break the outline in raking light.
    paint(coat);
    for(const fold of [-1,0,1]){
      const u=fold*.089;
      for(const sign of [-1,1]) {
        k.tri(S.P(u,.218,hem+.051),S.P(u+sign*.046,.161,hem+.055),
          S.P(u*.68+dir*.014,.131,.747),S.nx,0,S.nz);
      }
    }
    rod([-.136*dir,.713],[.143*dir,1.13],.108,.145,mantle);
    rod([-.16*dir,.76],[.113*dir,1.151],.022,.222,gilt);
  }

  const x = dir*.021;
  round(x,.048,[[.065,1.138],[.072,1.21],[.096,1.254],[.114,1.34],[.106,1.398],[0,1.429]],face);
  paint(face);
  S.slab([[x-.019,1.281],[x+.019,1.281],[x,1.342]],.134,.181);
  paint(bone ? ebony : 0x683728);
  k.tri(S.P(x-.037,.154,1.264),S.P(x+.034,.154,1.267),S.P(x,.151,1.252),S.nx,0,S.nz);
  for (const sign of [-1,1]) {
    paint(ebony);
    if(bone) S.slab(circle(x+sign*.046,1.333,.029,6),.136,.16);
    else {
      k.tri(S.P(x+sign*.016,.167,1.322),S.P(x+sign*.082,.135,1.336),
        S.P(x+sign*.041,.158,1.31),S.nx,0,S.nz);
      paint(mantle);
      k.quad(S.P(x+sign*.082,.134,1.38),S.P(x+sign*.131,.041,1.366),
        S.P(x+sign*.136,.008,1.176),S.P(x+sign*.088,.115,1.231),S.nx,0,S.nz);
    }
    if (angel) {
      paint(gilt);
      S.slab([[sign*.083,.924],[sign*.31,1.154],[sign*.396,1.58],
        [sign*.249,1.487],[sign*.112,1.265]],-.185,-.103);
      rod([sign*.149,1.06],[sign*.343,1.475],.039,-.104,ivory);
    }
    const raised = sign===dir || bone, elbow=[.222*sign,raised ? .842 : .807];
    const palm=[sign*(raised ? .276 : .078),raised?(id===0?1.08:1.013):.759];
    const arm = bone ? .047 : .124;
    rod([sign*.136,1.116],elbow,arm,.036,mantle);
    round(elbow[0],.106,[[0,elbow[1]-arm*.65],[arm*.64,elbow[1]],[0,elbow[1]+arm*.74]],mantle,5);
    rod(elbow,palm,arm,.122,coat);
    round(palm[0],.219,[[0,palm[1]-.064],[.063,palm[1]],[0,palm[1]+.077]],face,5);
  }
  if(!bone) {
    round(x,.024,[[.115,1.354],[.137,1.391],[.112,1.457],[0,1.493]],id===3?ivory:ebony);
    round(x,.024,[[.14,1.386],[.141,1.412]],angel?gilt:mantle);
    if (!angel && id!==0) round(x,.111,[[0,1.088],[.061,1.188],[.08,1.243],[.062,1.269]],id%2?0xa6977f:ebony,5);
  }
  // Mirror, purse, bell rope, lute, scroll, shield, telescope and book.
  switch(id) {
    case 0:
      rod([.277,1],[.312,1.274],.034,.225,gilt);
      paint(gilt); S.slab(circle(.312,1.297,.111,9),.197,.248);
      paint(0x9ea5a4); S.slab(circle(.312,1.297,.085,9),.246,.26); break;
    case 1:
      round(.196,.24,[[0,.694],[.111,.775],[.083,.876],[.029,.946],[.063,.983]],0x93612c); break;
    case 2:
      rod([-.26,.724],[-.26,1.837],.019,.225,ebony);
      round(.284,.214,[[.062,.762],[.017,.875],[.062,.97]],gilt,5); break;
    case 3:
      round(-.041,.277,[[0,.57],[.129,.714],[.108,.794],[0,.895]],0x9a602b);
      rod([-.038,.817],[-.319,1.109],.062,.27,gilt); break;
    case 4:
      rod([.068,.703],[.265,1.22],.091,.23,ivory); break;
    case 5:
      paint(gilt); S.slab(circle(.119,.811,.209,12),.23,.29);
      paint(0xa6a3a1); S.slab(circle(.119,.811,.175,12),.288,.303);
      rod([.119,.683],[.119,.95],.047,.31,gilt);
      rod([.026,.857],[.21,.857],.041,.31,gilt); break;
    case 6:
      rod([.169,.575],[-.341,1.132],.068,.265,gilt); break;
    case 7:
      paint(0x55352b); S.slab(rect(-.291,.887,.031,1.099),.226,.301);
      paint(ivory); S.slab(rect(-.26,.905,.014,1.084),.302,.316); break;
  }
}

export function orlojFigures(S) {
  for (let i=0;i<8;i++) {
    const side=i%4<2?-1:1, outer=i%4===0 || i%4===3;
    const u=side*(outer?3.075:2.43), y=i<4?9.39:3.86;
    const k=S.k, [x,z]=S.xz(u,.456);
    k.set(0x604e40,K.stone);
    k.lathe(x,z,[[.083,y-.55],[.211,y-.257],[.157,y-.179],[.316,y-.081],[.318,y]],8);
    k.set(0xb39974,K.stone);
    k.lathe(x,z,[[.234,y-.24],[.256,y-.184],[.199,y-.16]],8);
    carving(S.sub(u,.503,y),i);
  }
  carving(S.sub(0,.27,11.925),8);
}
