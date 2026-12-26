// The advertised 2026 editions run 21 March to 12 April and 28 November
// to 6 January. For other years follow the same Easter and Advent weekends.
// Do not let a client in another time zone change the collision layout.
import { K, hash2 } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { block, round, rod } from '../brno-centrum/detail.js';

const day=86400000;
let dateFormat;
function easter(y) {
  // Gregorian computus (Meeus/Jones/Butcher).
  const a=y%19,b=Math.floor(y/100),c=y%100;
  const f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3);
  const h=(19*a+b-Math.floor(b/4)-g+15)%30;
  const l=(32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7;
  const m=Math.floor((a+11*h+22*l)/451), n=h+l-7*m+114;
  return Date.UTC(y,Math.floor(n/31)-1,n%31+1);
}

export function marketSeason(ms,season='auto'){
  dateFormat??=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'});
  const t=Date.parse(dateFormat.format(ms)+'T00:00:00Z'),y=new Date(t).getUTCFullYear();
  const dec3=Date.UTC(y,11,3);
  const opening=dec3-(new Date(dec3).getUTCDay()+1)*day;
  if((season==='auto'||season==='winter')&&(t>=opening||t<=Date.UTC(y,0,6)))return 'christmas';
  const d=(t-easter(y))/day;
  return (season==='auto'||season==='spring')&&d>=-15&&d<=7?'easter':null;
}

// The market's footprint is a design estimate. Flank the open centre,
// avoiding the meridian, the clock audience and all through footways.
// East and south in metres from the square origin, then outward normal.
export const stalls=[
  [-43,-27,0,1],[-38.8,-27,0,1],[-34.6,-27,0,1],[-30.4,-27,0,1],[-26.2,-27,0,1],
  [-41,-8,0,-1],[-36.8,-8,0,-1],[-26,-8,0,-1],[-21.8,-8,0,-1],
  [-2.7,-30,-1,.1],[-2.2,-25.8,-1,.1],[-1.7,-21.6,-1,.1],[-1.2,-17.4,-1,.1],
  [-26,1,0,1],[-21.8,1,0,1],[-17.6,1,0,1],
];
export const treeAt=[-8.3,-34.2];
const openStall=(kind,i)=>kind==='christmas'||(kind==='easter'&&i%4!==0);
// Reuse stationary parties. They return to their original gathering
// places when the fair closes, keeping actor IDs and the crowd budget.
const counters=new Map([[6,13],[12,10],[20,9],[22,7],[30,5],[34,2],[38,3],[32,4]]);
export function marketGuest(kind,party,member){
  if(!kind)return null;
  const index=counters.get(party);
  if(index==null||!openStall(kind,index))return null;
  const [x,z,nx,nz]=stalls[index];
  const v=member?2.16+.19*(member-1):.16;
  const u=member===1?-.63:member===2?.62:.06;
  return {x:x+v*nx+u*nz,z:z+v*nz-u*nx,a:Math.atan2(nx,nz)+(member?0:Math.PI),lift:member?0:.22};
}
const pine=0x23563d, honey=0xc28b50, oak=0x6a3924, straw=0xfde5ae, lamp=0xffdb79;
function star(F,u,v,y,r,winter){
  const poly=[];
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5,d=i%2?r*.42:r;
    poly.push([u+Math.sin(a)*d,y+Math.cos(a)*d]);
  }
  F.k.set(winter?lamp:0xffe6a1,K.metal).gl=.88;
  F.slab(poly,v-.046,v+.046);
}

