import * as T from 'three';

const {PI}=Math;

export function print(w,h,draw) {
  const page=document.createElement('canvas');
  page.width=w;page.height=h;
  draw(page.getContext('2d'));
  const texture=new T.CanvasTexture(page);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

// Geometric channel letters in a 360 × 70 unit drawing. The deep return
// and bevel are visible from either end of the square and from the booths.
function channels() {
  const d=new T.Shape();
  d.moveTo(0,0);d.lineTo(0,42);d.lineTo(17,42);
  d.bezierCurveTo(47,42,47,0,17,0);d.closePath();
  const hole=new T.Path();
  hole.moveTo(7,7);hole.lineTo(17,7);
  hole.bezierCurveTo(37,7,37,35,17,35);
  hole.lineTo(7,35);hole.closePath();
  d.holes.push(hole);
  const u=new T.Shape();
  u.moveTo(65,42);u.lineTo(72,42);u.lineTo(72,17);
  u.bezierCurveTo(72,2,95,2,95,17);
  u.lineTo(95,42);u.lineTo(102,42);u.lineTo(102,17);
  u.bezierCurveTo(102,-7,65,-7,65,17);u.closePath();
  const p=new T.Shape();
  p.moveTo(130,0);p.lineTo(130,42);p.lineTo(148,42);
  p.bezierCurveTo(170,42,170,13,148,13);
  p.lineTo(137,13);p.lineTo(137,0);p.closePath();
  const counter=new T.Path();
  counter.moveTo(137,20);counter.lineTo(148,20);
  counter.bezierCurveTo(160,20,160,35,148,35);
  counter.lineTo(137,35);counter.closePath();
  p.holes.push(counter);
  const polygon=points=>new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
  const l=polygon([[190,0],[190,42],[197,42],[197,7],[221,7],[221,0]]);
  const e=polygon([[248,0],[248,42],[280,42],[280,35],[255,35],[255,25],
    [277,25],[277,18],[255,18],[255,7],[280,7],[280,0]]);
  const x=polygon([[296,-14],[321,20],[298,51],[312,51],[328,29],[344,51],
    [358,51],[335,20],[360,-14],[346,-14],[328,11],[310,-14]]);
  const geo=new T.ExtrudeGeometry([d,u,p,l,e,x],{
    depth:5.7,bevelSegments:2,bevelSize:.77,bevelThickness:.76,curveSegments:12,
  });
  const {position,normal}=geo.attributes,colors=[],c=new T.Color();
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=normal.getZ(i);
    const gold=x>290;
    if(z>.98) {
      if(gold) {
        const flare=.5+.5*Math.cos((x*.55+y)*.19);
        c.setRGB(.79+.36*flare,.27+.24*flare,.013+.051*flare);
      } else c.setRGB(.87,.86,.98);
    } else {
      c.set(gold?0xffb03f:0x9ca3c1);
      c.multiplyScalar(.28+.71*Math.max(0,z)+.16*normal.getX(i)+.08*normal.getY(i));
    }
    colors.push(c.r,c.g,c.b);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.translate(-180,-21,0);
  return geo;
}

let letters;
export function logo(root,x,y,z,w,yaw=PI) {
  const mesh=new T.Mesh(letters??=channels(),new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}));
  mesh.name='DupleX';
  mesh.position.set(x,y,z);
  mesh.rotation.y=yaw;
  mesh.scale.setScalar(w/360);
  root.add(mesh);
}

function glassSign(g) {
  const grad=g.createLinearGradient(0,0,1024,65);
  for(const [x,c] of [[0,'#1b1932'],[.11,'#090916'],[.18,'#211b25'],[.19,'#110e18'],
    [.39,'#05050b'],[.55,'#1c1c38'],[.56,'#141220'],[.8,'#080810'],[1,'#211c31']])
    grad.addColorStop(x,c);
  g.fillStyle=grad;g.fillRect(0,0,1024,320);
  // A soft spill across the smoked glass behind the raised white faces.
  for(let n=0;n<6;n++){
    const x=150+n*145;
    const glow=g.createRadialGradient(x,105,4,x,105,97);
    glow.addColorStop(0,n===5?'#ffba433c':'#b8c5ff42');
    glow.addColorStop(1,'#bdbfff00');
    g.fillStyle=glow;g.fillRect(x-98,6,196,196);
  }
  g.shadowColor='#ff9954';g.shadowBlur=11;g.fillStyle='#fff0d9';
  g.font='600 35px Arial';g.textAlign='center';
  Array.from('THE ROOFTOP VENUE').forEach((ch,j)=>g.fillText(ch,111+j*39,202));
}

