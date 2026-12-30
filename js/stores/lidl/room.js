import { kitchenKit } from '../mcdonalds/kit.js';
import { oak,steel,lamp } from '../mcdonalds/materials.js';
import { acquireArt, releaseArt, fruit, specials } from './print.js';
import { lightBoxes, vestibule } from './displays.js';
import { foodBatch } from './food.js';

const dark=0x25292c, black=0x121518, silver=0xb6b8b9, timber=0xc59869;
const white=0xfff9ec, red=0xd4141d, blue=0x03569d, turn=Math.PI/2;

function banner(K,name,b,a,y,w,h,top,colour=dark) {
  const {box,panel}=K;
  if(top<y+h/2+.03) return;
  const drop=top-y-h/2;
  for(const s of [-1,1]) box(b+s*w*.355,top-drop/2,a,.018,drop,.018,silver,steel);
  box(b,y,a,w+.04,h+.04,.08,colour);
  for(const d of [1,-1]) panel(name,b,y,a-d*.053,w,h,d>0?0:Math.PI);
}

function bakery(K,L,f,ceiling,food) {
  const {box,panel}=K;
  const dir=f.b<L.room.W/2?1:-1, yaw=dir*turn;
  const x=f.b, n=Math.round(f.len/1.3);
  const height=Math.min(ceiling-.08,4.14);
  // Light oak lintel, heated tray compartments, dark upper wall and wheat crest.
  box(x,2.1,f.a,.57,.45,f.len,black);
  box(x+dir*.265,2.635,f.a,1.08,.64,f.len+.12,timber,oak);
  panel('oven',x+dir*.822,2.635,f.a,Math.min(3.84,f.len),.61,yaw);
  box(x+dir*.64,2.29,f.a,.096,.04,f.len-.08,0xffcf90,lamp);
  if(height>3.32) {
    box(x,(height+2.94)/2,f.a,.48,height-2.94,f.len,black);
    panel('ear',x+dir*.262,(height+2.94)/2,f.a,1.61,height-2.98,yaw);
  }
  for(const side of [-1,1]) {
    const z=f.a+side*(f.len/2-.025);
    box(x+dir*.075,1.15,z,.68,2.3,.085,timber,oak);
  }
  for(let i=0;i<n;i++) {
    const a=f.a+(i-(n-1)/2)*1.3;
    panel('wood',x+dir*.269,.29,a,1.288,.53,yaw);
    for(const z of [-.61,0,.61]) box(x+dir*.285,1.29,a+z,.09,1.51,.044,black);
    for(let j=0;j<4;j++) {
      const y=.57+j*.385;
      box(x+dir*.32,y,a,.21,.066,1.26,dark);
      box(x+dir*.32,y+.305,a,.045,.02,1.18,0xffc880,lamp);
      for(const side of [-1,1]) {
        panel((i+j)%2?'rohlik':'chleb',x+dir*.436,y+.014,a+side*.31,.186,.121,yaw);
        for(let l=0;l<3;l++) {
          const crust=(i*17+l*11+j*5)%4;
          const z=a+side*.32+(l-1)*.172;
          const roll=(i+j)%2;
          const shade=roll ? [0xe29d4f,0xf5c270,0xedb568,0xd18d37] : [0xc58440,0xd79347,0xad6924,0x96511e];
          food.piece(x+dir*.344,y+(roll?.079:.103),z,.111,roll?.043:.071,roll?.044:.083,
            shade[crust],(l-1)*.17,roll?.031:0);
        }
      }
    }
  }
}

function fresh(K,L,ceiling,food) {
  const {box,panel}=K;
  const islands=L.fixtures.filter(f=>f.t==='produce');
  if(!islands.length) return;
  banner(K,'market',L.lane.c,L.aAisle0+.27,2.95,3.54,.87,ceiling,0x273c22);
  for(const [i,f] of islands.entries()) {
    const dir=f.b<L.lane.c?1:-1;
    const center=f.b-dir*.22;
    box(center,1.12,f.a,.028,.47,.03,silver,steel);
    box(center,1.36,f.a,.52,.36,.046,black);
    panel(fruit[i%4],center,1.36,f.a-.033,.49,.332);
    // Small stacks visible above the rim, pitched like the crates below.
    for(let j=0;j<4;j++) for(let k=0;k<8;k++) {
      const p=L.seed(54+i*39+j*8+k), z=f.a+(k-3.5)*.28+p*.07;
      const t=(j-1.5)*.224;
      const banana=i%4===3;
      const c=[0xbd3c24,0xe5381c,0xc18a4a,0xf6d546,0x8db539,0xdf391b][i%6];
      const size=.072+p*.021;
      food.piece(f.b-dir*t+p*.04,.826+t*.38,z,banana?.107:size,banana?.04:size*.9,
        banana?.043:size,c,p*2,banana?.045:0);
    }
  }
}

