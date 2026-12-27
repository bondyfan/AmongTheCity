import { CanvasTexture, MeshBasicMaterial, MeshLambertMaterial, SRGBColorSpace } from 'three';
import { rng } from '../../seeded.js';

// Small shared textures. Only the live office visitor requests them.
export function officeSurface(key) {
  const tile=key==='carpetTile', wide=key==='officeChart', schedule=key==='officeWeek';
  if (!tile && !wide && !schedule) return;
  const canvas=document.createElement('canvas'), g=canvas.getContext('2d');
  const w=canvas.width=512, h=canvas.height=tile?512:288;
  const rect=(color,x,y,a,b)=>{g.fillStyle=color; g.fillRect(x,y,a,b);};
  const text=(label,x,y,size,color)=>{
    g.font='500 '+size+'px Arial';
    g.fillStyle=color;
    g.fillText(label,x,y);
  };
  if (tile) {
    // Alternating nap, fine loop yarn and a recessed seam at the tile edge.
    const roll=rng(731);
    for(let i=0;i<3;i++) for(let j=0;j<3;j++) {
      const t=w/3;
      g.save();
      g.translate((i+.5)*t,(j+.5)*t);
      if ((i+j)%2) g.rotate(Math.PI/2);
      g.translate(-t/2,-t/2);
      rect((i+j)%2?'#d3d4d4':'#e1e2e0',0,0,t+1,t+1);
      for(let x=0;x<t;x+=2) rect(roll()<.48?'#5546451d':'#fffdf122',x,0,1.3,t);
      for(let k=0;k<5100;k++) rect(roll()<.5?'#20293425':'#ffffff65',roll()*t,roll()*t,1,1+roll()*3);
      rect('#574f4d5e',0,0,t,1);
      rect('#2f45483d',0,0,1,t);
      g.restore();
    }
  } else {
    const ink='#182f3d', light='#e1eced', accent='#e7ae65', aqua='#60c1b4';
    rect(wide?'#213c4a':'#d7e1e4',0,0,w,h);
    rect(ink,0,0,88,h);
    rect(aqua,10,14,16,16);
    text('STUDIO',32,27,11,light);
    for(const [i,t] of ['Přehled','Projekty','Kalendář','Úkoly','Kontakty'].entries()){
      if(i===(wide?0:2)) rect('#345663',5,52+i*29,78,24);
      text(t,16,68+i*29,11,light);
    }
    text(wide?'Přehled projektů':'Týdenní plán',106,31,17,wide?light:ink);
    for(let i=0;i<3;i++) rect(['#f19c73',accent,aqua][i],464+i*12,18,7,7);
    if(wide) {
      for(let i=0;i<6;i++) rect('#47606d',106,63+i*30,240,1);
      const heights=[58,82,52,101,70,97,96,117,91,129,111,143];
      for(const [i,k] of heights.entries()) rect(i===11?accent:aqua,113+i*19,213-k,11,k);
      for(const [i,k] of [.36,.72,1].entries()) {
        g.beginPath();
        g.arc(421,131,51,(i?[.36,.72][i-1]:0)*6.28+.03,k*6.28);
        g.lineWidth=19;
        g.strokeStyle=[accent,aqua,'#7494b1'][i];
        g.stroke();
      }
      text('68 %',399,138,18,light);
      for(let i=0;i<3;i++) rect(['#7694b0',accent,aqua][i],108+128*i,248,107,6);
    } else {
      for (const [i,t] of ['Po','Út','St','Čt','Pá'].entries()) {
        const x=105+i*78;
        text(t,x,58,12,ink);
        rect('#f1f3f0',x,67,76,205);
        for(let j=1;j<6;j++) rect('#c7d3d5',x,67+j*34,76,1);
        for(let j=0;j<2;j++) {
          const y=70+j*102+((i*3+j)%5)*13;
          rect([aqua,accent,'#9bafce'][(i+j)%3],x+2,y,72,31);
          text(['Porada','Návrh','Kontrola','Prezentace'][(i+j)%4],x+7,y+16,10,ink);
        }
      }
    }
  }
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=4;
  return tile?new MeshLambertMaterial({map,emissive:0x101112}):new MeshBasicMaterial({map});
}
