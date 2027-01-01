import { H,ring,sides,gates } from './plan.js';
import { corner,mainDoor,stairTower,shopBays,mark,sheet } from './frontage.js';
import { entrance } from './bridge-plan.js';
import { fittings } from './fittings.js';
import { fascia,streetPane } from './breach.js';

const red=0xc12326, brick=0xbe8761, stone=0xe0dfd9, frame=0x46525c, white=0xfaf9ee;
const roof=3*H;

// A local strip measured along a wall. Positive offsets always face the street.
function strip(k,x,z,side) {
  const [a,b]=sides[side],p=(s,f,y)=>[x+Math.abs(b)*s+a*f,z+Math.abs(a)*s+b*f,y];
  return {
    p,k,side,
    box(s,f,y,w,d,h,col,m='stone',solid=false) {
      const [u,v]=p(s,f,y);k.box(u,v,y,a?d:w,a?w:d,h,col,m,solid);
    },
    sign(s,f,y,w,h,t,bg,ink) {
      const [u,v]=p(s,f,y);
      fascia(k,u,v,y,a?.02:w,a?w:.02,h,()=>k.sign(u,v,y,side,w,h,t,bg,ink));
    }
  };
}

function prior(k,F,len) {
  const {p,box}=F;
  box(len/2,0,-1.7,len,.36,roof+1.7,red,'stone',true);
  for(let n=0;n<3;n++) {
    const wall=n===1&&len>13, count=Math.ceil(len/(wall?13:4.5)),pitch=len/count;
    for(let i=0;i<count;i++) {
      const s=(i+.5)*pitch, y=n*H+(n===2?3:2.52);
      const w=pitch*.437,h=n===2?1.38:1.96,c=Math.min(.76,w*.38);
      if(wall) {
        box(s,.222,y-h,2*w,.016,2*h,brick);
        for(let j=-9;j<=9;j++)box(s,.26,y+j*.19,2*w-(Math.abs(j)>6?1:0),.018,.027,0x966347);
        for(const dh of [-.26,.26])box(s,.32,y+dh,2*w,.2,.11,0x815b49);
      } else {
        const split=y+h*.45;
        for(const sign of [-1,1])for(const upper of [false,true]){
          const edge=s+w*sign,inner=edge-c*sign,lo=upper?split:y-h,hi=upper?y+h:split;
          const [u,v]=p(s+w*sign/2,.23,lo),along=F.side==='S'||F.side==='N';
          streetPane(k,u,v,lo,()=>{
            k.solids.add(u,v,lo,along?w:.038,along?.038:w,hi-lo,'glass');
            const quad=(a,b,c,d)=>k.quad(a,b,c,d,0x567282,'mirror');
            const at=(x,t)=>p(x,.23,t);
            if(upper){
              const start=Math.max(split,hi-c);
              if(start>split)quad(at(s,lo),at(edge,lo),at(edge,start),at(s,start));
              quad(at(s,start),at(edge,start),at(inner,hi),at(s,hi));
            }else{
              quad(at(s,lo),at(inner,lo),at(edge,lo+c),at(s,lo+c));
              quad(at(s,lo+c),at(edge,lo+c),at(edge,hi),at(s,hi));
            }
          });
        }
        box(s,.28,y-h,.09,.13,2*h,red);
        box(s,.28,y+h*.45,w*2,.13,.09,red);
        box(s,.27,y-h-.07,w*2-c*2,.25,.07,0x86232b);
      }
      box(s-w-.16,.19,n*H,.03,.04,H,0x971d20);
    }
  }
}

function curtain(F,start,end,y,top) {
  const {box}=F,len=end-start,mid=(start+end)/2;
  const bays=Math.ceil(len/2.1);
  for(let i=0;i<bays;i++)for(let lo=y;lo<top-.001;lo+=2.6){
    const s=start+(i+.5)*len/bays,[u,v]=F.p(s,.06,lo);
    streetPane(F.k,u,v,lo,()=>box(s,.06,lo,len/bays,.21,Math.min(2.6,top-lo),0x44647a,'mirror',true));
  }
  for(let i=0;i<=bays;i++)box(start+i*len/bays,.23,y,.066,.14,top-y,frame);
  for(let i=y;i<top;i+=2.6)box(mid,.24,i,len,.14,.08,0x8c999d);
  for(let i=H-.95;i<top;i+=H)if(i>=y)box(mid,.185,i,len,.03,.84,0x223447,'mirror');
}

