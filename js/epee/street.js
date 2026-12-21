import * as T from 'three';
import { door, width, bays } from './site.js';
import { table, chair, plant } from './tables.js';

const iron=0x443832, linen=0xeee7d5;
export function street(k,seats,ground) {
  const {box,solid,quad,drum}=k;
  let start=0;
  for(const [a,b] of [...bays,[width,width]]) {
    const w=a-start,x=start+w/2;
    box(x,.19,.035,w,.89,.089,0x897865);
    for(let i=0;i<6;i++)box(x,.782+i*.293,.018,w,.278,.074,0xf1dfba);
    if(a===b)break;
    const entry=a===door-1;
    for(const s of [-1,1]) {
      const px=s>0?b:a;
      box(px,1.19,-.205,.072,2.38,.157,iron);
      box(px,1.19,-.118,.046,2.38,.022,0xb7b4a9);
      if(entry){
        for(const z of [-.22,-1.01])box(px,1.16,z,.054,2.32,.048,iron);
        for(const h of [.09,2.287])box(px,h,-.615,.054,h<1 ? .18 : .067,.834,iron);
        box(px-s*.049,1.16,-.832,.036,.55,.033,0xbca588);
        solid(px,-.6,.083,.85,2.32);
      } else {
        for(let i=0;i<3;i++)box(px-s*(.084+i*.063),1.24,-.151,.049,2.26,.209,i%2?iron:0x9e9789);
      }
    }
    for(const y of [entry ? .024 : .154,2.33])box((a+b)/2,y,-.185,b-a,.054,.13,iron);
    if(!entry) {
      box((a+b)/2,1.23,-.224,.041,2.21,.088,iron);
      box((a+b)/2,.122,-.096,b-a,.058,.222,0x989088);
    }
    start=b;
  }
  box(door,2.644,.049,width,.565,.139,0x372d2b);
  for(const y of [2.364,2.934])box(door,y,.096,width,.038,.078,0x928779);
  for(const x of [door-1.27,door+1.27])box(x,1.42,.074,.416,.793,.036,0xe5ddd2);
  // The number belongs to the whole building, facing Na Hrádku.
  box(18.23,2.19,-.42,.066,.292,.42,0x972d22);
  // Apron between the raised pavement and the first tread.
  for(let i=0;i<24;i++) {
    const x=(i+.5)*width/24;
    box(x,ground(x,.8)-.01,.827,width/24-.004,.103,1.69,i%3?0xb7af9e:0xafa795);
  }
  box(door,ground(door,1)+.057,.981,2.01,.027,1.05,0x796354);
  // Two runs of sand-coloured fabric on a freestanding trellis. Keep the
  // walk along the glass and the line through the entrance unobstructed.
  for(const x of [1.01,11.967]){
    for(const z of [1.85,5.25]) {
      const y=ground(x,z);
      box(x,y+.2,z,.49,.42,.49,0xaba498);
      solid(x,z,.49,.49,2.96,y);
      for(const i of [-1,1])for(const j of [-1,1])
        box(x+i*.214,(2.83+y)/2,z+j*.214,.047,2.83-y,.047,linen);
      for(let j=0;j<3;j++){
        const h=.175+j*.749;
        box(x,h,z,.424,.044,.444,linen);
        drum(x,h+.095,z,.29,.145,.29,0x897865);
        plant(k,x,h+.185,z,.694,false);
        // Trailing leaves wind through the outer edges of the frame.
        for(let i=0;i<18;i++) {
          const a=i*2.4+j+x,b=i*.014;
          k.oval(x+(.19+b*.46)*Math.sin(a),h+.26-b*1.72,z+.236*Math.cos(a),
            .104,.16,.047,[0x46602d,0x829c47,0x517339][i%3],.043,[.53,a,.32,'YXZ']);
        }
      }
    }
    box(x,2.795,3.55,.061,.085,3.89,linen);
  }
  for(const z of [1.85,3.55,5.25])box(door,2.788,z,11,.083,.063,linen);
  for(const x of [1.04,4.663,8.287,11.91]){
    box(x,2.761,3.55,.036,.038,3.43,linen);
    for(const z of [1.85,5.25])drum(x,2.713,z,.099,.063,.099,0xffe6ad,1.74);
  }
  for(let row=0;row<2;row++) {
    const a=1.04,b=11.91;
    const drape=i=>[1.89+row*1.7+1.62*i/24,2.741-.269*Math.sin(i*Math.PI/24)];
    for(let i=0;i<24;i++){
      const [z,y]=drape(i),[v,h]=drape(i+1);
      const col=row?0xc1a478:0xd9be8f;
      quad([a,y,z],[a,h,v],[b,h,v],[b,y,z],col,.022);
      quad([b,y-.012,z],[b,h-.012,v],[a,h-.012,v],[a,y-.012,z],col,.11);
      quad([a,y-.042,z],[a,h-.042,v],[a,h,v],[a,y,z],col);
      quad([b,h-.042,v],[b,y-.042,z],[b,y,z],[b,h,v],col);
    }
  }
  for(const x of [2.55,4.63,8.35,10.43])for(const z of [2.28,4.66]){
    table(k,x,z,ground(x,z),true);
    for(const i of [-1,1])chair(k,seats,x+i*.631,z,ground(x+i*.631,z),-i*1.55,true);
  }
}

