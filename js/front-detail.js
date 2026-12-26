import { leavesUV } from './sill-garden.js';
import { slabRail } from './prague-slabs.js';
// Exterior fittings ride a specific wall/rail instance. They are never appended
// to the simulation's ordered pieces, support graph, ray tests or door volumes.
import { polygonArea } from './geo.js';
import { district, SUBURB, OLD, VILLAGE, shoppingStreet } from './czech-districts.js';
import { INTERIOR } from './config.js';
import { codeFor, homeAt, paintIndex } from './households.js';
import { rowFor, BAY_PITCH } from './typology.js';

const accents=[0x477080,0xaa724c,0x597269,0x475975,0x995543];
const ash=0xdbd6c9, zinc=0x535e5e, boot=0x34383b;
export const doors=p=>p.block?.entrances??(p.entrance?[p.entrance]:[]);

function flowerBox(put,x,y,z,width,tone,cheap) {
  const box=tone===1 ? 0x7d4733 : tone===2 ? 0xc48157 : 0xb1a293;
  const trough=put(x,y-.092,z,width,.182,.197,box);
  if(trough) trough.trough=true;
  if(!cheap) put(x,y-.021,z,width+.04,.05,.22,0xd7b599);
  const c=tone%2 ? 0x527436 : 0x375d3c;
  put(x,y+.046,z,width*.95,.108,.216,c);
  if(cheap) return;
  put(x,y+.106,z+.098,width*1.14,.42,.012,0xffffff,false,leavesUV[tone]);
}

// Out = metres from the wall plane. Width, height and depth are full spans.
function localBoxes(a,y,ux,uz,sign,send) {
  const yaw=Math.atan2(-uz,ux);
  return (u,v,out,w,h,d,col,glass=false,uv)=>{
    if(w<.01 || d<.01 || h<.01) return;
    const item={x:a[0]+u*ux+sign*uz*out, y:y+v, z:a[1]+u*uz-sign*ux*out,
      hx:w*.5,hy:h*.5,hz:d*.5,yaw,col,k:1,kind:glass?'glass':'ext',pin:!glass,
      screen:glass,uv};
    send(item,u);
    return item;
  };
}

export function railFittings(rail,plan,e,fi,k,cols,sign,cheap) {
  const rows=plan.rows;
  if(!rows.seed) return;
  const home=homeAt(rows,codeFor(plan,e.i,fi,k,cols),k);
  rail.col=home.rail;
  const island=rows.region==='mahe', h=plan.sH;
  const put=localBoxes([rail.x,rail.z],rail.y-.53,e.ux,e.uz,sign,
    item=>(rail.dress??=[]).push(item));
  const frame=home.tint===1?zinc:0xe1dfd5;
  if(island) {
    // Open sides, painted lintel and a shallow blade outside the top rail.
    for(const side of [-1,1]) put(side*1.106,(h+.81)*.5,0,.088,h-1.22,.095,ash);
    put(0,h-.297,.02,2.38,.189,.247,frame);
    if(!cheap) put(0,h-.211,.21,2.39,.082,.39,0x497e75);
  } else if(home.glazed && h>2.66) {
    const top=h-.24, height=top-1.054;
    put(0,top-.012,0,2.34,.075,.092,frame);
    for(const x of (cheap ? [-1.104,1.104] : [-1.104,-.372,.372,1.104]))
      put(x,1.05+height/2,-.024,.049,height,.071,frame);
    if(!cheap) {
      put(0,1.05+height/2,-.024,2.21,height,.024,0x9bb5c2,true);
      // A pane along the visible cheek returns to the wall.
      for(const side of [-1,1]) {
        put(side*1.104,top-.012,-.64,.073,.075,1.28,frame);
        put(side*1.104,1.05+height/2,-.64,1.23,height,.024,0x9bb5c2,true);
        rail.dress.at(-1).yaw+=Math.PI/2;
      }
    }
  }
  if(home.flowers) {
    if(!cheap) put(0,.847,.111,1.21,.04,.258,zinc);
    flowerBox(put,0,1.035,.152,1.18,home.tint,cheap);
  }
  else if(!cheap && home.tint===2 && !home.glazed) {
    for(const x of [-.55,.55]) put(x,.54,.044,.035,.83,.025,zinc);
  }
  if(rows.prague?.kind==='slab' && plan.facades!==false && !plan.brand)
    slabRail(rows.prague,home,k,cheap,put);
}