function portal(F,s,width,part) {
  const {box,sign}=F, band=frame;
  const w=width+4.8;
  box(s,1.3,4,w,3.8,.55,band);
  box(s+width/2+1.92,.98,0,.92,3.2,4.1,band,'stone',true);
  box(s,1.34,3.94,w-.6,3,.07,0x663739);
  for(let i=-4;i<=4;i++)box(s+i*(w-1)/9,2.4,3.9,.22,.22,.05,0xffedbe,'lamp');
  for(const d of [-1,1]){
    part(d,()=>{
      box(s+d*width*.4,-.17,.04,width*.2,.2,3.65,0x71a1b3,'glass',true);
      box(s+d*width*.4,-.17,1.3,width*.2,.27,.12,white);
    },'glass');
    for(const scale of [.3,.5])box(s+d*width*scale,-.17,0,.11,.25,3.7,frame,'stone',true);
  }
  box(s,-.17,3.65,width,.55,.35,frame);
  sign(s,3.24,4.28,w-.55,.45,'PALÁC   /   VSTUP',band,white);
}

function sidePanel(F,x,r,isCorner,street) {
  const {box}=F,w=r-x,p=(x+r)/2;
  if(isCorner){curtain(F,x,r,-1.8,roof);return;}
  box(p,0,-1.8,w,.38,roof+1.8,stone,'stone',true);
  const count=Math.ceil(w/4.5);
  for(let j=0;j<count;j++){
    const dx=w/count,s=x+(j+.5)*dx;
    if(street && j%5!==4 && dx>2){
      for(const side of [-1,1]){
        const x=s+side*(dx-.35)/4,[u,v]=F.p(x,.28,.25);
        streetPane(F.k,u,v,.25,()=>box(x,.28,.25,(dx-.35)/2,.15,3.65,0x48677a,'mirror',true));
      }
      box(s,.38,.28,.08,.08,3.62,frame);
      box(s,.4,3.35,dx-.3,.2,.11,frame);
      box(s,.38,.13,dx-.27,.4,.16,0x868783);
    }
    box(s-dx*.5,.204,0,.038,.03,roof,0xb1b5b4);
  }
  for(let i=0;i<roof;i+=1.3)box(p,.202,i,w,.03,.035,0xadb2b5);
  box(p,.31,4.43,w,.8,.24,0xadada7);
  box(p,.38,11.8,w,1.02,.52,0xc0c2be);
}

function bridgeDoor(F) {
  const {box,sign}=F,s=entrance;
  // The return stair stands against a red panel. Recess the upper
  // entrance behind the two stone jambs and leave the ground floor closed.
  box(86.5,.015,-1.8,15,.33,H+1.8,0x737576,'stone',true);
  box(86.5,.015,9.45,15,.33,roof-9.45,stone,'stone',true);
  box(86.5,.47,13.53,15,.88,2.07,0x53585a);
  box(86.5,1,13.48,15,2.44,.17,0xbcbeba);
  box(81.85,.32,-1.72,5.7,.64,13.54,0xb31e39,'stone',true);
  for(let i=1;i<6;i++)box(79+i*.95,.647,-1.7,.022,.025,13.5,0x8c1f36);
  box(81.85,.32,11.82,5.7,.64,1.71,stone,'stone',true);
  box(87.35,0,H,5.3,.24,4.25,frame,'stone',true);
  sheet(F,84.7,90,H,9.45,.19,true,[86.48,88.24],[8.37]);
  sign(87.35,.34,8.85,4.45,.68,'UNCLE SAM',0x252327,white);
  for(const x of [84.7,86.48,88.24,90])box(x,.23,H,.075,.16,4.25,white);
  for(const d of [-1,1]){
    const x=s+d*1.7;
    sheet(F,x-.29,x+.29,H,H+3,.04);
    for(const n of [1.4,1.99])box(s+d*n,.03,H,.085,.22,3,frame,'stone',true);
    box(x,.11,H+1.24,.57,.035,.086,white);
  }
  box(s,0,H+3,4,.4,1.25,frame,'stone',true);
  sign(s,.24,H+3.57,3.8,.56,'PALÁC   /   VSTUP',frame,white);
  F.k.sign(s,.24,H+3.57,'N',3.8,.56,'VÝCHOD   /   PALACKÉHO',frame,white);
  box(s,.33,H+2.99,.29,.12,.12,0x20232b);
}