// Hand-drawn stencil, repeated at the door, on the pastry case and on the
// roundel. A single cut-out atlas, no downloaded logo or photographs.
function mark(ctx,x,y,s) {
  ctx.save();
  ctx.translate(x-2.06*s,y-.5*s);ctx.scale(s,s);
  function stem(x) {
    ctx.beginPath();ctx.moveTo(x+.51,.01);
    ctx.bezierCurveTo(x+.02,.034,x+.01,.94,x+.895,.882);
    ctx.bezierCurveTo(x+.351,1.21,x-.073,.814,x+.013,.405);
    ctx.quadraticCurveTo(x+.083,.055,x+.51,.01);
    ctx.fill();
    ctx.beginPath();ctx.moveTo(x+.53,.01);ctx.quadraticCurveTo(x+.95,.032,x+.96,.46);
    ctx.lineTo(x+.61,.46);ctx.quadraticCurveTo(x+.635,.041,x+.53,.01);ctx.fill();
  }
  stem(0);stem(2.085);stem(3.127);
  ctx.fillRect(1.055,.019,.346,1.44);
  ctx.beginPath();ctx.moveTo(1.563,.01);ctx.bezierCurveTo(2.178,.197,2.134,.855,1.563,.981);
  ctx.quadraticCurveTo(1.78,.464,1.563,.01);ctx.fill();
  ctx.beginPath();ctx.moveTo(3.583,-.058);ctx.bezierCurveTo(3.65,-.806,3.96,-.603,3.77,-.395);ctx.fill();
  ctx.restore();
}

export function lettering(group) {
  const canvas=document.createElement('canvas');
  canvas.width=2048;canvas.height=512;
  const g=canvas.getContext('2d');
  if(!g)return;
  g.fillStyle='#fffcf0'; mark(g,1024,65,56);
  g.textAlign='center';g.textBaseline='middle';
  g.font='bold 45px Georgia, serif';
  g.fillText('na snídani / brunch',494,65);
  g.fillText('na kávu / koktejl',1550,65);
  mark(g,341,306,134);
  g.fillStyle='#86624a';mark(g,1024,306,134);
  g.fillStyle='#453730';mark(g,1706,210,63);
  g.font='bold 34px Georgia';
  g.fillText('Po až Čt   8.00–22.00',1706,324);
  g.fillText('Pá a So   8.00–24.00',1706,387);
  g.fillText('Ne   8.00–21.00',1706,450);
  g.fillStyle='#fffcf0';g.font='bold 94px Georgia';g.fillText('98',84,62);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=8;
  const positions=[],uv=[],indices=[];
  function label(x,y,z,w,h,left,top,right,bottom,side=false) {
    const i=positions.length/3;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      const dx=(u-.5)*w;
      positions.push(side?x:x+dx,y+(v-.5)*h,side?z-dx:z);
      uv.push((left+u*(right-left))/2048,1-(bottom+v*(top-bottom))/512);
    }
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  label(door,2.648,.122,10.38,.541,180,0,1868,128);
  label(9,1.94,-8.067,1.06,.592,685,130,1362,510);
  label(18.265,2.19,-.42,.39,.272,0,0,168,122,true);
  label(9.78,.224,-6.199,.46,.257,0,130,679,510);
  for(const x of [door-1.27,door+1.27])label(x,1.42,.097,.402,.556,1367,130,2048,510);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  const text=new T.Mesh(geo,new T.MeshBasicMaterial({map:texture,alphaTest:.33}));
  text.name='Epeé • nápisy';group.add(text);
}
