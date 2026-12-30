import {bounds,snap} from './space.js';
import {pieces} from './model.js';

export function floorPlan(space,onPoint) {
  const {area,clear,blocks,slabs}=space;
  const canvas=document.createElement('canvas');
  canvas.width=720;
  canvas.height=384;
  canvas.className='dc-plan';
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label','Půdorys bytu. Modrý bod je hráč. Nábytek vybereš také v seznamu.');
  const g=canvas.getContext('2d');
  const w=area.u1-area.u0,d=area.v1-area.v0;
  const k=Math.min(672/w,336/d),x0=360-(area.u1+area.u0)*k/2,y0=192+(area.v1+area.v0)*k/2;
  const x=u=>x0+u*k, y=v=>y0-v*k;
  function paint(b,col,radius=0) {
    g.beginPath();
    g.roundRect(x(b.u0),y(b.v1),k*(b.u1-b.u0),k*(b.v1-b.v0),radius);
    g.fillStyle=col;
    g.fill();
  }
  function draw(layout,player,preview,index,error) {
    g.clearRect(0,0,720,384);
    g.save();
    g.beginPath();
    g.rect(x(area.u0),y(area.v1),k*w,k*d);
    g.clip();
    for(const a of space.unit?[area]:slabs) paint(a,'#ddd4bf');
    g.fillStyle='#594a351c';
    for(let i=area.u0;i<area.u1;i+=.5) g.fillRect(x(i),y(area.v1),1,k*d);
    for(let i=area.v0;i<area.v1;i+=.5) g.fillRect(x(area.u0),y(i),k*w,1);
    for(const a of clear) paint(a,'#d59d494b');
    for(const a of blocks) paint(a,'#716555');
    function item(a,selected) {
      const col=selected ? error?'#b53934':'#087b67' : '#405578';
      const b=bounds(a), cx=x(a.u),cy=y(a.v);
      paint(b,col,6);
      g.save();
      g.translate(cx,cy);
      g.rotate(-a.r*Math.PI/2);
      g.fillStyle='#ffffffaf';
      g.fillRect(-k*.105,k*pieces[a.type][2]/2-5,k*.21,4);
      g.restore();
      g.fillStyle='white';
      g.textAlign='center';
      g.textBaseline='middle';
      g.font='bold 22px system-ui';
      const width=k*(b.u1-b.u0), label=pieces[a.type][0];
      g.fillText(width>80 ? label.split(' ')[0] : label[0],cx,cy,width-4);
    }
    layout.items.forEach((a,i)=>{ if(!a.stored && i!==index) item(a,false); });
    if(preview) item(preview,true);
    g.beginPath();
    g.arc(x(player.u),y(player.v),11,0,2*Math.PI);
    g.fillStyle='#0a7ee0';
    g.fill();
    g.strokeStyle='white';
    g.lineWidth=4;
    g.stroke();
    g.restore();
  }
  canvas.addEventListener('click',event=>{
    const a=canvas.getBoundingClientRect();
    const u=snap(((event.clientX-a.left)*720/a.width-x0)/k);
    const v=snap((y0-(event.clientY-a.top)*384/a.height)/k);
    if(u>=area.u0 && u<=area.u1 && v>=area.v0 && v<=area.v1) onPoint({u,v});
  });
  return {canvas,draw};
}
