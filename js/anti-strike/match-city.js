import * as T from 'three';
import { blocks,bases,sites } from './match-map.js';

const {PI}=Math, half=PI/2;
function paint(w,h,draw) {
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  draw(c.getContext('2d'),w,h);
  const texture=new T.CanvasTexture(c);
  texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.anisotropy=4;
  return texture;
}
function grain(ctx,w,h,rnd,n) {
  for(let i=0;i<n;i++) {
    ctx.fillStyle=i%2?'#70432225':'#fffbef41';
    ctx.fillRect(rnd()*w,rnd()*h,rnd()*3+.6,rnd()*2+.5);
  }
}
function plaster(rnd) {
  const map=paint(512,512,(c,w,h)=>{
    c.fillStyle='#efe6d9';
    c.fillRect(0,0,w,h);
    for(let i=0;i<350;i++) {
      const x=rnd()*w,y=rnd()*h;
      const g=c.createRadialGradient(x,y,0,x,y,55);
      g.addColorStop(0,i%2?'#50341b0b':'#ffffff21');
      g.addColorStop(1,'#dec9b000');
      c.fillStyle=g;c.fillRect(x-55,y-55,110,110);
    }
    grain(c,w,h,rnd,52000);
  });
  return new T.MeshStandardMaterial({map,roughness:.96});
}
function floor(scene,rnd) {
  const map=paint(1024,1024,(c,w,h)=>{
    c.fillStyle='#99785c'; c.fillRect(0,0,w,h);
    for(let j=0;j<12;j++) for(let i=-1;i<8;i++) {
      const x=(i+j%2*.5)*128,y=j*h/12;
      c.beginPath();c.roundRect(x+1.5,y+1,125,h/12-2,3);
      c.fillStyle=['#d9b786','#d6b381','#dcbf91','#dfbe8e','#d1ac7e'][Math.floor(rnd()*5)];
      c.fill();c.strokeStyle='#fadeaf';c.stroke();
    }
    grain(c,w,h,rnd,155000);
  });
  map.repeat.set(14,15);
  const mesh=new T.Mesh(new T.PlaneGeometry(90,94),new T.MeshStandardMaterial({map,roughness:.96}));
  mesh.rotation.x=-half;mesh.receiveShadow=true;
  scene.add(mesh);
}

