// One 256 px storey, four bays. Keep the glass mask and opening dimensions
// identical to the shell. Mortar courses wrap over the atlas seam.
export function paintMosane(c,role,v,F,rect,window,plaster) {
  const {A,R}=c;
  const base=role==='ground';
  const render=base ? v===1 : v===3;
  const limestone=v===1?'#c5bdb0':'#ded6c6';
  if(render) plaster(c);
  else {
    const [r,g,b]=base?[164,86,62]:[[176,84,59],[136,67,52],[181,103,71]][v];
    A(0,0,256,256,'#b49a86');
    for(let j=0;j<40;j++) for(let i=-1;i<32;i++) {
      const t=R(2800+j*34+i)*31-14;
      A(i*8+(j%2)*4,j*6.4,7.65,5.75,`rgb(${r+t},${g+t},${b+t})`);
    }
    for(let i=0;i<32;i++) A(i*8,0,5,256,'rgba(61,30,18,.035)');
  }
  if(base) {
    A(0,210,256,46,'#686664');
    for(let x=0;x<256;x+=32) A(x,210,1,46,'#464848');
    A(0,208,256,5,'#ada79c');
  }
  if(v!==1 || base) {
    A(0,41,256,5,limestone);
    A(0,46,256,3,'#49373366');
    A(0,200,256,5,limestone);
    A(0,205,256,4,'#35262366');
  }
  for(let i=0;i<4;i++) {
    const w=rect(F.band,F.frac,i),{wx:x,wy:y,ww:b,wh:h}=w;
    A(x-4,y-8,b+8,h+19,'#30282880');
    A(x-3,y-9,b+6,h+9,limestone);
    A(x-2,y-2,b+4,h+3,'#625b55');
    if(v===0 && !base) {
      // Alternating voussoirs around a shallow segmental arch.
      for(let j=-4;j<=4;j++) A(x+b/2+j*4-2,y-17+j*j*.55,3.8,9,j===0?'#f2ebda':'#c6b7a3');
      A(x+b/2-2,y-20,4,13,'#e1d5bc');
    } else {
      A(x-5,y-12,b+10,5,'#eee4ce');
      A(x-5,y-7,b+10,3,'#40352d55');
    }
    window(c,w,{salt:100+i*20,mull:'tallT',frame:v===1?'#383433':'#eee8db',sillCol:'#d7d1c6',fw:2});
    if(v===2 && !base) {
      for(let j=0;j<=8;j++) A(x-2+j*4,y+h-31,1,31,'#29282a');
      A(x-4,y+h-33,b+8,4,'#28282a');
      A(x-3,y+h-11,b+6,2,'#28282a');
    }
  }
  A(0,0,256,5,'#52453766');
}
