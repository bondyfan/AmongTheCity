import { H } from './plan.js';
import { fascia,streetPane } from './breach.js';

const roof=3*H, aluminium=0x9ca6a8, gasket=0x243036, navy=0x22245e;
const ash=0xdbdad6, sill=0x8c9092;

// One optical interface per pane. The solid has thickness for footsteps,
// traces and shards, without a second layer of alpha on the back of a box.
export function sheet(F,l,r,y,t,f=.095,solid=true,posts=[],rails=[]) {
  const {p,k,side}=F;
  const xs=[l,...posts.filter(x=>x>l+.08&&x<r-.08),r];
  const ys=[y,...rails.filter(z=>z>y+.08&&z<t-.08),t];
  for(let i=1;i<xs.length;i++)for(let j=1;j<ys.length;j++){
    const a=xs[i-1],b=xs[i],lo=ys[j-1],hi=ys[j];
    const [u,v]=p((a+b)/2,f,lo),east=side==='E';
    streetPane(k,u,v,lo,()=>{
      if(solid)k.solids.add(u,v,lo,east?.09:b-a,east?b-a:.09,hi-lo,'glass');
      k.quad(p(a,f,lo),p(b,f,lo),p(b,f,hi),p(a,f,hi),0xffffff,'streetGlass');
    });
  }
}

export function corner(F,l,r,main) {
  const {box}=F,mid=(l+r)/2,w=r-l;
  const band=(y,h,col)=>box(mid,.018,y,w,.18,h,col,'stone',true);
  band(-1.85,1.94,sill);
  band(4.64,.63,gasket);
  band(9.25,1.48,0x293036);
  band(14.55,roof-14.55,0x242a30);
  const a=main?main.v-main.width/2:0,b=main?main.v+main.width/2:0;
  const pitch=w/Math.round(w/1.85);
  const posts=Array.from({length:Math.round(w/pitch)},(_,i)=>l+i*pitch);
  const row=(x,z,y,t)=>sheet(F,x,z,y,t,.095,true,posts,[2.52,7.27,12.64]);
  if(main){
    row(l,a,.09,3.54);
    row(b,r,.09,3.54);
  }else row(l,r,.09,3.54);
  for(const [lo,hi] of [[3.54,4.64],[5.27,9.25],[10.73,14.55]])row(l,r,lo,hi);
  for(let i=0;i<=Math.round(w/pitch);i++){
    const s=l+pitch*i,y=main&&s>a&&s<b?3.54:0;
    box(s,.031,y,.092,.22,roof-y,gasket);
    box(s,.163,y,.044,.052,roof-y,aluminium);
  }
  for(const y of [.09,2.52,3.54,4.64,5.27,7.27,9.25,10.73,12.64,14.55]){
    function rail(x,z){
      box((x+z)/2,.105,y-.052,z-x,.22,.104,gasket);
      box((x+z)/2,.225,y-.029,z-x,.03,.058,aluminium);
    }
    if(main&&y<3.54){rail(l,a);rail(b,r);}
    else rail(l,r);
  }
  // Slim inner posts stand behind the continuous external pressure caps.
  for(let i=2;i*pitch<w-.5;i+=3){
    const s=l+i*pitch;
    box(s,-.18,main&&s>a&&s<b?H:0,.21,.33,main&&s>a&&s<b?2*H:roof,0xd4e1e2,'in');
  }
}

