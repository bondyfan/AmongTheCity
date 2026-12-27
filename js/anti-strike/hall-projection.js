import * as T from 'three';

function paint(w,h,draw) {
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const c=canvas.getContext('2d');
  let seed=7831;
  draw(c,w,h,()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296));
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function glow(c,x,y,r,color) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
  c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
}

// The roof and the vertical screens meet at the same strip of pale blue.
// Keep all seams in metres. Looking up and walking beneath a truss gives
// it real parallax relative to the image and the projecting light heads.
function sky(c,w,h,rnd,roof) {
  const grad=roof ? c.createRadialGradient(w*.5,h*.65,0,w*.5,h*.65,w*.43) : c.createLinearGradient(0,0,0,h);
  grad.addColorStop(0,roof?'#297fc0':'#74b9df');
  grad.addColorStop(.55,roof?'#469ed7':'#a3d8eb');
  grad.addColorStop(1,roof?'#74b9df':'#ffe3bd');
  c.fillStyle=grad;c.fillRect(0,0,w,h);
  for(let i=0;i<32;i++) {
    const x=rnd()*w,y=rnd()*h;
    c.save();c.translate(x,y);c.scale(1,roof?.52:.29);
    for(let k=0;k<32;k++)glow(c,(rnd()-.5)*190,(rnd()-.5)*51,rnd()*46+20,'#fffbea20');
    c.restore();
  }
  if(roof) {
    glow(c,w*.76,h*.48,256,'#ffe9b2b0');
    glow(c,w*.76,h*.48,68,'#fffcefef');
  } else {
    for(let i=0;i<3;i++) {
      c.beginPath();c.moveTo(0,h);
      for(let x=0;x<=w;x+=4) {
        const y=.65+.082*i+.042*Math.sin(x*.021+i)+.06*Math.sin(x*.039+i*4)+.033*rnd();
        c.lineTo(x,h*y);
      }
      c.lineTo(w,h);c.fillStyle=['#dcc5ac','#c6a592','#b48870'][i];c.fill();
    }
  }
  for(let x=0;x<w;x+=64) {
    c.fillStyle='#15364b23';c.fillRect(x,0,1.4,h);
    c.fillStyle='#ffffff36';c.fillRect(x+1.4,0,1,h);
  }
  for(let y=0;y<h;y+=64) {
    c.fillStyle='#15364b23';c.fillRect(0,y,w,1.4);
    c.fillStyle='#ffffff36';c.fillRect(0,y+1.4,w,1);
  }
}

function slab(c,w,h,rnd) {
  c.fillStyle='#304250';c.fillRect(0,0,w,h);
  for(let x=0;x<w;x+=64)for(let y=0;y<h;y+=64) {
    c.fillStyle=['#576773','#586874','#53646e'][Math.floor(rnd()*3)];
    c.fillRect(x+1,y+1,63,63);
  }
  for(let i=0;i<35000;i++){
    c.fillStyle=i%2?'#25304232':'#95b0c126';c.fillRect(rnd()*w,rnd()*h,2,2);
  }
  for(const x of [115,397]) {
    c.fillStyle='#b7904d';c.fillRect(x,0,3,h);
    for(let y=0;y<h;y+=32)c.fillRect(x+7,y,2,14);
  }
  glow(c,w/2,h/2,252,'#c7e9ff70');
}
function steel(c,w,h) {
  c.fillStyle='#263444';c.fillRect(0,0,w,h);
  for(let i=0;i<w;i+=8){
    c.fillStyle='#36495a';c.fillRect(i,0,3,h);
    c.fillStyle='#161f2b';c.fillRect(i+3,0,2,h);
  }
  for(let y=0;y<h;y+=64){
    c.fillStyle='#182a36';c.fillRect(0,y,w,5);
    c.fillStyle='#546c77';c.fillRect(0,y,w,1);
  }
  glow(c,w/2,h/2,130,'#a5e3ff60');
}

export function screens(root,inMatch) {
  const projection=[];
  function panel(map,x,y,z,w,h,rx,ry=0,repeat=1) {
    if(repeat!==1){
      map.wrapS=map.wrapT=T.RepeatWrapping;
      map.repeat.set(w/repeat,h/repeat);
    }
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,fog:false}));
    mesh.position.set(x,y,z);mesh.rotation.set(rx,ry,0,'YXZ');
    root.add(mesh);return mesh;
  }
  const ceiling=paint(1024,832,(...args)=>sky(...args,true));
  const wall=paint(1024,192,(...args)=>sky(...args,false));
  const rib=inMatch?null:paint(256,256,steel);
  const half=Math.PI/2;
  for(const [x,y,z,w,h,rx,ry] of [
    [0,48.6,0,318,258,half,0],[0,24.3,-128.9,318,48.6,0,0],
    [159,24.3,0,258,48.6,0,-half],[-159,24.3,0,258,48.6,0,half],
    [0,28.3,128.9,318,40.6,0,Math.PI],
  ]) {
    if(rib)panel(rib,x,y,z,w,h,rx,ry,22);
    const mesh=panel(rx?ceiling:wall,x,y,z,w,h,rx,ry);
    // Offset along the inward facing normal to avoid competing depth
    // values at the far end of the shed, even at grazing incidence.
    mesh.translateZ(.16);
    if(!inMatch) {
      mesh.material.transparent=true;mesh.material.depthWrite=false;
      mesh.renderOrder=1;projection.push(mesh);
    }
  }
  if(inMatch) {
    // Below the horizon the back wall continues all the way to the ground.
    panel(wall,0,4,128.9,318,8,0,Math.PI);
    return;
  }
  const deck=panel(paint(512,512,slab),0,.028,-10,318,239.8,-half,0,26);
  const sand=paint(512,512,(c,w,h,rnd)=>{
    c.fillStyle='#ceab77';c.fillRect(0,0,w,h);
    for(let i=0;i<24000;i++) {
      c.fillStyle=i%2?'#78523526':'#ffeadc55';c.fillRect(rnd()*w,rnd()*h,3,2);
    }
    for(let i=0;i<h;i+=32) {
      c.fillStyle='#563d2e70';c.fillRect(0,i,w,1);
      for(let j=0;j<w;j+=64)c.fillRect(j+i%64,i,1,32);
    }
  });
  const paving=panel(sand,0,.053,-10,318,239.8,-half,0,16);
  const beam=panel(paint(16,128,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);
    for(const [t,col] of [[0,'#ffc47100'],[.47,'#ffa85960'],[.5,'#fffaeaff'],[.55,'#99f5ffa0'],[1,'#5eaaff00']])
      g.addColorStop(t,col);
    c.fillStyle=g;c.fillRect(0,0,w,h);
  }),0,.09,0,317,18,-half);
  beam.material.transparent=true;beam.material.depthWrite=false;beam.material.blending=T.AdditiveBlending;
  return progress=>{
    const mix=T.MathUtils.smoothstep(progress,.08,.8);
    for(const mesh of projection){mesh.visible=mix>0;mesh.material.opacity=mix;}
    deck.material.color.setRGB(.7+mix*.3,.84+mix*.16,1);
    const reach=T.MathUtils.smoothstep(progress,.04,.96);
    paving.visible=reach>0;paving.scale.y=Math.max(.0001,reach);
    paving.position.z=-129.9+119.9*reach;
    sand.repeat.y=paving.scale.y*239.8/16;
    sand.offset.y=(1-paving.scale.y)*239.8/16;
    beam.position.z=-129.9+239.8*reach;
    beam.visible=reach>0&&reach<1;
    beam.material.opacity=Math.min(1,reach*8,(1-reach)*16);
  };
}
