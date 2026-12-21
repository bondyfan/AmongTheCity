// Locally typeset lightbox, based on the hanging panel visible from Bushman.
// The silhouette is drawn with curves, without any external image or font.
export function lightbox(k,{point,bar},left,right){
  const [x,z]=left,[u,v]=right,dx=u-x,dz=v-z,len=Math.hypot(dx,dz);
  const at=(t,h,r)=>[x+dx*t+dz*r/len,z+dz*t-dx*r/len,h];
  bar(left,right,2.88,.17,1.01,0x15151b);
  if(!k.materials)return;
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=384;
  const ctx=canvas.getContext('2d');
  const coat=ctx.createLinearGradient(0,0,830,380);
  coat.addColorStop(0,'#383235');coat.addColorStop(.52,'#221f23');coat.addColorStop(1,'#302b2d');
  ctx.fillStyle=coat;ctx.fillRect(0,0,1024,384);
  ctx.fillStyle='#fffcf4';ctx.shadowColor='#fff6df99';ctx.shadowBlur=12;
  ctx.save();
  ctx.translate(200,190);
  ctx.beginPath();
  ctx.moveTo(-92,0);ctx.bezierCurveTo(-128,-122,-55,-139,1,-147);
  ctx.bezierCurveTo(100,-154,106,-87,89,-6);
  ctx.lineTo(72,-5);ctx.bezierCurveTo(79,-81,48,-78,0,-66);
  ctx.bezierCurveTo(-62,-84,-80,-67,-76,-8);ctx.closePath();ctx.fill();
  ctx.shadowBlur=0;ctx.lineWidth=5;ctx.strokeStyle='#30282a';
  for(let i=0;i<8;i++){
    const t=-107+23*i,h=-78-77*Math.sin((i+1)*.33);
    ctx.beginPath();ctx.moveTo(t-25,h-10);ctx.quadraticCurveTo(t+2,h,t+9,h+29);ctx.stroke();
  }
  ctx.beginPath();ctx.moveTo(-55,-26);ctx.lineTo(-42,-33);ctx.lineTo(0,0);
  ctx.lineTo(46,-43);ctx.lineTo(58,-33);ctx.lineTo(0,24);ctx.fill();
  for(const s of [-1,1]){
    ctx.save();ctx.scale(s,1);ctx.beginPath();
    ctx.moveTo(2,30);ctx.bezierCurveTo(21,-10,79,61,111,101);
    ctx.bezierCurveTo(89,152,0,143,2,30);ctx.fill();
    ctx.beginPath();ctx.moveTo(41,36);ctx.quadraticCurveTo(61,74,109,91);
    ctx.moveTo(53,114);ctx.quadraticCurveTo(74,126,97,103);ctx.stroke();ctx.restore();
  }
  ctx.restore();
  ctx.font='900 198px Arial, sans-serif';ctx.textAlign='center';
  ctx.lineWidth=7;ctx.strokeStyle=ctx.fillStyle;
  ctx.strokeText('COCO',650,218,588);ctx.fillText('COCO',650,218,588);
  ctx.font='bold 54px Arial, sans-serif';
  [...'BARBERSHOP'].forEach((letter,i)=>ctx.fillText(letter,428+i*49,309));
  const map=new k.atlas.texture.constructor(canvas);
  map.colorSpace=k.atlas.texture.colorSpace;map.anisotropy=4;
  const mat=k.materials.cocoSign=k.materials.sign.clone();
  mat.map=map;mat.addEventListener('dispose',()=>map.dispose());
  const p=(t,h)=>point(at(t,h,.091));
  k.quad(p(.01,2.9),p(.99,2.9),p(.99,3.87),p(.01,3.87),0xffffff,'cocoSign',1,[0,0,1,1]);
}