export function mainDoor(F,gate,part) {
  const {box}=F,s=gate.v,w=gate.width;
  // Shallow display against the closed end wall of the corner shop.
  box(3.3,-1.16,.015,5.75,.22,4.59,0x29302e,'in',true);
  box(3.3,-1,2.88,5.65,.17,.89,0x171d1c,'in');
  F.sign(3.3,-.89,3.33,4.8,.69,'R I T U A L S',0x171d1c,0xeee9da);
  for(const x of [1.52,3.3,5.08]){
    box(x,-.78,.025,1.56,.54,.56,0x332722,'in',true);
    for(const z of [-.75,.75])box(x+z,-.8,.54,.037,.39,2.08,0x957957,'in');
    for(let i=0;i<3;i++){
      const y=.6+.68*i;
      box(x,-.77,y,1.52,.38,.069,0x845d43,'in');
      box(x,-.56,y,.95,.032,.018,0xf5c587,'light');
      for(let j=-2;j<=2;j++){
        const c=[0xbba291,0x7d432f,0x38625d][(i+j+3)%3];
        box(x+j*.254,-.74,y+.07,.196,.24,.31+.06*(j%2),c,'in');
      }
    }
  }
  // Slim handrails and planters behind the windows of the café floors.
  for(const base of [H,2*H]){
    box(10.85,-.54,base+1.01,21.3,.086,.055,aluminium,'stone',true);
    for(let j=0;j<11;j++)box(1.02+j*1.94,-.54,base,.04,.06,1.03,aluminium);
    for(let j=0;j<5;j++){
      const x=1.6+j*4.06;
      box(x,-.89,base,.82,.59,.63,0x943e31,'in',true);
      for(let i=-1;i<=1;i++)box(x+i*.226,-.88,base+.62,.224,.37,i?.31:.49,0x43583f,'in');
    }
  }
  mark(F,6.42,-.22,8.28,1.36,1.36,8);
  // The blue canopy turns the corner, with a single pier at the north end.
  const start=-2.24,end=s+w/2+.92,span=end-start,mid=(start+end)/2;
  box(mid,1.34,3.49,span,2.7,1,navy,'enamel');
  box(-1.12,-2.14,3.49,2.24,4.28,1,navy,'enamel');
  box(end-.38,1.32,-.06,.76,2.74,3.57,navy,'enamel',true);
  box(mid,2.7,3.976,span,.025,.018,0x121330);
  for(let i=1;i<9;i++)box(start+i*span/9,2.7,3.49,.018,.022,1,0x141532);
  for(let i=0;i<7;i++)box(end-.38,2.7,i*.5,.76,.024,.016,0x151538);
  for(let i=0;i<4;i++)box(mid-.4,.51+i*.61,3.45,span-.81,.6,.045,0x191c39);
  for(let i=0;i<9;i++){
    const x=start+1+i*1.72;
    box(x,1.88,3.418,.24,.24,.036,gasket);
    box(x,1.88,3.4,.15,.15,.021,0xffe6be,'lamp');
  }
  // Separate freestanding letters above the hem, offset from the glass.
  for(const x of [.15,1.7,3.27,4.82,6.45])
    box(x,2.41,4.49,.047,.085,1.12,0x404552);
  box(3.35,2.46,5.49,7.1,.07,.058,0x535960);
  mark(F,1.02,2.56,6.04,2.92,2.92,0);
  mark(F,4.93,2.56,6.04,4.45,1.8,1);

  // The runners frame the original walkable gap. Both breakable sidelights
  // keep their fixture IDs, including the decals on the moving glass.
  box(s,0,3.04,w,.48,.21,aluminium);
  box(s,-.18,3.47,w,.49,.09,gasket);
  for(const d of [-1,1]){
    box(s+d*1.8,-.165,3.23,.06,.12,.27,aluminium);
    box(s+d*3.1,.19,1.23,.19,.09,.38,0x445159);
    box(s+d*3.1,.24,1.4,.109,.02,.077,0xc0e2e8,'light');
  }
  box(s,.14,3.04,w,.24,.046,gasket);
  sheet(F,s-w/2,s+w/2,3.25,3.54);
  box(s,.284,3.056,.29,.12,.128,0x172129);
  for(const d of [-1,1]){
    const x=s+d*w*.4;
    part(d,()=>{
      sheet(F,x-w*.1,x+w*.1,.04,3.04,-.17);
      for(const h of [.88,1.44])for(let i=-3;i<=3;i++)
        box(x+i*.146,-.157,h,.062,.025,.052,0xedf2ee,'light');
    },'glass');
    for(const scale of [.3,.5])box(s+d*w*scale,-.17,0,.088,.24,3.06,aluminium,'stone',true);
    box(x,-.17,.025,w*.2,.2,.08,aluminium);
    box(s+d*(w/2+.1),.012,0,.096,.32,3.5,gasket);
  }
  box(s,.015,.013,w,.38,.023,sill);
  box(s,.714,.008,w-.25,1.01,.016,0x33363b);
  for(let i=0;i<14;i++)box(s,.26+i*.07,.024,w-.28,.016,.005,0x55585a);
}

// Coordinates in a dedicated transparent lettering atlas. Cutout faces
// write depth so they are not reordered with the panes behind them.
export function mark(F,s,f,y,w,h,index) {
  const {p,k}=F;
  const uv=index===8?[.5,.5,.75,.75]:index===0?[0,.5,.5,1]:index===1?[.5,.75,1,1]:
    [index%2*.5,.5-(Math.floor(index/2))*.125,index%2*.5+.5,.625-Math.floor(index/2)*.125];
  const [u,v]=p(s,f,y),east=F.side==='E'||F.side==='W';
  fascia(k,u,v,y,east?.08:w,east?w:.08,h,()=>{
    for(let i=0;i<=3;i++){
      const at=(x,z)=>p(s+x*w/2,f+i*.021,y+z*h/2);
      k.quad(at(-1,-1),at(1,-1),at(1,1),at(-1,1),i===3?0xffffff:0x585569,'brand',1,uv);
    }
  });
}

