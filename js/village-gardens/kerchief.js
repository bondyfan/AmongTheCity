import { CanvasTexture, DoubleSide, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
import { Batch, paint, pos, shift } from '../brozanska-ultra/gardens/geometry.js';
import { solid } from './implements.js';

const prints=[
  ['#88263b','#ffddaa','#fff2ca','#d0955e'],
  ['#164964','#fff2d6','#eb9166','#a8ccb9'],
  ['#d3a451','#633037','#fff2c4','#964434'],
];

function printedCotton(kind) {
  if (typeof OffscreenCanvas==='undefined') return null;
  const canvas=new OffscreenCanvas(512,256), ctx=canvas.getContext('2d');
  const [base,petal,accent,trim]=prints[kind];
  ctx.fillStyle=base;
  ctx.fillRect(0,0,512,256);
  const dot=(x,y,r,c)=>{
    ctx.fillStyle=c;
    ctx.beginPath();
    ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fill();
  };
  if (kind===1) {
    ctx.fillStyle='#bad8cd33';
    for (let i=0;i<512;i+=24) {
      ctx.fillRect(i,0,7,256);
      ctx.fillRect(0,i,512,7);
    }
  }
  for (let y=0;y<256;y+=31) for (let x=21+(y%2)*18;x<502;x+=38) {
    for (let i=0;i<5;i++) dot(x+5*Math.sin(i*1.257),y+5*Math.cos(i*1.257),2.65,petal);
    dot(x,y,2.7,accent);
    dot(x+9,y+10,1.9,trim);
    dot(x-10,y+9,1.45,petal);
  }
  for (const x of [0,501]) {
    ctx.fillStyle=trim;
    ctx.fillRect(x,0,11,256);
    for (let y=0;y<256;y+=8) dot(x+5,y,2.5,base);
    ctx.fillStyle=accent;
    ctx.fillRect(x,0,2,256);
    ctx.fillRect(x+9,0,2,256);
  }
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  return map;
}

// Millimetres relative to the HG head joint, from the crown down to
// the nape. The changing opening keeps the edging clear of the eyes.
const rings=[
  [201,0,0,0,0],[197,32,42,0,0],[184,56,71,0,0],
  [165,72,93,0,0],[144,81,105,0,0],[126,87,114,-1,0],
  [115,90,116,0,.42],[94,93,116,0,.81],[66,97,113,1,.97],
  [34,98,110,1,1.01],[5,94,105,3,1.03],[-26,89,101,6,1.13],
  [-48,76,88,10,1.52],[-65,59,76,16,2.02],[-78,37,60,21,2.6],
];

function cap(kind) {
  const b=new Batch(), count=40;
  for (let j=0;j<rings.length;j++) {
    const [y,rx,rz,z0,gap]=rings[j];
    for (let i=0;i<=count;i++) {
      const t=i/count, a=gap+(Math.PI-gap)*2*t;
      const flutes=Math.sin(9*a+.2*j)+.42*Math.sin(16*a-.35*j);
      const k=1+flutes*(.009+.002*j);
      const p=pos(rx*k*Math.sin(a),y+flutes*1.4,z0-rz*k*Math.cos(a)).multiplyScalar(.001);
      const n=pos(Math.sin(a),Math.max(-1,(y-94)/65),-Math.cos(a)).normalize();
      const tone=.95+.045*flutes;
      b.vertex(p,n,paint(0xffffff,tone),t,j/(rings.length-1));
      if (i && j) {
        const d=b.positions.length/3-1, c=d-count-1;
        b.indices.push(c-1,c,d, c-1,d,d-1);
      }
    }
  }
  const g=b.finish();
  g.computeVertexNormals();
  const map=printedCotton(kind);
  const mesh=new Mesh(g,new MeshStandardMaterial({map,side:DoubleSide,vertexColors:true,
    color:map?0xffffff:prints[kind][0],roughness:1}));
  mesh.castShadow=true;
  return mesh;
}

function spectacles(b) {
  const wire=paint(0x653d27);
  for (const side of [-1,1]) {
    const at=a=>pos(side*(.034+.029*Math.cos(a)),.061+.021*Math.sin(a),-.111+.007*Math.cos(a));
    let p=at(0);
    for (let i=1;i<=24;i++) {
      const q=at(i*Math.PI/12);
      b.rod(p,q,.0019,.0019,wire,5);
      p=q;
    }
    b.rod(p,pos(side*.086,.063,.001),.002,.002,wire,6);
    b.rod(at(Math.PI),pos(0,.067,-.123),.0014,.0014,wire,6);
  }
}

export function kerchief(kind) {
  const cloth=cap(kind), b=new Batch(), underChin=kind===0;
  const tint=paint(prints[kind][0]), trim=paint(prints[kind][3]);
  const knot=underChin?pos(.017,-.064,-.096):pos(0,-.061,.095);
  for (const s of [-1,1]) {
    const a=pos(s*.084,.019,-.05);
    const mid=underChin ? pos(s*.065,-.034,-.077) : pos(s*.074,-.04,.028);
    const side=pos(s*.083,-.028,.03);
    b.face(a,mid,knot,side,tint);
    b.rod(a,mid,.012,.014,tint,10);
    b.rod(mid,knot,.014,.017,tint,10);
    b.rod(shift(mid,0,-.009,-.007),shift(knot,0,-.009,-.007),.002,.002,trim,6);
    const tip=shift(knot,s*.06,-(s===1 ? .061 : .096),underChin ? -.026 : .049);
    const fold=shift(knot,s*.04,-.033,underChin ? -.024 : .039);
    b.face(knot,shift(fold,-.021,0,0),tip,fold,tint);
    b.face(knot,fold,tip,shift(fold,.021,0,0),tint,.74);
    b.rod(shift(fold,s*.02,0,0),tip,.002,.001,trim,5);
  }
  b.rod(shift(knot,-.019,0,0),shift(knot,.019,0,0),.021,.018,tint,12,true);
  if (!kind) spectacles(b);
  cloth.add(solid(b));
  return cloth;
}