function checkouts(K,L,ceiling) {
  const {panel,box}=K;
  for(const t of L.tills) {
    const {a,b,i}=t;
    const x=b-.3,z=a+1.53;
    box(x,2.19,z,.37,.53,.36,blue);
    for(const sign of [-1,1]) panel('n'+i,x,2.19,z+sign*.194,.342,.5,sign<0?0:Math.PI);
    box(x,2.485,z,.32,.052,.25,white,lamp);
    for(const s of [-1,1]) box(b-.05+s*.30,.89,a+.68,.035,.075,1.8,silver,steel);
    box(b-.05,.869,a-.48,.47,.016,.43,0x172327);
    box(b-.05,.886,a-.48,.43,.014,.017,red,lamp);
    box(b-.05,.762,a-1.17,.65,.076,.83,silver,steel);
    box(b-.05,.425,a-1.608,.59,.63,.03,dark);
    panel('poster',b-.05,.44,a-1.634,.49,.291);
    box(b+.18,1.11,a-.96,.125,.22,.077,black);
    box(b+.18,1.16,a-.916,.09,.08,.019,0x60b1cf,lamp);
    for(const s of [-1,1]) {
      box(b-.05+s*.30,.16,a+.68,.024,.195,1.78,dark);
      box(b-.05+s*.30,.736,a+.68,.026,.067,1.78,blue);
      panel('poster',b-.05+s*.32,.47,a+.68,.76,.365,s*turn);
    }
  }
  if(L.tills.length>1) banner(K,'till',L.tills[1].b,L.aTill1+.22,3.03,2.45,.62,ceiling);
  if(L.selfs.length>1) {
    const x=(L.selfs[0].b+L.selfs[1].b)/2;
    banner(K,'self',x,L.aTill1+.12,2.93,2.86,.8,ceiling);
    for(const f of L.fixtures.filter(f=>f.t==='self')) {
      const s=f.face;
      box(f.b,1.324,f.a,.205,.515,.592,black);
      panel('kiosk-screen',f.b+s*.115,1.34,f.a,.54,.35,s*turn);
      box(f.b+s*.22,1.028,f.a,.074,.014,.295,red,lamp);
      box(f.b,.51,f.a,.548,.123,.604,blue);
    }
  }
}

function offers(K,L,ceiling) {
  const {box,panel}=K;
  for(const f of L.fixtures) {
    if(f.t==='gondola') {
      const end=f.a-f.len/2;
      if(f.a-L.aAisle0-f.len/2<1.3) {
        box(f.b,1.965,end+.1,.997,.25,.268,dark);
        panel(f.cat,f.b,1.969,end-.05,.977,.212);
      }
    } else if(f.t==='bins') {
      const end=f.a-f.len/2;
      banner(K,'week',f.b,end+Math.min(3.05,f.len*.39),2.79,2.56,.773,ceiling,red);
      for(let j=0;j<f.len-1;j+=2.6) {
        const a=end+j+.68;
        box(f.b,1.108,a,.028,.46,.03,black);
        box(f.b,1.393,a,.542,.386,.034,dark);
        panel(specials[Math.round(j/2.6)%2],f.b,1.393,a-.028,.51,.354);
      }
      panel('action',f.b,.544,end-.029,1.048,.275);
    } else if(f.t==='freezer') {
      for(let i=0;i<Math.floor(f.len/2.6);i++) for(const s of [-1,1])
        panel('action',f.b+s*.492,.676,f.a-f.len/2+i*2.6+1.3,.9,.242,s*turn);
    } else if(f.t==='chiller') {
      const n=Math.max(1,Math.floor(f.len/6.5));
      box(f.b,2.708,f.a,f.len,1.205,.53,dark);
      for(let i=0;i<n;i++) {
        const b=f.b+(i-(n-1)/2)*f.len/n;
        const id=i%3===2?'action':'dairy';
        panel(id,b,2.759,f.a-.284,Math.min(f.len/n,3.1),id==='action'?.67:.51);
        if(id==='action') box(b,2.242,f.a, f.len/n,.228,.589,red);
        box(b,1.886,f.a-.42,f.len/n-.085,.027,.059,white,lamp);
      }
    }
  }
}

export function lidlRoom(site,L,group,lighting,colliders,ceiling) {
  const art=acquireArt(), K=kitchenKit(site,L,group,lighting,art);
  const removeSigns=lightBoxes(site,group,art);
  const removeEntry=vestibule(K,site,L,group,colliders);
  const bk=L.fixtures.find(f=>f.t==='bakery');
  const food=foodBatch(site,L,group,lighting);
  if(bk) bakery(K,L,bk,ceiling,food);
  fresh(K,L,ceiling,food);
  const removeFood=food.finish();
  offers(K,L,ceiling);
  checkouts(K,L,ceiling);
  const batch=K.finish();
  return {dispose(){batch.dispose(); removeSigns(); removeEntry(); removeFood(); releaseArt();}};
}