export function stairTower(east,south) {
  const {box}=east;
  box(22.46,1.02,-1.6,.56,2.18,roof+1.6,ash,'stone',true);
  box(22.46,-1.34,roof,.56,6.9,22.32-roof,ash,'stone',true);
  box(24.57,0,-1.6,3.66,.25,23.39,0x233541,'stone',true);
  box(24.58,1.01,-1.6,3.68,2.1,1.77,sill,'stone',true);
  sheet(east,22.74,26.42,.17,21.77,2.04,true,[23.98,25.18],
    Array.from({length:12},(_,i)=>.198+i*1.79));
  const blade=south(22.18);
  for(let i=0;i<31;i++){
    const y=i*.72;
    box(22.46,2.126,y,.56,.042,.022,sill);
    if(y<roof){
      blade.box(172.06,.018,y,2.1,.04,.021,0x99999a);
      continue;
    }
    blade.box(169.66,.018,y,6.9,.04,.021,0x99999a);
    for(let j=0;j<4;j++)blade.box(166.4+j*1.74,.024,y,.019,.04,.72,0xb2b1ad);
  }
  mark(blade,170.71,.1,20.05,3.78,3.78,0);
  for(let i=0;i<4;i++){
    box(22.78+i*1.2,2.07,0,.085,.17,21.87,gasket);
    box(22.78+i*1.2,.46,0,.17,.57,21.87,aluminium);
  }
  for(let j=0;j<13;j++)box(24.58,2.1,.15+j*1.79,3.69,.2,.096,gasket);
  box(24.58,1.11,21.73,3.69,2.24,.15,gasket);
  box(26.39,1.1,-1.6,.16,2.18,23.48,ash,'stone',true);
}

// Real reveals, backboards and merchandise in shallow street-facing cases.
// Keep the existing shop partitions and stock on the aisle side untouched.
export function shopBays(F,l,r) {
  const {box}=F,mid=(l+r)/2,w=r-l,n=Math.round(w/7.9),pitch=w/n;
  box(mid,.015,-1.8,w,.33,roof+1.8,ash,'stone',true);
  box(mid,.53,5.05,w,.82,8.48,ash);
  box(mid,.47,13.53,w,.88,2.07,0x53585a);
  box(mid,1,13.48,w,2.44,.17,0xbcbeba);
  for(const y of [8.14,8.86])box(mid,1.01,y,w,.08,.049,0x6a6b6d);
  for(let y=5.72;y<13.45;y+=.74)box(mid,.947,y,w,.021,.015,0xbdbcb8);
  for(let i=0;i<n;i++){
    const x=l+(i+.5)*pitch,len=pitch-1.6;
    for(const d of [-1,1])box(x+d*(pitch-.8)/2,.55,-1.68,.8,.82,6.73,ash,'stone',true);
    box(x,.52,-1.7,len,.76,1.13,sill,'stone',true);
    box(x,.21,-.57,len,.07,5.62,[0x48515b,0x9c7e69,0x444444][i%3],'in');
    box(x,.61,4.45,len,.81,.6,gasket);
    box(x,1.46,4.43,len,1.31,.069,0x525960);
    for(const d of [-1,1])box(x+d*len*.39,1.42,4.36,.1,1.4,.12,aluminium);
    for(let j=0;j<=4;j++)box(x+(j/4-.5)*len,.913,-.57,.069,.154,5.02,gasket);
    box(x,.918,3.54,len,.16,.087,gasket);
    sheet(F,x-len/2,x+len/2,-.57,4.45,.915,true,[x-len/4,x,x+len/4],[3.58]);
    for(let j=-1;j<=1;j++){
      const c=[0xb5926b,0x43535c,0x9c5145,0x677474][(i+j+1)%4],t=x+j*len*.28;
      box(t,.55,-.56,1.12,.52,.54,0xddd4cb,'in');
      box(t,.56,-.02,.049,.05,1.95,gasket,'in');
      box(t,.56,.61,.58,.31,.89,c,'in');
      box(t,.56,1.5,.63,.29,.45,c,'in');
      for(const d of [-1,1])box(t+d*.37,.56,1.1,.09,.27,.76,c,'in');
      box(t,.56,1.92,.17,.19,.16,sill,'in');
      box(t,.53,3.94,1.03,.22,.05,0xffdeb1,'light');
    }
  }
}