export function dressFloor(p,edge,role,fi,send,cheap=false) {
  const {ring,rows,sH:h,storeys,typ}=p;
  if(!rows?.seed || role>2 || rows.customTrim || p.brand || p.nova) return;
  const a=ring[edge], b=ring[(edge+1)%ring.length], dx=b[0]-a[0], dz=b[1]-a[1];
  const L=Math.hypot(dx,dz), n=Math.max(1,Math.round(L/BAY_PITCH)), pw=L/n;
  if(L<2.6 || h<2.35) return;
  const main=edge===(rows.streetEdge>=0 ? rows.streetEdge : p.entrance?.i);
  const panel=typ==='panel', house=typ==='house', island=rows.region==='mahe';
  const belgian=rows.region==='be-liege' && typ==='tenement';
  const row=rowFor(rows,fi,storeys,role), shop=row.store;
  if(!panel && !house && !island && !belgian && !shop && !main) return;
  if(belgian && !main || house && !main && L<3.6) return;
  const put=localBoxes(a,p.y0+fi*h,dx/L,dz/L,polygonArea(ring)>0?1:-1,
    (item,u)=>send(item,Math.min(n-1,Math.max(0,Math.floor(u/pw)))));
  const entries=p.entrance?.i===edge ? doors(p) : [];
  const overlaps=(x,w)=>!fi && entries.some(d=>Math.abs(d.t*L-x)<(d.w+w)*.5+.01);
  // The high-detail Czech street kit already fits a pipe, sill and
  // sometimes an entire portal. Only fill the missing elevations.
  const legacy=!cheap && rows.region==='cz' && p._streetEdges?.has(edge);
  const zone=legacy ? district(p) : null;
  const hasSill=legacy && (zone===SUBURB || zone===VILLAGE || zone===OLD);
  const hasPipe=legacy && L<=90 && (hasSill || shoppingStreet(p));
  const old=rows.region==='cz' && (typ==='tenement' || zone===OLD);
  const metal=island?0x306c68:belgian?0x363f42:accents[paintIndex(rows.seed,0)];
  if(!fi && !old && !shop && (house || panel || belgian || island)) {
    // A boot, collars and a narrow shadow behind the pipe. Keep a plain
    // gable blind, but give its base a return and a continuous vertical.
    const u=(rows.seed+edge)&1 ? .158:L-.158;
    if(!hasPipe && !overlaps(u,.47) && (house || role===2 || main || L>15)) {
      const H=h*storeys-.12;
      put(u,H/2,.095,.109,H,.127,zinc);
      put(u,.6,.098,.155,1.18,.164,boot);
      if(!cheap) for(let j=1.2;j<H;j+=h) put(u,j,.101,.148,.066,.164,ash);
    }
    if(role===2 || house || panel) {
      const height=panel ? .56:.4;
      for(let i=0;i<n;i+=2) {
        const span=Math.min(2,n-i)*pw, x=i*pw+span/2;
        if(overlaps(x,span-.02)) continue;
        put(x,height/2,.028,span-.02,height,.061,role===2?0x726f66:0x5c574f);
        if(!cheap) put(x,height,.046,span-.012,.048,.095,0x958d7e);
      }
    }
  }
  if(!fi && !old) for(let j=0;j<entries.length;j++) {
    const d=entries[j], x=d.t*L, w=d.w;
    if(Math.min(x,L-x)<w/2+.38 || h<2.71 || role===2 && !main) continue;
    const trim=rows.joinery;
    const tone=trim?.oak ?? (island||belgian?metal:accents[paintIndex(rows.seed,j)]);
    const H=INTERIOR.groundLift+INTERIOR.entryH+(p.entryRise ?? 0);
    // Keep the existing opening clear. PanelHouse already supplies the
    // canopy, intercom, step and address, including secondary entrances.
    for(const side of [-1,1]){
      const u=x+side*(w*.5+.119);
      put(u,H/2,.067,.201,H,.14,tone);
      put(u,.324,.08,.23,.648,.166,boot);
      if(!cheap) put(u+side*.083,H/2,.15,.035,H,.035,trim?.sill ?? ash);
      if(trim) put(u-side*.073,H/2,-.119,.067,H,.262,0x382f28);
    }
    if(!p.block && h>H+.2 && !shop) {
      if(trim) put(x,H+.062,-.08,w+.4,.12,.43,tone);
      put(x,H+.091,.446,w+.63,.122,.94,trim?.metal ?? tone);
      put(x,H+.018,.9,w+.67,.08,.086,zinc);
      put(x,.13,.32,w+.17,.257,.637,0xada695);
      put(x+w/2+.127,1.46,.163,.143,.27,.078,0xcac9b9);
    } else if(p.block) {
      put(x,H+.085,1.505,w+.68,.115,.06,tone);
      if(!cheap) for(const side of [-1,1]) put(x+side*(w/2+.108),H-.048,.397,.088,.097,.695,tone);
    }
    const path=p.approach?.[j];
    if(path) {
      const {start,end,top}=path, count=Math.ceil((end-start)/.78), len=(end-start)/count;
      for(let k=0;k<count;k++) put(x,top-.144,start+(k+.5)*len,1.67,.288,len-.012,k%2?0xafa99c:0xb6b0a4);
    }
  }
  if(!row.band || role===2 || fi>5) return;
  const sill=row.band[0]*h, head=row.band[1]*h, width=pw*row.frac;
  const trim=rows.joinery?.sill ?? (belgian?0xb7b2a5:0xe5dfcf);
  const shutter=(main || n>=5) && rows.joinery?.shutter;
  const wing=Math.min(.48,(pw-width)*.5-.33);
  const balcony=p.use==='flats' && !p.nova && rows.balc && row===rows.mid;
  for(let i=0;i<n;i++) {
    const x=(i+.5)*pw;
    if(overlaps(x,pw) || !shop && rows.blank?.[i%4]) continue;
    if(balcony && rows.balc?.[i%4]) continue;
    // At most one pair on each of the first two floors. The clear strip
    // beside each leaf leaves room for a pipe, even on a short return.
    if(shutter && fi<2 && i===rows.seed%n && wing>.23 && !overlaps(x,pw+.44)) {
      for(const side of [-1,1]) {
        const u=x+side*((width+wing)*.5+.125);
        put(u,(sill+head)*.5,.071,wing,head-sill-.045,.086,shutter);
        if(!cheap) for(const y of [sill+.23,head-.23])
          put(u,y,.123,wing*.88,.06,.02,rows.joinery.metal);
      }
    }
    if(belgian || island || house && !fi && !hasSill) {
      const rim=Math.min(.126,(pw-width)*.33);
      if((!cheap && (!island || main || fi<2)) || !fi) put(x,sill-.067,.107,width+rim*2,.124,.234,shop?zinc:trim);
      if(belgian || shop) for(const s of [-1,1])
        put(x+s*(width+rim)*.5,(sill+head)*.5,.072,rim,head-sill,.155,shop?metal:trim);
      if(head+.17<h) put(x,head+.082,island ? .322:.127,width+rim*2,.145,island ? .67:.265,island?metal:trim);
      if(island && !cheap && !shop && (main || fi===0)) {
        for(const s of [-1,1]) put(x+s*(width+rim)*.5,(sill+head)*.5,.121,rim,head-sill,.262,ash);
      }
    }
    if(!shop && (fi<2 || island || belgian) && width>1.08 && (!cheap || main || fi<2)) {
      const item=homeAt(rows,codeFor(p,edge,fi,i,n),i);
      if(item.flowers) {
        const span=Math.min(1.34,width*.83);
        if(!cheap) put(x,sill-.199,.18,span+.11,.052,.39,zinc);
        flowerBox(put,x,sill,.262,span,item.tint,cheap);
      }
    }
  }
}
