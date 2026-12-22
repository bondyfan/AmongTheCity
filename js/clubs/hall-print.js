import * as T from 'three';

// Original, two-ink gig bills. One atlas shared between the two notice
// boards and the posters in the lobby, including the rubbed paper edges.
let sheets;
function printRun() {
  if(sheets) return sheets;
  const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
  canvas.width=1024;canvas.height=1536;
  let seed=56;
  function dice(){seed=seed*16807%2147483647; return seed/2147483647;}
  function disc(x,y,r,c) {
    g.fillStyle=c; g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
  }
  function text(title,x,y,h,c,width=438,font='Impact, Arial Narrow, sans-serif') {
    g.font='900 '+h+'px '+font;
    g.fillStyle=c;g.textAlign='center';g.fillText(title,x,y,width);
  }
  const ochre='#dda563',ink='#1b1214',rust='#a13821',bone='#ceb597';
  for(let i=0;i<4;i++) {
    g.save();
    g.translate(i%2*512,i>1?768:0);
    g.beginPath();g.rect(0,0,512,768);g.clip();
    g.fillStyle=[bone,rust,ink,'#211815'][i];g.fillRect(0,0,512,768);
    if(i===0) {
      // Guitar and pickguard, cropped at the top of the sheet.
      g.fillStyle=ink;g.fillRect(16,16,480,422);
      disc(145,181,125,rust);
      g.save();g.translate(215,275);g.rotate(.66);
      disc(0,12,120,bone);disc(15,-79,74,bone);disc(-28,-83,47,ink);
      g.fillStyle=bone;g.fillRect(-18,-381,36,364);
      g.fillStyle=ink;g.fillRect(-12,-356,24,396);g.fillRect(-38,49,76,15);
      for(let j=0;j<20;j++)g.fillRect(-21,-322+j*13,42,3);
      disc(0,-17,41,ink);
      for(let k=-2;k<=2;k++){g.fillStyle=ochre;g.fillRect(k*4,-324,1.8,380);}
      g.restore();
      text('PARDUBICE',256,541,109,ink);
      text('ŽIVĚ',256,682,153,ink);
      text('V  Ž L U T É M  P S U',256,734,42,rust);
    } else if(i===1) {
      disc(340,195,148,ochre);
      // A brass bell and bent saxophone neck in silhouette.
      g.strokeStyle=ink; g.lineWidth=57;
      g.beginPath();g.moveTo(132,148);g.lineTo(209,399);
      g.bezierCurveTo(231,514,337,447,343,374);g.lineTo(358,291);g.stroke();
      g.fillStyle=ink;g.beginPath();g.moveTo(288,222);g.lineTo(450,263);g.lineTo(330,370);g.fill();
      g.lineWidth=18;g.beginPath();g.moveTo(141,160);g.quadraticCurveTo(126,65,57,90);g.stroke();
      for(let j=0;j<6;j++)disc(161+j*9,167+j*30,14,ink);
      text('JAZZ',256,637,190,ink);
      text('V PARDUBICÍCH',256,718,74,bone);
    } else if(i===2) {
      text('ŽIVÁ',256,141,132,ochre);
      text('HUDBA',256,256,125,ochre);
      text('P A R D U B I C E',256,311,42,ochre);
      g.translate(274,508);g.rotate(.21);
      disc(0,-45,91,ochre);disc(0,34,91,ochre);
      g.fillStyle=ochre;g.fillRect(-91,-45,182,79);g.fillRect(-16,113,32,93);
      g.fillRect(-88,185,176,19);
      g.fillStyle=ink;for(let j=-4;j<=4;j++)g.fillRect(-85,j*23,170,11);
      g.fillStyle=ochre;g.fillRect(-6,-94,12,191);
    } else {
      text('KONCERT',256,132,100,ochre);
      text('DNES',256,247,120,bone);
      g.fillStyle=ochre;g.fillRect(64,293,384,4);
      for(const [j,l] of ['20.00    DVEŘE','21.00    LIVE','23.00    DJ SET'].entries())
        text(l,256,398+j*92,49,bone,420,'monospace');
      text('Ž L U T Ý   P E S',256,706,37,ochre);
    }
    g.restore();
  }
  for(let j=0;j<31500;j++) {
    const x=dice()*1024,y=dice()*1536;
    const worn=x%512<12||x%512>497||y%768<13||y%768>756;
    g.fillStyle=dice()<.5?'#120c09':'#e8c99a';
    g.globalAlpha=dice()*(worn?.68:.27);
    g.fillRect(x,y,worn?dice()*12:1+dice()*3,dice()*5);
  }
  sheets=new T.CanvasTexture(canvas);
  sheets.colorSpace=T.SRGBColorSpace;sheets.anisotropy=4;
  return sheets;
}

export function bills(root,items) {
  const pos=[],uv=[],index=[],col=[];
  for(const [id,x,y,z,w,h,angle,light] of items) {
    const offset=pos.length/3, c=Math.cos(angle),s=Math.sin(angle);
    for(const [a,b] of [[0,0],[1,0],[1,1],[0,1]]) {
      const u=(.5-a)*w,v=(b-.5)*h;
      pos.push(x+u*c-v*s,y+u*s+v*c,z);
      uv.push(((id%2)+.007+a*.986)/2,((id<2?1:0)+.006+.988*b)/2);
      const k=light*(.21+.37*b);
      col.push(k,k*.81,k*.68);
    }
    index.push(offset,offset+1,offset+2,offset+2,offset+3,offset);
  }
  const geo=new T.BufferGeometry();
  for(const [key,data,n] of [['position',pos,3],['uv',uv,2],['color',col,3]])
    geo.setAttribute(key,new T.Float32BufferAttribute(data,n));
  geo.setIndex(index);
  root.add(new T.Mesh(geo,new T.MeshBasicMaterial({map:printRun(),vertexColors:true})));
}

// Cut-out illuminated type with a soft halo and no rectangular backing.
export function type(root,label,x,y,z,w,h,size) {
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=Math.round(1024*h/w);
  const g=canvas.getContext('2d');
  g.textAlign='center';g.textBaseline='middle';
  g.font='bold '+Math.round(size*canvas.height)+'px Arial';
  g.fillStyle='#f9a044';g.shadowColor='#dc500d';
  for(const blur of [44,18]) {
    g.shadowBlur=blur;
    g.fillText(label,512,canvas.height*.53,907);
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),
    new T.MeshBasicMaterial({map,color:0xdfbe95,transparent:true,depthWrite:false}));
  mesh.rotation.y=Math.PI;mesh.position.set(x,y,z);
  root.add(mesh);
}