export function marquee(root,x) {
  const face=new T.Mesh(new T.PlaneGeometry(4.46,1.39),
    new T.MeshBasicMaterial({map:print(1024,320,glassSign),toneMapped:false}));
  face.position.set(x,3.83,-.195);
  face.rotation.y=PI;
  root.add(face);
  logo(root,x,4.059,-.224,3.53);
}

// Screen-printed event artwork. All silhouettes, haze and lighting are
// drawn in local poster coordinates and shared by the two illuminated cases.
function artwork(g) {
  const sky=g.createLinearGradient(0,0,0,1024);
  for(const [t,col] of [[0,'#110932'],[.22,'#6040be'],[.48,'#ffbddd'],
    [.73,'#73167e'],[1,'#100d26']])sky.addColorStop(t,col);
  g.fillStyle=sky;g.fillRect(0,0,320,1024);
  for(let j=0;j<13;j++){
    const u=j*24+16,end=160+275*Math.sin(j*3.23);
    g.fillStyle='#fde6ff44';g.beginPath();g.moveTo(u,282);
    g.lineTo(end-35,668);g.lineTo(end+35,668);g.fill();
    g.shadowColor='#ffcdf1';g.shadowBlur=17;g.fillStyle='#fffaff';
    g.fillRect(u-5,278,10,5);g.shadowBlur=0;
  }
  for(let row=0;row<4;row++)for(let j=0;j<10;j++){
    const x=5+35*j+11*Math.sin(6*row+j*7.7),y=554+row*58+36*Math.sin(7*row+j*34);
    const r=12+4*row;
    g.fillStyle=g.strokeStyle=['#a32e87','#5c215d','#331854','#17102e'][row];
    g.shadowColor='#ff8cbc';g.shadowBlur=7;g.shadowOffsetY=-4;
    g.lineCap='round';g.lineWidth=r*.62;
    if((j+row)%3) {
      const t=x+55*Math.sin(j*7.2+row);
      g.beginPath();g.moveTo(x,y+47);g.lineTo(t,y-38);g.lineTo(t+13,y-117);g.stroke();
      g.lineWidth=r*.24;
      for(const d of [-1,1]){
        g.beginPath();g.moveTo(t+13,y-116);g.lineTo(t+13+d*11,y-139);g.stroke();
      }
    }
    g.beginPath();g.ellipse(x,y,r,r*1.27,0,0,PI*2);g.fill();
    g.beginPath();g.ellipse(x,y+r*3.3,r*2.35,r*2.4,0,0,PI*2);g.fill();
    g.fillRect(x-1.6*r,y+3*r,r*3.2,270);
  }
  g.textAlign='center';g.fillStyle='#fffaf1';g.shadowBlur=12;
  g.font='bold 46px Arial';g.fillText('D U P L E X',160,108,279);
  g.font='22px Arial';g.fillText('P  R  A  G  U  E',160,152);
  g.font='bold 26px Arial';g.fillText('ROOFTOP NIGHTS',160,921,275);
  g.font='18px Arial';g.fillText('MAINSTREAM    /    EDM',160,964);
}

export function posters(root,x) {
  const material=new T.MeshBasicMaterial({map:print(320,1024,artwork),toneMapped:false});
  const geo=new T.PlaneGeometry(.53,2.4);
  for(const s of [-1,1]){
    const face=new T.Mesh(geo,material);
    face.rotation.y=PI+s*.18;
    face.position.set(x+s*1.75,1.46,-.64);
    root.add(face);
  }
}