function hut(F,i,winter,ultra){
  const k=F.k, roof=winter?[0x912722,0x793022,0x315142]:[0xad6331,0x627b3b,0x965036];
  const wood=[0x644331,0x805339,0x5c362a,0x743c26][i%4];
  block(F,0,0,-.35,3.54,2.38,.54,oak,K.wood);
  block(F,0,-1.11,.12,3.55,.14,2.21,wood,K.slats);
  const back=F.sub(0,-1.2,0,Math.PI);
  block(back,0,0,1.08,1.87,.09,1.01,honey,K.wood);
  for(const s of [-1,1]){
    block(back,.44*s,.062,1.16,.79,.06,.83,0x6f5849,K.metal,.43);
    block(back,.44*s,.115,1.16,.045,.05,.83,wood,K.wood);
    block(back,.44*s,.115,1.51,.79,.05,.044,wood,K.wood);
    block(back,1.67*s,0,.07,.17,.16,2.25,honey,K.wood);
  }
  block(back,0,.069,2.21,3.49,.12,.19,winter?pine:0x7eaa46);
  if(i%3!==1)star(back,0,.06,2.67,.24,winter);
  for(const s of [-1,1]){
    block(F,s*1.69,0,.12,.17,2.4,2.24,wood,K.wood);
    block(F,s*1.69,1.18,.12,.16,.17,2.28,honey,K.wood);
    k.set(roof[i%3],K.wood);
    F.slab([[0,3.06],[s*1.97,2.27],[s*1.97,2.45],[0,3.24]],-1.42,1.58);
    k.set(straw,K.wood);
    F.slab([[0,3.03],[s*1.97,2.24],[s*1.97,2.34],[0,3.13]],1.57,1.62);
  }
  k.set(honey,K.wood);
  F.slab([[-1.77,2.3],[1.77,2.3],[0,3.11]],-1.17,1.21);
  block(F,0,1.02,.16,3.31,.27,.87,wood,K.slats);
  block(F,0,1.12,1,3.65,.53,.11,honey,K.wood);
  block(F,0,-.84,1.36,3.23,.54,.08,honey,K.wood);
  block(F,0,.92,2.19,2.94,.09,.09,lamp,K.metal,1);
  block(F,0,1.29,2.27,3.68,.22,.21,winter?pine:0x7eaa46);
  if(i%3===0)star(F,0,1.31,2.71,.31,winter);
  else {
    const hue=i%3===1?0x8e3023:0x3c5642;
    k.set(hue,K.wood);
    F.slab([[-.77,2.44],[.77,2.44],[.77,2.73],[0,3.03],[-.77,2.73]],1.211,1.285);
    for(const s of [-1,1])star(F,.29*s,1.31,2.63,.153,winter);
  }
  const wares=[0xbc482c,0x50847f,0xfcd48d,0xc38241,0xeccab2];
  for(let j=0;j<7;j++){
    const u=(j-3)*.463;
    const h=.14+.25*hash2(i,j);
    block(F,u,-.74,1.44,.35,.29,h,wares[(i+j)%5],K.wood,.18);
    if(j%2===0)block(F,u,1.06,1.11,.42,.3,.09+.17*hash2(j,i,12),wares[(i+j+3)%5],K.wood);
    if(!ultra)continue;
    round(F,u,1.43,[[0,2.09],[.074,2.17],[.05,2.24],[0,2.28]],j%2?lamp:straw,5,K.metal,.96);
    if(j%2){
      round(F,u,1.21,[[.09,1.11],[.135,1.26],[.063,1.35],[.065,1.43],[0,1.43]],wares[(j+i)%5],7);
    }
  }
}

function spruce(F,ultra){
  const k=F.k,n=ultra?36:20;
  round(F,0,0,[[.56,-.37],[.35,11]],oak,10,K.wood);
  // Overlapping, drooping boughs, with individual tips and an uneven silhouette.
  for(let j=0;j<16;j++){
    const y=1.89+1.23*j,r=4.8-.269*j;
    const tip=i=>{
      const a=i*2*Math.PI/n+j*.54, w=r*(.78+.22*hash2(j,i));
      return F.P(Math.cos(a)*w,Math.sin(a)*w,y+.81*hash2(i,j));
    };
    for(let i=0;i<n;i++){
      const a=tip(i),b=tip((i+1)%n),x=a[0]-F.ox,z=a[2]-F.oz;
      k.set([0x214936,0x163f31,0x295a44,0x316248][(j+i)%4]);
      k.tri(a,b,F.P(0,0,Math.min(22.28,y+3.53)),x,1,z);
      if(ultra){
        const l=.83+.27*hash2(i,j,30);
        k.tri(a,b,F.P(x*l,z*l,y-.53*hash2(i,j,40)),x,1,z);
      }
      k.set(0x13362a);k.tri(a,b,F.P(0,0,y+.34),0,-1,0);
      if(i%2===0||ultra){
        k.set(i%5?lamp:0xf86031,K.metal).gl=i%5?1.13:.54;
        k.lathe(a[0],a[2],[[0,a[1]-.17],[.096,a[1]-.07],[0,a[1]+.05]],4);
      }
    }
  }
  for(const turn of [0,Math.PI/2])star(F.sub(0,0,0,turn),0,0,22.26,.74,true);
}

function maypole(F){
  const k=F.k;
  round(F,0,0,[[.17,-.28],[.1,7.6]],honey,9,K.wood);
  for(let i=0;i<24;i++){
    const A=F.sub(0,0,0,i*Math.PI/12),r=1.6;
    k.set(pine);
    rod(k,A.P(0,r,6),A.P(.415,1.545,6),.21);
    k.set([0xe3aa38,0xce4236,0x4d95b7,0xf8dba9][i%4]);
    rod(k,A.P(0,r,6),A.P(.2,r+.14,4.52+hash2(i,1)),.04);
    if(!(i%3))rod(k,A.P(0,r,6),A.P(0,0,7.41),.043);
  }
}

export function market(k,world,kind,ultra,solid){
  const winter=kind==='christmas';
  function stand([u,v,nx=0,nz=1]){
    const x=u-95620,z=v-6180,y=world.terrain.heightAt(x,z);
    return new Frame(k,x,z,nx,nz,world.heightAt(x,z,y+.52)+.03);
  }
  k.floodFn=()=>.14;
  for(const [i,p] of stalls.entries()){
    if(!openStall(kind,i))continue;
    const F=stand(p);
    hut(F,i,winter,ultra);
    solid(F,1.785,1.23,2.94,.04);
  }
  const F=stand(treeAt);
  if(winter)spruce(F,ultra);else maypole(F);
  const r=winter?1.32:.51;
  round(F,0,0,[[r,-.27],[r,.56],[0,.56]],oak,12,K.wood);
  solid(F,r,r,winter?22.5:7.6,r);
}
