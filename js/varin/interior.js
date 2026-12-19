import * as T from 'three';
const pi=Math.PI,tau=2*pi,sin=Math.sin,cos=Math.cos;
const V=(...a)=>new T.Vector3(...a);

// All dimensions in the hotel are in centimetres. Instantiate the chosen
// dressing only, while keeping the base interior and its collision boxes.
export function furnish({suite,room,doorway,portal,group,place,paint,mesh,oval,box,
  flat,sm,textMat,skyRandom,panel3,pool,strand,surface,sphere}){
function makeInterior(root){
 const obstacles=[[-155,155,-110,110]], both=[-1,1];
 const frame=flat('#20192f'),bronze=paint('#b77050','#512535','#ffcf85'),line=flat('#df9165'),
   walnut=paint('#643246','#301b32','#a35350'),ink=paint('#342442','#16182f','#66405e','#a86167'),
   blush=paint('#b65469','#572040','#f58978'),peach=paint('#e79478','#903654','#ffc398'),
   plum=paint('#723958','#331f3d','#ab5264'),glow=flat('#ffdc98'),tube=flat('#ff9375');
 function art(w,h,draw){
   const c=document.createElement('canvas');c.width=w;c.height=h;
   const q=c.getContext('2d');draw(q,w,h);
   const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
   return new T.MeshBasicMaterial({map});
 }
 function gradient(q,h,...colors){
   const g=q.createLinearGradient(0,0,0,h);
   colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
 }
 function wash(q,x,y,w,h,color){
   q.save();q.translate(x,y);q.scale(w,h);
   const g=q.createRadialGradient(0,0,0,0,0,1);
   g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
   q.fillStyle=g;q.fillRect(-1,-1,2,2);q.restore();
 }
 function panel(p,m,x,y,z,w,h,hor=false){
   const o=place(mesh(p,new T.PlaneGeometry(w,h),m),x,y,z);
   if(hor)o.rotation.x=-pi/2;
   return o;
 }
 function turn(x,z,r){
   const p=place(group(root),x,0,z);p.rotation.y=r;return p;
 }
 function drum(p,m,x,y,z,r,h,b=r){
   return place(mesh(p,new T.CylinderGeometry(r,b,h,40),m),x,y,z)
 }
 function soft(p,m,x,y,z,w,h,d,r,rot=0){
   const g=new T.BoxGeometry(w,h,d,12,10,12),v=g.attributes.position;
   const hi=V(w/2-r,h/2-r,d/2-r),lo=hi.clone().negate();
   for(let i=0;i<v.count;i++){
     const a=V().fromBufferAttribute(v,i),b=a.clone().clamp(lo,hi);
     b.add(a.sub(b).setLength(r));v.setXYZ(i,b.x,b.y,b.z)
   }
   g.computeVertexNormals();const obj=place(mesh(p,g,m),x,y,z);obj.rotation.x=rot;return obj;
 }
 const ao=art(128,128,q=>wash(q,64,64,64,64,'#13091ae6'));
 const aura=art(128,128,q=>{
   wash(q,64,64,64,64,'#ff553946');wash(q,64,64,33,33,'#ff854e72')
 });
 for(const m of [ao,aura]){m.depthWrite=false;m.transparent=true}
 aura.blending=T.AdditiveBlending;aura.side=T.DoubleSide;
 const floor=art(1800,1700,(q,w,h)=>{
   q.fillStyle='#201731';q.fillRect(0,0,w,h);
   for(let i=0;i<50;i++)for(let j=-1;j<6;j++){
     let x=i*36,y=j*332+(i*137)%332;
     q.fillStyle=['#49233a','#50263b','#452237','#532a40','#48253c'][(i*3+j+6)%5];
     q.fillRect(x,y,35,331);
     for(let k=0;k<8;k++){
       q.fillStyle='#200e241a';q.fillRect(x+4*k,y+40*sin(i+k),2,285)
     }
   }
   wash(q,900,20,900,1300,'#ff85646b');
   for(const a of both){
     for(const z of [290,1320])wash(q,900+a*900,z,370,370,'#f8785166');
     wash(q,900+a*900,850,320,1700,'#1b0f2e99');
     wash(q,900+a*484,191,230,340,'#ff9b5b88');
   }
   wash(q,90,995,215,447,'#0e0716ff');wash(q,1690,910,215,402,'#0d0718ff')
 });
 panel(root,floor,0,-55,125,900,850,true);
 const rug=art(1200,1000,(q,w,h)=>{
   q.fillStyle=gradient(q,h,'#8e4961','#45294a','#63304f','#462645');q.fillRect(0,0,w,h);
   q.strokeStyle='#c37b68';q.lineWidth=3;
   for(const n of [12,22,55])q.strokeRect(n,n,w-n*2,h-n*2);
   for(const a of both)for(const b of both){
     q.save();q.translate(a===1?0:w,b===1?0:h);q.scale(a,b);
     for(let i=0;i<4;i++){q.beginPath();q.arc(56,56,86+i*12,0,pi/2);q.stroke()}
     q.restore()
   }
   q.translate(600,485);
   for(let i=0;i<80;i++){
     q.rotate(pi/40);q.beginPath();q.moveTo(0,0);q.lineTo(-6,344);q.lineTo(0,i%2?386:363);q.lineTo(6,344);
     q.fillStyle='#e99c7a46';q.fill();
   }
   for(let r of [391,403]){q.beginPath();q.arc(0,0,r,0,2*pi);q.stroke()}
   wash(q,0,-58,586,431,'#110921ef')
 });
 panel(root,rug,0,-54.4,22,495,403,true);
 panel(root,ao,0,-54,0,454,344,true);
 // Recessed ceiling, perimeter coves and wall panels.
 const ceiling=art(900,850,(q,w,h)=>{
   q.fillStyle='#32233d';q.fillRect(0,0,w,h);
   for(let i=0;i<100;i++){
     q.strokeStyle='rgba(255,111,85,'+(.34*Math.exp(-i*.048))+')';q.lineWidth=1;
     q.strokeRect(i+28.5,i+28.5,w-57-i*2,h-57-i*2)
   }
   for(let n of [92,96]){
     q.strokeStyle='#744152';q.strokeRect(n+.5,n+.5,w-1-2*n,h-1-2*n)
   }
 });
 panel(root,ceiling,0,255,125,900,850).rotation.x=pi/2;
 const wall=art(1700,620,(q,w,h)=>{
   q.fillStyle=gradient(q,h,'#ae555a','#472644','#372240','#2c1933');q.fillRect(0,0,w,h);
   for(let x of [234,1466])wash(q,x,257,260,428,'#ff8752c2');
   wash(q,850,60,431,475,'#ed5a526d');
 });
 function cornice(p,w){
   box(p,frame,[0,236,14],[w,23,28]);box(p,tube,[0,247,26],[w,3,7]);
   box(p,line,[0,226,28],[w,1,1]);
   box(p,frame,[0,-46,2],[w,18,4]);box(p,bronze,[0,-37,4],[w,1.8,2])
 }
 function sconce(p,x){
   oval(p,bronze,[x,71,7],[14,14,4]);
   for(const a of [-1,0,1]){
     const h=84-27*Math.abs(a);
     drum(p,glow,x+a*6,71,13,2.1,h);
     for(const b of both)drum(p,bronze,x+a*6,71+b*h/2,13,2.5,4)
   }
   panel(p,aura,x,71,17,137,231);
 }
 const slat=art(64,512,(q,w,h)=>{
   q.fillStyle=gradient(q,h,'#703440','#a75348','#663043','#3b2135');q.fillRect(0,0,w,h);
   for(let i=0;i<30;i++){q.fillStyle='#54203725';q.fillRect(i*2,113+112*sin(i*51),1,280)}
 });
 function flutes(p,x,n){
   box(p,frame,[x,90,1],[n*10,290,2]);
   for(let i=0;i<n;i++){
     let u=x+10*(i-(n-1)/2);
     box(p,walnut,[u,94,3],[7,260,3]);panel(p,slat,u,94,4.55,7,260);
   }
 }
 for(const s of both){
   const p=turn(450*s,125,-s*pi/2);
   panel(p,wall,0,100,0,850,310);cornice(p,850);
   for(const a of both){flutes(p,a*206,12);sconce(p,a*308)}
   const f=turn(262*s,542,pi);
   panel(f,wall,0,100,0,376,310);cornice(f,376);
   flutes(f,-93*s,14);sconce(f,-93*s);
   box(root,frame,[s*422,100,-302],[56,310,6]);
   box(root,frame,[s*393,100,-295],[9,310,14]);
   box(root,bronze,[s*188,100,-297],[5,310,6]);
   box(root,frame,[s*188,100,-292],[4,310,6]);
   // Gathered velvet with a gold selvedge.
   const fabric=art(512,1024,(q,w,h)=>{
     q.fillStyle=gradient(q,h,'#442343','#92445a','#592849','#301c38');q.fillRect(0,0,w,h);
     for(let i=0;i<w;i++){
       let v=.5+.5*cos(i*16*pi/w);
       q.fillStyle='rgba(25,11,45,'+(.82*v)+')';q.fillRect(i,0,1,h);
       q.fillStyle='rgba(255,117,95,'+(.32*Math.pow(1-v,4))+')';q.fillRect(i,0,1,h);
     }
     q.fillStyle='#d57b64';q.fillRect(10,0,3,h);q.fillRect(0,995,w,4)
   });fabric.side=T.DoubleSide;
   const g=new T.PlaneGeometry(1,1,144,26),v=g.attributes.position;
   for(let i=0;i<v.count;i++){
     let u=v.getX(i)+.5,t=v.getY(i)+.5;
     v.setXYZ(i,s*(251+181*u+23*sin(pi*t)*(1-u)), -54+299*t, -273-10*cos(16*pi*u)+4*sin(t*9+u*5))
   }
   g.computeVertexNormals();mesh(root,g,fabric);
   obstacles.push(s<0?[-443,-247,-300,-254]:[247,443,-300,-254]);
 }
 const rear=turn(0,-300,0);cornice(rear,900);
 box(root,frame,[0,211,-296],[800,5,8]);
 box(root,frame,[0,-30,-296],[800,8,8]);
 box(root,frame,[0,212,544],[148,86,4]);
 box(root,frame,[0,236,528],[148,23,28]);
 box(root,tube,[0,247,516],[148,3,7]);
 box(root,line,[0,226,514],[148,1,1]);
 // Upholstered platform and silk coverlet. The middle stays level.
 soft(root,ink,0,-42,0,285,26,198,8);
 soft(root,plum,0,-28,0,310,23,220,9);
 soft(root,bronze,0,-22,0,309,3,219,1.4);
 const silk=paint('#996086','#503351','#cf87a1','#fdb8a2');
 soft(root,silk,0,-11,0,310,21.8,220,6);
 const sheet=new T.PlaneGeometry(310,220,160,108),pt=sheet.attributes.position;
 for(let i=0;i<pt.count;i++){
   let x=pt.getX(i),z=pt.getY(i),f=sm((Math.abs(z)-42)/58)+sm((Math.abs(x)-86)/70);
   let hem=sm((Math.max(Math.abs(x)-145,Math.abs(z)-100))/10);
   pt.setZ(i,(1-hem)*f*(1.55+1.12*sin(.165*x+.076*z)+.61*sin(.093*x-.13*z)+.4*sin(.32*x+.077*z))-hem*7)
 }
 sheet.computeVertexNormals();mesh(root,sheet,silk).rotation.x=-pi/2;
 for(const s of both){
   panel(root,ao,-127,3.8,44*s,80,109,true);
   const o=soft(root,s<0?blush:peach,-130,10,44*s,47,24,80,11);
   o.rotation.z=-.16;o.rotation.y=s*.035
 }
 // Pendant lights and lacquered bedside tables.
 for(const s of both){
   const x=s*220,z=-197;
   panel(root,ao,x,-54.1,z,160,146,true);
   drum(root,frame,x,-32,z,34,46);drum(root,bronze,x,-47,z,35,4);
   drum(root,bronze,x,-8,z,39,4);drum(root,ink,x,-5,z,39,3);
   obstacles.push([x-39,x+39,z-39,z+39]);
   drum(root,frame,x,170,z,1.3,170);
   drum(root,bronze,x,250,z,10,8);
   for(let i=0;i<3;i++){
     const y=95-i*13,r=12+6*i;
     drum(root,i===1?tube:glow,x,y,z,r,14,r+3);
     drum(root,bronze,x,y-7,z,r+3,1.5)
   }
   oval(root,glow,[x,63,z],[15,9,15]);
   panel(root,aura,x,78,z+29,167,174);
   panel(root,aura,x,-3.3,z,79,79,true)
 }
 // Twin framed murals. A pair of palms against a stepped sunset.
 for(const s of both){
   const p=turn(450*s,125,-s*pi/2);
   const mural=art(960,520,(q,w,h)=>{
     q.fillStyle=gradient(q,h,s>0?'#281c44':'#713456','#f57268','#fdb675');q.fillRect(0,0,w,h);
     q.fillStyle='#ffdc96';q.beginPath();q.arc(459,250,156,0,2*pi);q.fill();
     q.fillStyle='#472648';q.fillRect(0,317,w,210);
     for(let i=0;i<20;i++){q.fillStyle='#e7786b';q.fillRect(283+86*sin(i*3),323+9*i,350-12*i,4)}
     q.save();q.fillStyle='#1f1933';q.translate(s===1?761:180,117);
     q.beginPath();q.moveTo(0,0);q.quadraticCurveTo(-68,160,-80,430);q.lineTo(-38,430);q.quadraticCurveTo(-38,160,11,0);q.fill();
     for(let i=0;i<12;i++){
       q.rotate(pi/6);q.beginPath();q.moveTo(0,0);q.quadraticCurveTo(102,-98,217,14);
       for(let j=20;j>0;j--){q.lineTo(j*10,-24*sin(j*pi/21));q.lineTo(j*10+10,10)}
       q.fill()
     }
     q.restore();q.strokeStyle='#eaa975';q.lineWidth=4;q.strokeRect(17,17,w-34,h-34)
   });
   panel(p,ao,0,97,.2,355,231);
   box(p,bronze,[0,102,4],[214,118,6]);panel(p,mural,0,102,7.2,209,113);
   if(s===-1){
     box(p,frame,[0,-49,61],[210,12,78]);
     soft(p,ink,0,-34,61,239,29,100,12);
     soft(p,blush,0,1,25,238,71,34,15,-.12);
     for(const a of both){
       soft(p,blush,a*53,-13,70,105,24,80,11);
       soft(p,plum,a*111,-14,64,23,56,94,11);
       const cushion=soft(p,a===1?peach:plum,a*73,19,54,49,47,19,9,-.31);
       cushion.rotation.z=a*.19
     }
     obstacles.push([-450,-335,2,248])
   }else{
     soft(p,walnut,0,-16,34,213,51,55,7);
     box(p,ink,[0,12,34],[219,7,60]);
     for(const a of both){
       box(p,bronze,[a*91,-46,35],[6,18,40]);
       box(p,bronze,[a*13,-13,63],[19,3,3])
     }
     obstacles.push([385,450,14,236]);
     for(let i=0;i<3;i++){
       let x=-71+19*i;
       drum(p,i===1?blush:ink,x,27,34,7,23);
       drum(p,bronze,x,41,34,3,8,7);
       drum(p,ink,x,49,34,2.7,10);
       drum(p,peach,x,27,34,7.1,10)
     }
     drum(p,bronze,36,16,40,18,1);
     drum(p,glow,36,18,40,6,1);
     drum(p,line,36,24,40,.8,12);
     drum(p,blush,36,36,40,12,12,1);
     drum(p,glow,36,42,40,12.4,1);
     oval(p,peach,[45,44,40],[5,5,1]);
     oval(p,blush,[45,44,41],[4,4,.5])
   }
 }
 return {obstacles}
}
const inside=makeInterior(room);
function makeDoor(doorway,portal,violet,teal=false){
 const dark=paint('#302133','#191628','#814053'),oak=paint('#5d2e43','#291827','#9d5548'),brass=paint('#c48348','#663339','#ffdb84'),shell=flat('#ffd28b');
 for(const s of [-1,1]){
  box(doorway,dark,[s*75,57,550],[7,224,29]);box(doorway,brass,[s*73,57,565],[2.5,224,3]);
  box(doorway,brass,[s*73,57,534],[2.5,224,3]);
 }
 box(doorway,dark,[0,169,550],[153,5,30]);box(doorway,brass,[0,168,566],[147,2,3]);
 box(doorway,brass,[0,-54.4,550],[146,.82,35]);
 place(portal,-71.8,-54.6,550);box(portal,oak,[71.6,110,0],[143,220,8]);
 const doorMap=textMat(660,1024,(q,w,h)=>{
  const grad=q.createLinearGradient(0,0,0,h);grad.addColorStop(0,teal?'#27776f':violet?'#775595':'#994956');grad.addColorStop(.45,teal?'#19454c':violet?'#49335f':'#653048');grad.addColorStop(1,teal?'#101f35':violet?'#251439':'#371d35');
  q.fillStyle=grad;q.fillRect(0,0,w,h);
  q.fillStyle='#391b3140';
  for(let i=0;i<420;i++)q.fillRect(skyRandom()*w,0,skyRandom()*3,h);
  q.lineWidth=4;q.strokeStyle=teal?'#e4fff0':violet?'#eeccff':'#d4935f';q.strokeRect(29,30,w-58,h-60);
  q.lineWidth=2;q.strokeRect(39,40,w-78,h-80);
  for(let s of [-1,1]){
   q.save();q.translate(330,320);q.scale(s,1);q.strokeStyle=teal?'#8ae4c8':violet?'#d7a6fa':'#dc9257';
   for(let a=0;a<5;a++){q.beginPath();q.moveTo(18+13*a,-280);q.lineTo(18+13*a,-188);q.lineTo(186+a*13,-20);q.lineTo(186+a*13,14);q.lineTo(38+13*a,162);q.lineTo(38+13*a,664);q.stroke()}q.restore()
  }
  q.fillStyle='#381c33';q.beginPath();q.arc(330,312,124,0,tau);q.fill();q.strokeStyle='#ffcc87';q.lineWidth=6;q.stroke();
  q.fillStyle='#ffe0a2';q.textAlign='center';q.font='normal 134px Georgia';q.fillText(teal?'09':violet?'08':'07',330,355)
 });
 doorMap.depthWrite=true;doorMap.transparent=false;
 for(const s of [-1,1]){
  const face=panel3(portal,doorMap,71.5,110,4.16*s,142,219);if(s<0)face.rotation.y=pi;
  box(portal,dark,[129,100,s*5.2],[11,28,2.4]);
  box(portal,brass,[129,100,s*8],[5.3,5.3,7]);
  box(portal,brass,[123,100,s*11],[16,3,3])
 }
 box(doorway,brass,[96,70,570],[15,26,5]);box(doorway,dark,[96,70,573],[13.5,24.5,2]);
 const bell=oval(doorway,flat('#ffbd79'),[96,69,575],[4.3,4.3,1.5]);
 place(mesh(doorway,new T.TorusGeometry(5.1,.51,8,36),brass),96,69,575);
 box(doorway,shell,[96,77,575],[6,.55,.3]);
 return bell
}
// Each entrance has its own leaf, bell and sign. When the door opens, the
// interior uses its own local coordinate frame so that the rigs stay in cm.

makeDoor(doorway,portal,suite===1,suite===2);
// Batch repeated static architecture, preserving local coordinates for custom shaders.
function batchStatic(root){
 root.updateMatrixWorld(true);
 const groups=new Map(),inv=root.matrixWorld.clone().invert();
 root.traverse(o=>{
  if(!o.isMesh||o.userData.separateLight||o.isInstancedMesh||o.material.transparent||o.material.isShaderMaterial||Array.isArray(o.material)||!o.visible)return;
  const g=o.geometry;if(!g.isBoxGeometry&&g.type!=='BoxGeometry'&&g.type!=='PlaneGeometry'&&g.type!=='CylinderGeometry'&&g!==sphere)return;
  const key=o.material.uuid+':'+(g===sphere?'sphere':g.type+JSON.stringify(g.parameters));
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(o)
 });
 for(const items of groups.values()){
  if(items.length<4)continue;
  const base=items[0],all=new T.InstancedMesh(base.geometry,base.material,items.length);
  items.forEach((v,i)=>{all.setMatrixAt(i,new T.Matrix4().multiplyMatrices(inv,v.matrixWorld));v.removeFromParent()});root.add(all)
 }
}
// Alternate dressing for the second room. All replacements are local to the
// interior and reversible, including the surfaces batched into instanced meshes.
function makeIrisSuite(room){
 const swaps=[], recolored=new Map(), F=flat;
 const shades={
  '#b77050':['#9082ac','#382b61','#fff1e0','#ecc9fe'],
  '#643246':['#373059','#181730','#8066ae','#c8aeff'],
  '#342442':['#201d40','#151124','#41355c','#7d66af'],
  '#b65469':['#7053aa','#312150','#bc96e0','#debdff'],
  '#e79478':['#bb88b0','#764678','#ffe1d0','#fdd1db'],
  '#723958':['#453661','#19172b','#8b65b9','#d0b9ff'],
  '#996086':['#7974ac','#3f3366','#c8aedc','#ede0fa']
 };
 const colors={'#ff9375':'#c881fc','#ffdc98':'#ffe4d5','#20192f':'#16142f','#df9165':'#d7b4ee'};
 const hex=c=>'#'+c.getHexString();
 const opaque=m=>{m.transparent=false;m.depthWrite=true;return m};
 const wallpaper=(w,h,draw)=>opaque(textMat(w,h,draw));
 function mural(side){
  return wallpaper(960,520,(q,w,h)=>{
   const grad=q.createLinearGradient(0,0,w,h);
   grad.addColorStop(0,'#1c1738');grad.addColorStop(.52,'#53457e');grad.addColorStop(1,'#a46998');
   q.fillStyle=grad;q.fillRect(0,0,w,h);
   q.strokeStyle='#e7c7cf';q.lineWidth=3;
   for(const i of [18,26])q.strokeRect(i,i,w-2*i,h-2*i);
   q.save();q.translate(480,269);q.scale(side,1);
   const circle=(x,y,r)=>{q.beginPath();q.arc(x,y,r,0,tau)};
   q.fillStyle='#ffddb8';circle(-9,-12,146);q.fill();
   for(let j=0;j<3;j++){circle(-9,-12,158+j*7);q.stroke()}
   q.fillStyle='#fff5dd';
   for(let i=1;i<=27;i++){
    q.save(); q.translate((i%2?1:-1)*(186+(i*67%230)),(i*53%381)-193);
    const r=2+(i*7%10);q.scale(r,r);
    q.fill(new Path2D('M0 -1.6 Q.1 -.1 1 0 Q.1 .1 0 1.6 Q-.1 .1 -1 0 Q-.1 -.1 0 -1.6Z'));q.restore();
   }
   q.fillStyle='#15122a';
   q.fill(new Path2D('M-87 140 C-105 50 -30 20 -65 -64 L-74 -130 L-34 -99 Q-8 -107 14 -100 L51 -132 L41 -68 Q34 -40 10 -41 C26 4 41 59 38 114 Q51 122 53 130 Q161 79 199 145 C245 224 343 189 346 111 C349 90 366 98 363 126 C351 208 240 233 187 170 C145 118 92 181 38 162 L-87 162Z'));
   q.fill(new Path2D('M-452 142 Q-134 119 48 140 L51 221 L-452 221Z'));
   q.fillStyle='#cf9fd8';q.fill(new Path2D('M-50 -40 Q-19 -26 11 -42 L16 -32 Q-21 -12 -48 -30Z'));
   q.restore();
  });
 }
 let murals=0;
 function substitute(m){
  if(m.isShaderMaterial&&m.uniforms.base){
   const key=hex(m.uniforms.base.value.clone().convertSRGBToLinear());
   return shades[key]?paint(...shades[key]):m
  }
  if(!m.map)return m.color&&colors[hex(m.color)]?F(colors[hex(m.color)]):m;
  const canvas=m.map.image,w=canvas.width,h=canvas.height;
  if(w===960&&h===520)return mural(murals++?1:-1);
  if(w===128&&m.blending!==T.AdditiveBlending)return m;
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d');
  ctx.filter='hue-rotate(-64deg) saturate(115%)';
  ctx.drawImage(canvas,0,0);
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  const altered=m.clone();altered.map=texture;
  return altered;
 }
 room.traverse(o=>{
  if(!o.isMesh||!o.material||Array.isArray(o.material)||o.parent?.name==='Salome · Zlatá hodina')return;
  const m=o.material;
  if(!recolored.has(m))recolored.set(m,substitute(m));
  if(m!==recolored.get(m))swaps.push([o,m,recolored.get(m)]);
 });
 const groupA=group(room);
 groupA.name='Iris · Nocturne';
 const chrome=paint('#847da0','#32274e','#ddd2f2','#fff2da');
 const ebony=paint('#332849','#120e23','#655582','#9475da');
 const ink=F('#151329'),pearl=F('#ffebdc'),lilac=F('#bc8aff'),piping=F('#beafd8');
 const sides=[-1,1];
 const rect=(m,x,y,z,w,h,d)=>box(groupA,m,[x,y,z],[w,h,d]);
 const plate=(m,x,y,z,w,h)=>panel3(groupA,m,x,y,z,w,h);
 const drum=(m,x,y,z,r,h,b=r)=>place(mesh(groupA,new T.CylinderGeometry(r,b,h,24),m),x,y,z);
 function glow(c){
  const m=textMat(128,128,(q,w,h)=>{
   const g=q.createRadialGradient(64,64,0,64,64,64);
   for(const [u,a] of [[0,'b5'],[.18,'75'],[.5,'28'],[1,'00']])g.addColorStop(u,c+a);
   q.fillStyle=g;q.fillRect(0,0,w,h)
  });
  m.blending=T.AdditiveBlending;m.side=T.DoubleSide;return m;
 }
 const violet=glow('#7622ff'),light=glow('#ffb869');
 // Tinted window. Keep the existing skyline visible through the glass.
 const glass=textMat(32,512,(q,w,h)=>{
   const g=q.createLinearGradient(0,0,0,h);
   g.addColorStop(0,'#171256a6');g.addColorStop(.56,'#442098c1');g.addColorStop(1,'#110e48a1');
   q.fillStyle=g;q.fillRect(0,0,w,h)
 });
 plate(glass,0,95,-304,854,308).renderOrder=-2;
 const arch=opaque(textMat(1584,836,(q,w,h)=>{
  q.scale(3,3);q.translate(264,0);
  q.fillStyle='#241c40';q.fillRect(-265,-1,530,280);
  function shape(v){
   q.beginPath();q.moveTo(-168-v,290);q.lineTo(-168-v,132);
   q.bezierCurveTo(-168-v,54-v,-87,27-v,0,27-v);
   q.bezierCurveTo(87,27-v,168+v,54-v,168+v,132);
   q.lineTo(168+v,290)
  }
  q.globalCompositeOperation='destination-out';shape(0);q.fill();q.globalCompositeOperation='source-over';
  q.strokeStyle='#8872ab';q.lineWidth=.85;
  for(const s of sides)for(let i=0;i<5;i++){
   q.beginPath();q.moveTo(s*(194+i*11),260);q.lineTo(s*(194+i*11),105-i*8);
   q.lineTo(s*(101+i*5),-15);q.stroke();
  }
  for(const [x,c,b] of [[2,'#e1cddf',2],[7,'#a091c6',1],[13,'#937bbe',1.8],[16,'#c798ef',.7]]){
   q.lineWidth=b;q.strokeStyle=c;shape(x);q.stroke()
  }
 }));
 arch.alphaTest=.5;
 plate(arch,0,97,-286,528,279);
 for(const s of sides){
  plate(violet,s*263,96,-237,188,340);
  for(const [x,y,a] of [[155,135,6],[133,162,4],[114,144,6]]){
   rect(piping,x*s,(203+y)/2,-278,.58,203-y,.65);
   const obj=rect(pearl,x*s,y,-278,a,a,1.3); obj.rotation.z=pi/4;
   plate(light,x*s,y,-276,5.1*a,5.1*a);
  }
 }
 // Diamond button tufting, lilac under-lighting and metallic table edge.
 const quilt=wallpaper(1536,432,(q,w,h)=>{
   const bg=q.createLinearGradient(0,0,0,h);
   bg.addColorStop(0,'#2b1539');bg.addColorStop(.24,'#572773');bg.addColorStop(1,'#371950');
   q.fillStyle=bg;q.fillRect(0,0,w,h);
   for(let j=0;j<=4;j++)for(let i=-1;i<=8;i++){
    q.save();q.translate((i+(j%2)*.5)*192,j*108);
    const diamond=new Path2D('M0 -108 L96 0 L0 108 L-96 0Z');
    q.lineWidth=5;q.strokeStyle='#221632';q.stroke(diamond);
    q.clip(diamond);
    let g=q.createRadialGradient(-12,-34,3,0,0,104);
    g.addColorStop(0,'#e975ff37');g.addColorStop(.6,'#ad55fb52');g.addColorStop(1,'#150c24a9');
    q.fillStyle=g;q.fill(diamond);
    q.strokeStyle='#af75d729';q.lineWidth=9;q.translate(0,8);q.stroke(diamond);
    q.restore()
   }
   for(let j=0;j<=4;j++)for(let i=-1;i<=8;i++){
    q.save();q.translate((i+(1-j%2)*.5)*192,j*108);
    q.shadowBlur=15;q.shadowColor='#170e25';
    q.fillStyle='#bd91dc';q.beginPath();q.arc(0,0,7,0,tau);q.fill();
    q.fillStyle='#f9deea';q.beginPath();q.arc(-2,-3,3,0,tau);q.fill();q.restore()
   }
 });
 rect(ink,0,-4,-260,300,101,47);
 plate(quilt,0,-3,-235.9,297,85);
 rect(chrome,0,-47,-235,300,2,2);
 for(const s of sides)rect(chrome,s*149,-3,-235,2,88,2);
 rect(ebony,0,46,-256,310,7,65);
 rect(piping,0,49.5,-256,309,1,65);
 rect(lilac,0,42,-229,304,1.3,1);
 plate(violet,0,35,-222,475,71);
 rect(chrome,0,-28,-220,301,3,3);
 for(const s of sides)rect(chrome,142*s,-28,-228,3,3,17);
 const covers=['#dcd0c1','#84475f','#cab1c4','#303252','#8467ad'].map(F);
 function stack(x,z,n){
   let y=50;
   for(let j=0;j<n;j++){
    const p=place(group(groupA),x+2*sin(j*9),y,z);
    p.rotation.y=sin(j*3.4+1)*.177;
    const w=30-1.6*j,h=3+j%3;
    box(p,covers[j],[0,h/2,0],[w,h,19]);
    box(p,pearl,[.1,h/2,-.13],[w+.2,h-.8,17.4]);
    for(const s of sides)box(p,j%2?pearl:ink,[s*(w*.5-2),h*.5,9.52],[.53,h-.61,.14]);
    box(p,j%2?pearl:ink,[0,h*.5,9.52],[w*.42,.63,.14]);
    y+=h
   }
 }
 stack(-69,-248,5);stack(12,-259,3);
 function candle(x,z,h){
   drum(chrome,x,51,z,7,2,8);
   drum(chrome,x,54,z,2,5,6);
   drum(chrome,x,56+h/2,z,1.1,h);
   oval(groupA,chrome,[x,56+h*.56,z],[3.3,4.7,3.3]);
   drum(chrome,x,58+h,z,6.1,5,2);
   drum(pearl,x,67+h,z,2.4,14);
   const flame=oval(groupA,pearl,[x,77+h,z],[1.45,3.1,1.37]);flame.rotation.z=-.135;
   plate(light,x,77+h,z+4,55,68);
 }
 for(const s of sides){
   candle(124*s,-258,s>0?32:21);candle(104*s,-248,s>0?13:29);

 }
 const fabric=wallpaper(512,512,q=>{
   q.fillStyle='#ddd0cf';q.fillRect(0,0,512,512);
   q.fillStyle='#18152a';
   const mark=new Path2D('M1 1 L2 1 L3 0 L3 1 L4 0 L4 1 L3 2 L3 3 L2 3 L1 4 L1 3 L0 4 L0 3 L1 2 Z');
   q.scale(8,8);
   for(let j=0;j<16;j++)for(let i=0;i<16;i++){
    q.save();q.translate(i*4,j*4);q.fill(mark);q.restore()
   }
 });
 function stool(x,z){
   pool(groupA,x,-54.4,z,86,66,.85);
   const p=place(group(groupA),x,-55,z);p.rotation.y=x/470;
   for(const a of sides)for(const b of sides)
    box(p,ebony,[a*22,12,b*15],[4,24,4]);
   box(p,ebony,[0,20,0],[53,3,37]);
   const cushion=box(p,fabric,[0,30,0],[57,17,42]);
   const g=new T.BoxGeometry(57,17,42,18,8,14),v=g.attributes.position;
   const hi=V(25.5,5.5,18),lo=hi.clone().negate();
   for(let i=0;i<v.count;i++){
    const a=V().fromBufferAttribute(v,i),b=a.clone().clamp(lo,hi);
    b.add(a.sub(b).setLength(3));v.setXYZ(i,b.x,b.y,b.z)
   }
   g.computeVertexNormals();cushion.geometry.dispose();cushion.geometry=g;
   box(p,ebony,[0,29,0],[57.5,1.25,42.5]);
 }
 for(const s of sides){
  stool(80*s,-190);
  plate(violet,212*s,-54.2,-79,170,317).rotation.x=-pi/2;
 }
 plate(violet,0,-54.1,113,390,133).rotation.x=-pi/2;
 rect(lilac,0,-39,99,281,1.5,2);
 plate(violet,0,-40,110,453,41);
 batchStatic(groupA);
 let active=true;
 function set(on){
  if(active===on)return;
  groupA.visible=active=on;
  for(const [object,original,replacement] of swaps)object.material=on?replacement:original;
 }
 set(false);
 return {set,obstacles:[[-155,155,-299,-218],[-112,-48,-217,-164],[48,112,-217,-164]]}
}

const leftLight=room.children.filter(o=>o.position.x===-220&&o.position.y>40&&o.position.z< -150);
for(const o of leftLight)o.userData.separateLight=true;

batchStatic(room);
function makeSalomeSuite(room){
 const swaps=[],registry=new Map();
 const tones={
  '#b77050':['#bf945c','#704139','#ffe8a6','#f1c170'],
  '#643246':['#725147','#332637','#b98056','#edbd94'],
  '#342442':['#203639','#192333','#506363','#619985'],
  '#b65469':['#3e7268','#213d49','#70a187','#b8edc3'],
  '#e79478':['#f5d09c','#b36c58','#ffedc8','#ffffed'],
  '#723958':['#2d514e','#183038','#477973','#7bb39e'],
  '#996086':['#9ebca8','#547475','#f2e7bd','#fff6c4']
 };
 const colors={'#ff9375':'#ffce87','#ffdc98':'#fff0c7','#20192f':'#152b30','#df9165':'#dbae6d'};
 function countryside(panorama,side){
  const m=textMat(panorama?2048:960,panorama?800:520,(q,w,h)=>{
   q.scale(w/1200,h/510);
   if(side<0){q.translate(1200,0);q.scale(-1,1)}
   let seed=8466;
   const rand=()=>((seed=seed*16807%2147483647)/2147483647);
   function grad(y,end,cols){
    const g=q.createLinearGradient(0,y,0,end);
    cols.forEach((v,i)=>g.addColorStop(i/(cols.length-1),v));return g
   }
   function oval(x,y,rx,ry,c,r=0){q.fillStyle=c;q.beginPath();q.ellipse(x,y,rx,ry,r,0,tau);q.fill()}
   function line(c,width,d){q.strokeStyle=c;q.lineWidth=width;q.stroke(new Path2D(d))}
   function fill(c,d){q.fillStyle=c;q.fill(new Path2D(d))}
   const sunX=panorama?796:432;
   q.fillStyle=grad(0,304,panorama?['#334b69','#8d8193','#e6a797','#ffd69c']:['#4d898b','#9db99b','#ffdd9c','#ffbe65']);
   q.fillRect(0,0,1200,510);
   if(panorama)for(let i=0;i<78;i++)oval(1200*rand(),144*rand(),.9,.9,'#ffe9cc9e');
   const glow=q.createRadialGradient(sunX,198,13,sunX,198,211);glow.addColorStop(0,'#ffd484aa');glow.addColorStop(1,'#ffd48400');
   oval(sunX,198,211,211,glow);
   oval(sunX,198,panorama?53:117,panorama?53:117,'#fff0ba');
   for(let i=0;i<17;i++){
    const x=1200*rand(),y=110+136*rand();
    oval(x,y,33+90*rand(),1+rand()*1.7,'#fff6d42e')
   }
   for(let i=0;i<6;i++){
    q.save();q.translate(518+27*i,162+12*sin(i));q.scale(.6+rand()*.45,.67);
    line('#634358',2,'M-12 -4 Q-4 -5 0 0 Q4 -7 11 -9');q.restore()
   }
   fill('#aa7e76','M0 204 Q309 305 611 254 T1200 219 L1200 510 H0Z');
   fill('#89696d','M0 228 Q460 210 718 278 Q946 308 1200 203 V510 H0Z');
   fill('#465f59','M0 285 Q180 245 406 279 T1200 248 V510 H0Z');
   for(let i=0;i<140;i++){
    const x=1210*rand(),h=9+rand()*42;
    oval(x,298-h*.37-13*cos(x*.014),8+rand()*17,h,'#405755',.085*rand());
   }
   fill(grad(290,505,['#ffe094','#d88949','#925136']),'M0 292 Q235 270 561 310 Q852 344 1200 276 V510 H0Z');
   fill('#db9348','M0 424 Q632 275 1200 304 V510 H0Z');
   fill('#aa623a','M0 346 Q331 321 786 487 Q900 497 1200 432 V510 H0Z');
   fill('#dd9652','M0 404 Q414 462 1200 345 V510 H0Z');
   for(let i=0;i<2500;i++){
    const x=rand()*1200,y=326+rand()*190;
    oval(x,y,rand()*4+.54,.47,i%2?'#fff0975f':'#923b2566',-.045)
   }
   for(const [x,y,r] of [[864,354,19],[925,362,14],[741,342,11],[243,374,24],[346,412,39],[1026,456,62]]){
    oval(x-r*.35,y,r*1.93,r*.24,'#7f453a94');
    q.fillStyle=grad(y-r*2,y,['#ffdc90','#dea553','#814331']);q.fillRect(x,y-2*r,1.28*r,2*r);
    oval(x+r*1.21,y-r,r*.55,r,'#975038');oval(x,y-r,.92*r,r,'#efb459');
    for(let i=0;i<6;i++)oval(x,y-r,r*(.83-.13*i),r*(.87-.13*i),i%2?'#f4bd6d':'#ce8648');
   }
   for(let i=0;i<230;i++){
    const x=rand()*1220,y=510-rand()**2*(10+100*Math.abs(x-600)/600),l=16+rand()*30;
    q.save();q.translate(x,y);q.rotate(.33+rand()*.45);
    const color=i%3?'#74432f':'#ffd886';
    line(color,1.15,'M0 4 L1 150');
    for(let j=0;j<7;j++)oval(1.7*(j%2?1:-1),j*3.1,1.77,4.7,color,j%2?.42:-.42);
    q.restore()
   }
  });
  m.transparent=false;m.depthWrite=true;return m
 }
 let mural=0;
 function substitute(m){
  if(m.isShaderMaterial&&m.uniforms.base){
   const tone=tones['#'+m.uniforms.base.value.clone().convertSRGBToLinear().getHexString()];
   return tone?paint(...tone):m
  }
  if(!m.map){
   const c=m.color&&colors['#'+m.color.getHexString()];
   return c?flat(c):m
  }
  const canvas=m.map.image,w=canvas.width,h=canvas.height;
  if(w===960&&h===520)return countryside(false,mural++?1:-1);
  if(w<=128||m.blending===T.AdditiveBlending)return m;
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d');
  ctx.filter=w===512&&h===1024?'hue-rotate(171deg) saturate(62%)':'hue-rotate(107deg) saturate(40%)';
  ctx.drawImage(canvas,0,0);
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  const alt=m.clone();alt.map=texture;return alt
 }
 room.traverse(o=>{
  if(!o.isMesh||!o.material||Array.isArray(o.material))return;
  const m=o.material;
  if(!registry.has(m))registry.set(m,substitute(m));
  if(registry.get(m)!==m)swaps.push([o,m,registry.get(m)])
 });
 const art=group(room);
 art.name='Salome · Zlatá hodina';
 panel3(art,countryside(true,1),0,99,-307,829,327);
 const clay=paint('#dd935c','#894834','#ffd390','#f1aa7a'),trim=paint('#e9c57e','#aa7443','#fff0af');
 const bark=paint('#896248','#52343a','#bd9061');
 const foliage=['#466640','#588051','#779449','#8c9d51'].map(c=>paint(c,'#203c38','#cee084','#9bc985'));
 const pot=(m,x,y,z,t,b,h)=>place(mesh(art,new T.CylinderGeometry(t,b,h,30),m),x,y,z);
 const x=-316,z=-213;
 pot(clay,x,-32,z,28,20,45);pot(trim,x,-12,z,28.4,28.4,5);pot(bark,x,-9,z,25,25,2);
 strand(art,bark,[[x,-10,z],[x+5,36,z],[x-8,87,z],[x+3,137,z]],[5.2,3.8,2.1,.4]);
 for(let i=0;i<14;i++){
  const a=i*2.39,y=47+6.6*i,r=53-i*1.37,dx=r*sin(a),dz=r*cos(a);
  strand(art,bark,[[x-3,y-20,z],[x+dx*.6,y+1,z+dz*.6],[x+dx,y+9,z+dz]],[1.56,1,.23]);
  for(let j=0;j<7;j++){
   const k=j*.83+a;
   oval(art,foliage[(i+j)%4],[x+dx+10*sin(k),y+9+4*sin(3*k),z+dz+11*cos(k)],[5.8,1.48,14.57],[.21+.53*sin(k*7),k,.14]);
  }
 }
 const vase=paint('#668982','#30494d','#cce6bf','#bddbb9');
 oval(art,vase,[217,7,-191],[11.3,12,10.8]);pot(vase,217,18,-191,5,4,8);
 for(let i=0;i<10;i++){
  const u=(i-4.5)/4.5,y=42+7*sin(17*i),x=217+17*u;
  strand(art,trim,[[217,18,-191],[217+9*u,33,-191],[x,y,-190]],[.16,.19,.15],5);
  oval(art,trim,[x,y,-190],[1.15,5.7,1.2],[0,0,-.55*u])
 }
 batchStatic(art);art.visible=false;
 let active=false;
 return {set(on){
  if(active===on)return;
  art.visible=active=on;
  for(const [o,natural,alt] of swaps)o.material=on?alt:natural
 },obstacles:[[-345,-287,-244,-184]]}
}

const ksSuite=suite===2?makeSalomeSuite(room):null;
ksSuite?.set(true);
const irisSuite=suite===1?makeIrisSuite(room):null;
irisSuite?.set(true);
// Original framed print, drawn at texture resolution so that it reads up close.
function makeCollection(room){
 const items=group(room),cream='#ffebb7',rose='#ffb1d6';
 const print=textMat(960,1360,(q,w,h)=>{
  const wash=q.createRadialGradient(440,730,40,486,658,759);
  for(const [k,c] of [[0,'#ffbfa2'],[.27,'#eb7993'],[.53,'#754271'],[.81,'#271b43'],[1,'#110e23']])wash.addColorStop(k,c);
  q.fillStyle=wash;q.fillRect(0,0,w,h);
  const el=(x,y,r,d,c,rot=0)=>{q.beginPath();q.ellipse(x,y,r,d,rot,0,tau);q.fillStyle=c;q.fill()};
  const path=(p,c,s,l)=>{const a=new Path2D(p);if(c){q.fillStyle=c;q.fill(a)}if(s){q.strokeStyle=s;q.lineWidth=l;q.stroke(a)}};
  let seed=81253;const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  for(let i=0;i<740;i++){
   const x=rand()*w,y=rand()*h,r=rand()**3*3+.4;el(x,y,r,r,'#fff5b87d')
  }
  for(const r of [20,30]){q.strokeStyle='#ffcf99';q.lineWidth=r===20?4:1.75;q.strokeRect(r,r,w-2*r,h-2*r)}
  q.save();q.translate(480,718);
  for(const r of [270,289,310]){q.beginPath();q.ellipse(0,0,r,r*1.24,0,0,tau);q.strokeStyle='#ffc291ac';q.lineWidth=3;q.stroke()}
  el(0,0,237,304,'#301639');el(0,-29,198,235,'#965181');el(0,-77,176,181,'#ffc397');
  for(const k of [-1,1]){
   q.save();q.scale(k,1);
   for(let j=0;j<12;j++){
    const a=pi*.05+j*.219;
    q.save();q.translate(368*sin(a),446*cos(a));q.rotate(-a*.7);
    el(0,0,24,71,'#344142',-.44);el(17,11,16,56,'#65857a',-.74);
    q.restore()
   }
   for(const [x,y,r] of [[293,-358,1],[354,184,1.3],[133,334,.84],[366,-188,.68],[302,367,.7],[350,-288,.46]]){
    q.save();q.translate(x,y);q.scale(r,r);
    for(let i=0;i<7;i++){q.rotate(tau/7);el(0,-30,18,40,i%2?rose:'#ee86a2')}
    el(0,0,18,18,'#992c64');el(0,-4,10,10,cream);q.restore()
   }
   // Paired luna moth wings with a fine metallic contour and eyespots.
   path('M7 -54 Q133 -202 344 -185 C290 -95 366 -35 173 9 C279 128 153 126 116 296 Q65 72 8 44Z','#281735','#fee4a4',6);
   path('M20 -25 Q173 -167 312 -167 Q265 -29 128 -8Z','#aa5382',rose,5);
   path('M32 -27 Q111 -101 246 -135 Q199 -29 115 -18Z','#714475','#e6a48b',3);
   path('M26 7 Q190 -2 193 62 Q140 91 108 163 Q82 71 26 7Z','#bf5d7b','#fbc796',4);
   for(let i=0;i<4;i++){
    el(237+i*18,-39-i*18,7,10,cream,.52);
    el(116-i*8,171-i*26,4,8,cream,.25);
   }
   for(const [x,y] of [[175,-92],[127,48]]){
    el(x,y,39,26,cream,-.36);el(x,y,26,26,'#52253b');el(x,y,17,17,'#171530');el(x-5,y-7,5,5,'#fff4cd')
   }
   path('M5 -57 Q20 -120 75 -140 Q103 -145 93 -118',null,'#3c233c',6);
   el(91,-116,6,6,'#251935');
   q.restore();
  }
  el(0,14,24,91,'#25152e');el(0,-54,28,30,'#401f37');el(-2,-55,19,15,'#ff94a0');el(-2,-55,9,10,'#311837');
  for(let i=0;i<6;i++)el(0,6+14*i,19-i*2.6,3,'#f9cc9d');
  q.restore();
  q.textAlign='center';q.textBaseline='middle';
  q.shadowColor='#220b26';q.shadowBlur=15;
  q.fillStyle=cream;q.font='bold 126px Georgia, serif';q.fillText('MAISON',w/2,135,790);
  q.font='bold 126px Georgia, serif';q.fillText('SÉLÈNE',w/2,253,824);
  q.fillStyle='#ffb1cd';q.font='italic bold 136px Georgia,serif';q.fillText('LIÈGE',480,1226,743);
  q.shadowBlur=0;for(let i=0;i<10000;i++){q.fillStyle=i%2?'#ffde9012':'#22102919';q.fillRect(rand()*w,rand()*h,2.4,2.4)}
 });
 print.transparent=false;print.depthWrite=true;
 const border=paint('#dbac87','#66375c','#fae5c4'),pink=paint('#ef5488','#941e59','#ffbfd2','#ffead9');
 const white=paint('#fff2ee','#bd89b4','#fffafa','#ffe1ec'),pink2=paint('#f690bb','#a0417e','#ffd5e4');
 const midnight=paint('#231d37','#0f0c20','#413a53','#73729f');
 const wood=flat('#1c162b');
 const frame=place(group(items),-212,110,-248);
 box(frame,wood,[0,0,0],[112,156,6]);box(frame,border,[0,0,3.3],[110,154,2]);box(frame,wood,[0,0,4.4],[107,151,1]);
 panel3(frame,print,0,0,5.1,104,147.33);
 function bow(parent,x,y,z,scale,rot=0){
  const knot=place(group(parent),x,y,z);knot.scale.setScalar(scale);knot.rotation.z=rot;
  for(const s of [-1,1]){
   oval(knot,pink,[s*4,.3,0],[4.4,3.4,1.72],[0,0,s*.14]);
   oval(knot,pink2,[s*3.47,.15,1.41],[2.5,.87,.61],[0,0,s*.16]);
   oval(knot,pink,[s*2.4,-3.15,-.82],[1.68,3.89,.79],[0,0,s*.48])
  }
  oval(knot,pink,[0,0,1.43],[2.12,2.69,1.49]);oval(knot,white,[-.3,.16,2.71],[.8,.93,.58]);
 }
 const toy=place(group(items),-224,-2,-193);toy.rotation.y=.27;
 const black=flat('#171123');
 // Velvet mascot on a candy-pink cushion, based on the room's black cat.
 oval(toy,pink2,[0,1.5,0],[24,4.75,16]);
 oval(toy,white,[0,3,0],[23,3.87,15.7]);
 oval(toy,midnight,[0,14,0],[10,10,8]);
 oval(toy,white,[0,12,6.65],[6,6.5,1.9]);
 oval(toy,midnight,[0,30,0],[14.5,12.88,11]);
 for(let s of [-1,1]){
  const ear=place(mesh(toy,new T.ConeGeometry(5.5,11,24),midnight),10*s,40,0);
  ear.rotation.z=-s*.32;
  oval(toy,pink2,[9.8*s,39.7,2.95],[2.55,3.5,1.93],[0,0,-s*.28]);
  oval(toy,midnight,[s*8.6,8.5,5.9],[4.9,5.25,4.35]);
  oval(toy,pink2,[s*8.6,8.2,10.22],[2.2,1.8,.55]);
  oval(toy,midnight,[11*s,16,1.2],[3.6,6,3.54],[0,0,s*.43]);
  oval(toy,rosePlush(),[s*5.7,30.3,9.95],[2.45,3.31,1.17]);
  oval(toy,black,[s*5.65,30.6,10.46],[1.55,2.63,1.1]);
  oval(toy,white,[s*5.64-.5,31.61,11.38],[.65,.71,.45]);
  oval(toy,pink2,[s*8.1,27.5,8.84],[2.37,1.02,.58],[0,s*.42,0]);
  strand(toy,white,[[0,28,11.07],[s*1.12,26.86,10.95],[s*2.23,27.41,10.74]],[.16,.22,.11]);
 }
 function rosePlush(){return flat('#ffcc81')}
 oval(toy,pink2,[0,28.49,11.27],[1.38,.95,.46]);
 bow(toy,0,19.65,8.8,.89,-.06);
 const mug=place(group(items),-194,-3.22,-184);
 const round=(m,r,h,y)=>place(mesh(mug,new T.CylinderGeometry(r,r,h,40),m),0,y,0);
 round(white,5.8,11,5.5);round(pink,5.9,1,1);round(pink2,6,1,11.1);round(wood,5.06,.1,11.7);
 place(mesh(mug,new T.TorusGeometry(3.88,1.15,10,30),white),5.6,6.2,0);
 oval(mug,pink,[0,5,5.89],[1.97,1.41,.4]);
 for(const x of [-2,0,2])oval(mug,pink,[x,7.36-Math.abs(x)*.37,5.8-Math.abs(x)*.15],[.67,.85,.39]);
 const pillow=place(group(items),-363,12,120);pillow.rotation.y=1.38;pillow.rotation.x=-.19;
 oval(pillow,white,[0,0,0],[22,17,7.5]);
 for(let i=-1.5;i<2;i++){
  const y=18-2.8*i*i;
  oval(pillow,white,[11*i,y,-.55],[7.28,10,7],[0,0,-i*.21]);
  oval(pillow,pink2,[11*i,y,5.3],[4.26,5.33,2.1],[0,0,-i*.21])
 }
 oval(pillow,pink2,[0,-3,6.4],[10,7.7,2.9]);bow(pillow,17,-8,7.6,1.19,.25);
 items.visible=false;return items;
}

function makeOchmi(room){
 const perch=place(group(room),70,50,-247);
 perch.name='Ochmí';
 const wool=paint('#211f31','#090918','#3d3753','#7772a5'),
 faceFur=paint('#161426','#080815','#302a45','#847ab0'),
 tips=paint('#36304c','#131222','#565174','#9991c9'),
 inner=paint('#a06c8d','#462b51','#d099ae','#d89eac'),
 tint=paint('#6f2e65','#361639','#b45691','#fd95bb'),
 goldCat=paint('#dcaa5d','#8b4462','#fff7ad','#fff6db'),
 pupil=flat('#080810'),shine=flat('#fffbdf'),green=flat('#599e44');
 const lime=new T.ShaderMaterial({
  vertexShader:`varying vec2 iris; void main(){iris=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 iris;void main(){
    vec2 p=iris+vec2(.0,-.17);
    float r=length(p),a=atan(p.y,p.x);
    float fib=.055*sin(a*37.+r*5.)+.034*cos(a*79.-r*2.)+.027*sin(a*142.);
    vec3 yellow=vec3(1.,.865,.19);
    vec3 leaf=vec3(.69,.86,.21);
    vec3 edge=vec3(.215,.47,.12);
    vec3 c=mix(yellow,leaf,smoothstep(.22,.75,r+fib));
    c=mix(c,edge,smoothstep(.74,1.16,r+.22*p.y));
    c+=vec3(.078,.082,.041)*smoothstep(.0,.8,-p.y)+fib;
    gl_FragColor=vec4(c,1.);
  }`
 });
 const ball=(p,m,x,y,z,w,h,d,a=0)=>oval(p,m,[x,y,z],[w,h,d],[0,0,a]);
 const cord=(p,m,pts,r=.12)=>strand(p,m,pts,Array.isArray(r)?r:pts.map(()=>r),6);
 // A plush oval bed, with a little brass nameplate on the console lip.
 ball(perch,tint,0,2,0,23,4,20);
 const trim=mesh(perch,new T.TorusGeometry(22.9,.45,8,64),goldCat);trim.position.y=2;trim.rotation.x=pi/2;trim.scale.y=.87;
 box(perch,faceFur,[0,-3.3,22.9],[16,5.3,2.1]);
 const label=textMat(720,202,(q,w,h)=>{
   q.fillStyle='#ffda91';q.beginPath();q.roundRect(0,0,w,h,68);q.fill();
   q.fillStyle='#291632';q.beginPath();q.roundRect(8,8,w-16,h-16,59);q.fill();
   q.fillStyle='#ffe9b5';q.font='italic bold 158px Georgia, serif';q.textAlign='center';q.textBaseline='middle';
   q.fillText('Ochmí',w/2,115);
   for(const x of [51,w-51]){q.beginPath();q.arc(x,101,12,0,tau);q.fill()}
 });
 label.alphaTest=.5;label.transparent=false;label.depthWrite=true;
 panel3(perch,label,0,-4,24,52,14.58);
 const cat=place(group(perch),0,5,0);
 cat.rotation.y=-.23;
 const body=group(cat),skull=place(group(cat),0,33,4);
 ball(body,wool,0,14,-1,10.4,14,10.8);
 const chestCat=ball(body,faceFur,0,21,3,8.3,12.7,7.6);chestCat.rotation.x=.18;
 ball(body,wool,0,23,8,6.6,6.4,3);
 const collar=mesh(body,new T.TorusGeometry(7.56,1.14,10,40),tint);collar.rotation.x=pi/2;collar.position.set(0,25.9,3.8);
 ball(body,goldCat,0,24,12,1.57,1.61,1.61);
 cord(body,pupil,[[-1.42,24,12.65],[0,23.81,13.63],[1.42,24,12.65]],.1);
 ball(body,pupil,0,23.32,13.47,.31,.36,.25);
 // The ears taper at the tips with a recessed inner plane and fur tufts.
 const eyes=[],ears=[];
 ball(skull,faceFur,0,1.6,0,10.2,8.7,8.6);
 ball(skull,faceFur,0,-1.2,1.3,9.87,6.64,7.73);
 for(const s of [-1,1]){
  ball(body,wool,7.1*s,8,-2.33,6.15,10.5,8.3,-.25*s);
  ball(body,faceFur,7.45*s,2.1,2.7,5.74,2.5,5.2);
  ball(body,wool,s*3.4,10.45,7.2,2.88,10.78,3.16,s*.03);
  ball(body,wool,s*3.6,1.51,9,3.41,2.47,4.52);
  for(const off of [-1,1])cord(body,faceFur,[[s*3.6+off,1.3,13.46],[s*3.6+off,2.82,12.66],[s*3.6+off,3.35,11.07]],[.17,.145,.02]);
  const ear=place(group(skull),s*6,5,-.4);ears.push(ear);
  for(const inside of [false,true]){
   const g=surface(16,16,(u,v)=>{
    const x=(v-.5)*2,w=(inside?3.22:5)*(1-u)**.9;
    const z=(inside?1.22 : .12)+(3.82-3.02*u)*(1-.42*x*x);
    return [s*(4.59*u+w*x),u*(inside?7.63:10.4)+.42*x*x,z]
   });
   const mat=inside?inner:wool;mat.side=T.DoubleSide;
   mesh(ear,g,mat)
  }
  cord(ear,wool,[[0,0,0],[1.2*s,3.18,.4],[3.3*s,7.6,.4],[4.75*s,10.47,.57]],[4.7,3.52,1.7,.32]);
  cord(ear,tips,[[4.41*s,.4,2.1],[4.5*s,4.15,2.9],[4.73*s,10.37,.67]],[.8,.53,.06]);
  for(let k=0;k<3;k++){
   cord(ear,tips,[[3.64*s,.88+k*.68,3],[2.5*s,2.46+k*.8,4.3],[(.2+k*.3)*s,4+k*.68,4.31]],[.81,.68,.01]);
   cord(skull,wool,[[5.32*s,-1.6-k,3],[8*s,-1.2-k*1.35,2.88],[(11.44-.69*k)*s,-.26-k*1.79,1.53]],[1.85,1.17,.025])
  }
  const eye=place(group(skull),4.15*s,1.22,7.38);eye.rotation.y=.35*s;eye.rotation.z=.174*s;eyes.push(eye);
  ball(eye,pupil,0,.1,0,3.31,2.54,1.18);
  ball(eye,green,0,-.08,.24,2.96,2.16,1.23);
  ball(eye,lime,0,-.36,.41,2.78,1.83,1.17);
  ball(eye,pupil,-.16*s,0,1.13,1.3,2.08,.67);
  ball(eye,shine,-.86,1.04,1.74,.53,.47,.21);
  ball(eye,shine,.95,-.84,1.49,.22,.21,.17);
  ball(skull,wool,s*1.7,-2.31,7.11,2.51,1.98,2.15);
  for(let k=0;k<3;k++){
   const h=-1.52-k*.72;
   cord(skull,tips,[[s*2.7,h,9.02],[s*7,h+1.11-k*.76,9.73],[s*14.8,h+1.76-k*1.69,8.37]],[.09,.064,.01])
  }
  cord(skull,pupil,[[0,-2.34,9.28],[s*1.19,-3.14,9.26],[s*2.4,-2.91,9.07]],[.125,.17,.025])
 }
 ball(skull,inner,0,-1.62,9.05,1.23,.76,.61);
 ball(skull,inner,0,-2.04,9.17,.66,.68,.36);
 const tail=group(cat);
 cord(tail,wool,[[-4,6,-6],[-9,5,-7],[-12,5,-6]],[3.1,2.9,2.75]);
 const tip=place(group(tail),-12,5,-6);
 cord(tip,wool,[[0,0,0],[-5.7,-2,5],[-5,-2,13],[-3.5,-2,17],[2,-1.8,20],[6,-1.5,21]],[2.71,2.82,2.88,3.05,2.9,2.39],14);
 ball(tip,wool,6,-1.5,21,2.4,2.41,2.45);
 perch.visible=false;
 return {
  obstacles:[],
  set(on){perch.visible=on},
  update(t){
   if(!perch.visible)return;
   const a=sin(2.36*t),blink=Math.max(0,1-Math.abs((t+1.41)%5.63-3.54)/.172);
   body.scale.y=1+.009*a;skull.position.y=33+.3*a;
   skull.rotation.set(.044+.06*sin(t*1.23),.18+.32*sin(t*.71),-.06+.072*sin(t*.54),'YXZ');
   for(const eye of eyes)eye.scale.y=1-.96*blink;
   ears[1].rotation.z=.22*Math.pow(Math.max(0,cos(1.13*t)),19);
   tip.rotation.y=-.065+.145*sin(1.68*t);tip.rotation.x=-.09*(1+sin(1.68*t));
  }
 }
}

if (suite===1) {
 makeCollection(room).visible=true;
 for (const o of leftLight) o.position.x=-319;
}
const ochmi=suite===1?makeOchmi(room):null;
ochmi?.set(true);

return {blocks:[...inside.obstacles,...(ksSuite?.obstacles??irisSuite?.obstacles??[])],ochmi};
}