export function exterior(k) {
  k.facade=true;
  ring.forEach(([u,v],i)=>{
    const [x,z]=ring[(i+1)%ring.length],lo=Math.min(x,u),bottom=Math.min(v,z);
    const side=x>u?'S':x<u?'N':z>v?'E':'W';
    const F=strip(k,lo,bottom,side),len=Math.abs(x-u)+Math.abs(z-v);
    const gate=gates.find(g=>g.side===side&&g.u>=lo&&g.u<=Math.max(u,x)&&g.v>=bottom&&g.v<=Math.max(v,z));
    const gap=gate&&(gate.u-lo+gate.v-bottom);
    if(gate===gates[0]){
      corner(F,0,22.2,gate);
      mainDoor(F,gate,fittings(k,'gate'+gate.side+'.'+gate.u+'.'+gate.v));
      stairTower(F,v=>strip(k,0,v,'S'));
      shopBays(F,26.42,len);
    }else if(side==='S'&&lo===59){
      shopBays(F,0,79-lo);
      bridgeDoor(strip(k,0,0,'S'));
      shopBays(F,94-lo,len-11.1);
      corner(F,len-11.1,len);
    }else{
      function run(l,r){
        if(r<=l)return;
        const a=lo+(x===u?0:l),b=bottom+(z===v?0:l);
        if(a<45)prior(k,strip(k,a,b,side),r-l);
        else {
          const corner=side==='E'&&(b<32||b>=119&&b<147);
          sidePanel(F,l,r,corner,b<1||side==='E'||side==='W'&&a===118);
        }
      }
      const splits=[0,len];
      if(side==='E'&&u===178)splits.push(9);
      if(gate)splits.push(gap-gate.width/2,gap+gate.width/2);
      splits.sort((a,b)=>a-b);
      for(let j=1;j<splits.length;j++){
        const l=splits[j-1],r=splits[j];
        if(gate&&l<gap&&r>gap){
          curtain(F,l,r,4,roof);
          portal(F,gap,gate.width,fittings(k,'gate'+gate.side+'.'+gate.u+'.'+gate.v));
        }else run(l,r);
      }
    }
    // Meet both eaves at a square mitre. The fin continues past the roof.
    function cornice(l,r){
      F.box((l+r)/2,.35,roof,r-l,3.7,.32,0xbabdc0);
      F.box((l+r)/2,.4,roof+.31,r-l,3.9,.13,0x707b85);
    }
    if(gate===gates[0]){
      cornice(-2.35,22.18);
      cornice(26.47,len+.725);
    }else if(side==='S'&&lo===59)cornice(-.725,len-1.55);
    else {
      F.box(len/2,.35,roof,len+1.45,lo<45?1:3.7,.48,lo<45?red:0xbabdc0);
      F.box(len/2,.4,roof+.46,len+1.6,lo<45?1.1:3.9,.15,0x707b85);
    }
  });
  const east=strip(k,171,0,'E');
  const south=strip(k,0,0,'S');
  for(const [f,x,width,slot] of [
    [east,36,13,2],[east,49,6.6,3],[east,64,7.3,4],[east,80,10,5],[east,97,5,6],
    [south,149,5,6],[south,139,4.7,7],[south,119,6.6,3],[south,69,11,2]
  ])mark(f,x,1.11,8.5,width,1.78,slot);
  for(const [f,x,text,c,w] of [[strip(k,178,0,'E'),169,'INTERSPORT',0x125397,15],
    [strip(k,126,196,'N'),14,'PALÁC PARDUBICE',0x1862a1,17],[strip(k,126,196,'N'),38,'CINEMA CITY',0xe96019,16]]){
    f.box(x,.37,7.36,w,.42,2.65,0xf2f2ef);
    f.sign(x,.62,8.7,w-.2,2.45,text,0xf2f2ef,c);
  }
  for(const [f,x] of [[south,12],[strip(k,-9,9,'W'),10]]) {
    for(let j=-5;j<=5;j+=5)f.box(x+j,-.6,roof,.18,.2,2.9,frame);
    f.sign(x,-.3,roof+2.35,13,2.9,'TESCO',white,red);
    for(let j=-2;j<=2;j++)f.box(x+j*2.35,-.3,roof+.82,1.9,.24,.31,0x145599);
  }
  south.sign(4,3.28,4.32,7,.54,'ELEMENT GYMS',0x202125,0xc4ed30);
  k.facade=false;
  k.solids.plaza?.draw(k);
  for(const {a,b,gate,length,drop} of k.solids.approaches) {
    if(gate===gates[0])continue;
    const n=Math.ceil(drop/.15);
    for(let i=0;i<n;i++){
      const t=length*(i+.5)/n,w=gate.width+3.2,d=length/n;
      k.box(gate.u+a*t,gate.v+b*t,-2,a?d:w,a?w:d,2-drop*i/n,0xbab6ad,'stone');
    }
    for(let j of [-1,1]){
      const x=gate.u+a*3+b*j*(gate.width/2+1.35),z=gate.v+b*3+a*j*(gate.width/2+1.35);
      k.box(x,z,-1,.52,.52,1.72,frame,'stone',true);
      k.box(x,z,.67,.56,.56,.08,white,'light');
    }
  }
}