export function buildArena(scene,mode) {
  let seed=414;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  scene.background=new T.Color(0x99d3e6);
  // The city's global fog discards everything outside its streamed tiles.
  // This courtyard has its own metre origin and an enclosed horizon.
  scene.fog=null;
  const sky=new T.Mesh(new T.SphereGeometry(160,32,20),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:'varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 dir;
      void main(){
        vec3 n=normalize(dir);float l=pow(max(0.,dot(n,normalize(vec3(-.6,.9,.42)))),14.);
        gl_FragColor=vec4(mix(vec3(1.,.84,.62),vec3(.105,.50,.84),smoothstep(-.06,.64,n.y))+l*.5,1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder=-10;scene.add(sky);
  const sun=new T.DirectionalLight(0xffecc9,2.38);
  sun.position.set(-42,69,32);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-56,right:56,top:56,bottom:-56,far:170});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.028;sun.shadow.bias=-.0002;
  scene.add(sun,new T.HemisphereLight(0xd0eeff,0xffd095,1.64));
  floor(scene,rnd);

  const stone=plaster(rnd),plain=new T.MeshStandardMaterial({roughness:.76});
  const shapes={
    masonry:[new T.BoxGeometry(),stone],trim:[new T.BoxGeometry(),plain],
    column:[new T.CylinderGeometry(.5,.5,1,16),plain],
    dome:[new T.SphereGeometry(.5,24,12,0,PI*2,0,half),plain],
    frond:[new T.ConeGeometry(.5,1,6),plain],
  };
  const batches=new Map(),tmp=new T.Object3D();
  function add(shape,color,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
    tmp.position.set(x,y,z);tmp.rotation.set(rx,ry,rz,'YXZ');tmp.scale.set(w,h,d);tmp.updateMatrix();
    if(!batches.has(shape)) batches.set(shape,[]);
    batches.get(shape).push([tmp.matrix.clone(),new T.Color(color)]);
  }
  const box=(...args)=>add('trim',...args);
  const col=(...args)=>add('column',...args);
  const cream=0xf5dfb1,teal=0x155661,rust=0xb85535,iron=0x383934;
  const façades=[0xf1c793,0xeca873,0xf7dfaf,0xeacc9b,0xdf9261,0xe8c999];
  const signMaps=new Map();
  function sign(label,x,y,z,w,h,angle,ink='#fff2d6',bg='#163743',flat=false) {
    const key=label+ink+bg+w/h;
    if (!signMaps.has(key)) {
      const map=paint(512,Math.round(512*h/w),(c,cw,ch)=>{
        c.fillStyle=bg;c.fillRect(0,0,cw,ch);c.strokeStyle=ink;c.lineWidth=4;c.strokeRect(9,9,cw-18,ch-18);
        c.textAlign='center';c.textBaseline='middle';c.fillStyle=ink;
        c.font='900 '+Math.floor(ch*.70)+'px system-ui';c.fillText(label,cw/2,ch*.49,cw*.87);
      });
      signMaps.set(key,new T.MeshBasicMaterial({map}));
    }
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),signMaps.get(key));
    mesh.rotation.set(flat?-half:0,angle,0,'YXZ');mesh.position.set(x,y,z);
    scene.add(mesh);
  }
  // Stagger the windows, shutters, wooden screens, awnings and rooftop tanks.
  function facade(x,z,width,h,angle,i) {
    const cs=Math.cos(angle),sn=Math.sin(angle);
    const part=(c,xx,y,out,w,height,d)=>box(c,x+cs*xx+sn*out,y,z-sn*xx+cs*out,w,height,d,0,angle);
    const wood=i%2?teal:0x764532;
    const count=Math.floor(width/3.25);
    for(let j=0;j<count;j++) {
      const a=((j+.5)/count-.5)*width;
      for(let y=4.2;y<h-.77;y+=3) {
        part(cream,a,y,.05,1.48,1.86,.12);
        part(0x292f31,a,y,.13,1.24,1.63,.085);
        part(wood,a,y,.2,.08,1.65,.12);
        part(cream,a,y-.96,.18,1.77,.12,.43);
        for(const s of [-1,1]) {
          part(wood,a+s*.91,y,.17,.48,1.68,.09);
          for(let k=0;k<5;k++)part(i%2?0x28777c:0x915742,a+s*.91,y-.63+k*.3,.23,.42,.17,.04);
        }
      }
      if(width<=5 || rnd()<.5 || (width===22 && Math.abs(a-6)<3.3 && Math.abs(z)===22)) continue;
      part(0xaa774c,a,1.33,.034,1.93,2.66,.08);
      part(wood,a,1.27,.09,1.65,2.54,.1);
      for(let k=0;k<6;k++) part(0x282f29,a-.7+k*.28,1.25,.148,.014,2.51,.02);
      for (const y of [.36,1.92]) part(iron,a,y,.158,1.62,.077,.034);
      for(let k=0;k<8;k++) part(k%2?cream:i%3?rust:teal,a-.98+k*.28,2.89,.57,.28,.13,1.3);
      part(wood,a,2.76,1.17,2.25,.14,.08);
    }
  }
  function house(b,i) {
    const {x,z,w,d,h}=b;
    add('masonry',façades[i%façades.length],x,h/2,z,w,h,d);
    for(const [y,t,c] of [[.28,.56,0xbe9063],[.58,.075,cream],[h-.46,.18,cream],[h+.045,.16,0xbe7449]]) {
      box(c,x,y,z,w+.14,t,d+.14);
    }
    for (const s of [-1,1]) {
      facade(x,z+s*d/2,w,h,s===1?0:PI,i);
      facade(x+s*w/2,z,d,h,s*half,i);
    }
    if(Math.min(w,d)>4 && i%4===0) {
      const k=Math.min(w,d)*.78;
      col(cream,x,h+.48,z,k,.8,k);
      add('dome',teal,x,h+.87,z,k,k*.93,k);
      col(0xd3a448,x,h+1+k*.46,z,.14,1.5,.14);
    } else if (w>5 && d>5) {
      box(cream,x,h+.68,z,w*.5,1.3,d*.46);
      col(iron,x+.4,h+1.94,z,1.12,1.32,1.12);
      for(let k=0;k<3;k++)col(0x887567,x+.4,h+1.55+k*.43,z,1.16,.065,1.16);
      col(iron,x-1,h+1.85,z,.06,3.8,.06);
      for(let k=0;k<3;k++) box(iron,x-1,h+3+k*.24,z,1.1-k*.19,.045,.045);
    }
  }
  function crate({x,z,w,d,h}) {
    box(0x855231,x,h/2,z,w,h,d);
    for(const s of [-1,1]) {
      for(let k=0;k<7;k++) {
        const c=k%2?0xb87c46:0xb17440;
        box(c,x+(k-3)*w/7,h/2,z+s*d/2,w/7-.018,h,.05);
        box(c,x+s*w/2,h/2,z+(k-3)*d/7,.05,h,d/7-.018);
      }
      for(const q of [-1,1]) {
        box(iron,x+s*w*.37,h/2,z+q*d/2,.095,h,.084);
        box(iron,x+s*w/2,h/2,z+q*d*.37,.084,h,.095);
      }
      for(const y of [.1,h-.1]) {
        box(0xe4b177,x,y,z+s*d/2,w,.15,.13);box(0xe4b177,x+s*w/2,y,z,.13,.15,d);
      }
    }
    sign('AS • 07',x,h*.63,z+d/2+.065,w*.38,h*.25,0,'#2c221b','#e2c29b');
  }
  function palm(x,z,h) {
    col(0x95623c,x,h/2,z,.49,h,.49);
    for(let j=0;j<15;j++)col(0x73402c,x,h*j/15,z,.54,.11,.54);
    for(let i=0;i<19;i++) {
      const a=2.4*i,r=1.5+rnd()*.45;
      add('frond',[0x728a39,0x385d41,0x536e31][i%3],x+Math.sin(a)*r,h+rnd()*.6,z+Math.cos(a)*r,.95,r*2.35,.17,1.94-rnd()*.75,a);
    }
  }
  blocks.forEach((b,i)=>{
    const {x,z,w,d,h}=b;
    if(b.kind==='house')house(b,i);
    if(b.kind==='portal')box(0x152d37,x,h/2,z,w+.08,h,d);
    if(b.kind==='crate')crate(b);
    if(b.kind==='planter') {
      box(cream,x,.65,z,w,1.3,d);box(teal,x,1.16,z,w+.06,.15,d+.06);palm(x,z,6);
    }
    if(b.kind==='fountain'){
      for(const [y,size,t,c] of [[.38,4.2,.76,cream],[.81,4.3,.16,teal],[.98,3.9,.18,cream],[1.16,3.5,.16,0x379ea1]])col(c,x,y,z,size,t,size);
    }
  });
  for(let i=0;i<40;i++) {
    const a=2.4*i,r=58+rnd()*24,h=9+rnd()*16;
    const x=Math.sin(a)*r,z=Math.cos(a)*r;
    box(façades[i%6],x,h/2,z,12,h,12);
    if (i%5===1) {
      col(cream,x,h+2,z,5,4,5);add('dome',teal,x,h+4,z,6,6,6);
    } else if(i%3===0) palm(x,h>14?z-6:z+6,h+5);
  }
  const gates=[];
  for(const [index,b] of bases.entries()) {
    const s=index?1:-1,x=b.x;
    box(0x152d37,x,4.42,s*36,5.25,1.24,1.6);
    box(0x152d37,x,4.7,s*38.9,5,.3,4.4);
    for(const side of [-1,1]) {
      sign('ANTI STRIKE • 01',x,4.36,s*36+side*.82,4.44,.72,side===1?0:PI,'#54f7eb');
      const leaf=new T.Group();
      for(const [c,y,w,h,d,r] of [[0x152d37,1.9,2.4,3.8,.14,0],[0x54f7eb,1.65,2.39,.105,.18,0],
        [0xff723d,.61,.18,1.29,.19,-side*.54],[0xff723d,3.24,.18,1.2,.19,-side*.54]]) {
        const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:.3}));
        m.position.y=y;m.rotation.z=r;leaf.add(m);
      }
      leaf.position.set(x+side*1.2,0,s*36);
      scene.add(leaf);gates.push({leaf,side,x});
    }
    sign('START',x,.018,b.z,4.1,1.7,index?0:PI,'#fffdfa',index?'#b54a22':'#14669a',true);
    // A projecting canopy and enamel plaque frame each starting courtyard.
    const facing=index?0:PI;
    sign(mode==='bomb'?(index?'B   ←      •      →   A':'A   ←      •      →   B'):'SLUNEČNÍ DVŮR',x,2.03,s*22.56,5.1,1.27,facing);
    box(iron,x,2.03,s*22.42,5.25,1.4,.24);
    for(let i=0;i<20;i++) {
      const px=x+(i-9.5)*.298;
      const tint=i%2 ? cream : index?rust:teal;
      box(tint,px,3.41,s*22.91,.298,.12,2.1,s*.19);
      box(tint,px,3.09,s*23.93,.298,.29,.08);
    }
    for(const dir of [-1,1]) {
      box(iron,x+dir*2.48,2.99,s*22.96,.07,.07,2.18,s*-.17);
      box(iron,x+dir*2.48,2.74,s*22.63,.085,.085,1.76,s*-.58);
    }
    // Catenary ropes strung with dyed fabric and suspended lanterns.
    for(let row=0;row<2;row++) {
      const l=-10.5,r=15.5,z=s*(25.6+row*6.8);
      for(let k=0;k<34;k++) {
        const t=k/34,a=l+(r-l)*t,y=4.26+Math.pow(t-.5,2)*6+row*.68;
        const drape=.167*(.5-t);
        box(iron,s*a,y,z,.82,.028,.028,0,0,-s*drape*3);
        if(k%6===0) {
          col(iron,s*a,y-.22,z,.23,.47,.23);
          col(0xffbb4a,s*a,y-.25,z,.245,.28,.245);
        } else {
          add('frond',[0xca4e31,0xecae42,0x217577,0xf5dfaa][(k+row)%4],s*a,y-.36,z,.54,.78,.076,PI+.12*Math.sin(k),.21*Math.sin(k),s*drape);
        }
      }
    }
    for(const edge of [-1,1]) {
      box(iron,s*25,5.17+edge*.51,-s*5+edge*7,16,.09,.09,0,0,s*.14);
      col(iron,s*17.3,4.9+edge*.51,-s*5+edge*7,.095,3,.095);
    }
    for(let i=0;i<3;i++) {
      const px=25*s+(i-1)*2.1;
      box(i%2?cream:index?rust:teal,px,5+i*.16,-s*5,2.2,.08,14,.075,0,.12);
    }
  }
  const pads=[];
  for (const site of [...bases,...(mode==='bomb'?sites:[])]) {
    const base=bases.includes(site);
    const color=base?(site.name==='P'?0x56deff:0xff9a52):0xff612d;
    const ring=new T.Mesh(new T.RingGeometry(3.12,3.35,64),new T.MeshBasicMaterial({color,transparent:true}));
    ring.position.set(site.x,.022,site.z);ring.rotation.x=-half;
    scene.add(ring);pads.push({ring,base});
    if(!base)sign(site.name,site.x,.018,site.z,3.8,3.8,0,'#fff7dd','#b04026',true);
  }
  for(const [name,x,z,side] of [['A',27.9,2,-1],['B',-27.9,-2,1]]) {
    if(mode==='bomb')sign(name,x,2.4,z,2.8,2.8,side*half,'#fff7dd','#b04026');
  }
  // Two tiled arcades crossing the shorter alley over the fountain.
  for(const s of [-1,1]) {
    const z=8.1*s, span=18;
    box(cream,1.5*s,5.6,z,span,1.46,2.45);
    for(const y of [5.06,5.83,6.35])box(teal,1.5*s,y,z,span,.13,2.52);
    for(const dir of [-1,1]) {
      const anchor=1.5*s+dir*span/2;
      for(let k=0;k<8;k++) {
        const h=2.3*Math.pow((8-k)/8,2);
        box(k%2===0?cream:0xeac292,anchor-dir*(k+.5)*.54,4.87-h/2,z,.54,h,2.45);
      }
    }
    for(let k=0;k<27;k++)box(0x884a2b,s*1.5+(k-13)*.64,6.8,z,.055,1,.08);
    box(0x884a2b,1.5*s,7.23,z,span,.12,.17);
  }
  // The distant skyline, sixty doors and all woodwork cost one draw per shape.
  for(const [key,instances] of batches) {
    const mesh=new T.InstancedMesh(...shapes[key],instances.length);
    instances.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c);});
    mesh.castShadow=mesh.receiveShadow=true;
    scene.add(mesh);
  }
  let opened=0;
  return {
    step(phase,time,dt) {
      opened=phase==='teams'?0:Math.min(1,opened+dt*1.8);
      for(const g of gates)g.leaf.position.x=g.x+g.side*(1.2+T.MathUtils.smoothstep(opened,0,1)*2.5);
      for(const {ring,base} of pads){
        ring.visible=!base || phase==='staging' || phase==='count';
        ring.material.opacity=.8+.18*Math.sin(time*5);
      }
    },
    dispose() {sun.shadow.dispose();}
  };
}
