import * as T from 'three';
const pi=Math.PI,tau=2*pi,sin=Math.sin,cos=Math.cos;
const V=(...a)=>new T.Vector3(...a);

// Standing actors and their articulated clothing. The bed pose uses the
// same skeleton and the same continuous skin as the walking pose.
export function dressActors({group,paint,embroidery,surface,mesh,strand,sm,oval,sphere,interval,lerp,
  flat,box,clamp,scene,gold,ink,him,isIris,isSalome,story,style}){

// Named groups keep every layer attached to the original articulated skeleton.
function makeIrisCostume(root,rig){
 const suit=group(root),skirt=group(root),straps=group(root),neck=group(root);
 const black=paint('#201d30','#0d0a19','#403951','#887cba');
 const inky=paint('#141320','#090812','#2d273b','#615989');
 const satin=paint('#29243b','#110e1e','#574a6a','#8e7eca');
 const leather=paint('#191624','#0d0b14','#423d54','#807593');
 const pearl=paint('#fffbef','#8978a2','#ffffff','#fffbe7');
 const silver=paint('#c5b6d2','#504267','#fffdeb','#bbb2ee');
 const cream=paint('#f5eddf','#85728c','#fffaed','#ffffff');
 const trim=paint('#4e4256','#211c30','#776380','#968bb7');
 for(const m of [black,inky,satin,leather,pearl,silver,cream,trim]){
  m.fragmentShader=m.fragmentShader.replace('normalize(n),V=', 'normalize(n)*(gl_FrontFacing?1.:-1.),V=');
 }
 // Existing embroidered roses, mapped by arclength onto scalloped trim.
 function fabric(base,color){
  const m=base.clone();m.uniforms.needle={value:embroidery};
  m.vertexShader='varying vec2 roses;'+m.vertexShader.replace('main(){','main(){roses=uv;');
  m.fragmentShader='varying vec2 roses;uniform sampler2D needle;'+m.fragmentShader.replace('gl_FragColor=vec4(c,1.);',
    'vec4 rose=texture2D(needle,roses);if(rose.a<.32)discard;c*=mix('+color+',1.19,rose.r);gl_FragColor=vec4(c,1.);');
  return m;
 }
 const floral=fabric(satin,'0.34'),lace=fabric(cream,'0.32');
 function sheet(p,m,n,k,fn,tex=null){
  m.side=T.DoubleSide;
  const g=surface(n,k,fn);
  if(tex){
   const attrs=[];for(let i=0;i<=n;i++)for(let j=0;j<=k;j++)attrs.push(...tex(i/n,j/k));
   g.setAttribute('uv',new T.Float32BufferAttribute(attrs,2));
  }
  return mesh(p,g,m);
 }
 function wire(p,m,points,r=.14){
  return strand(p,m,points,points.map(()=>r),6)
 }
 function curve(rows){
  const path=new T.CatmullRomCurve3(rows.map(([y,w,d])=>V(w,y,d)),false,'catmullrom');
  return u=>path.getPoint(u);
 }
 function ring(p,m,height,w,d,z,r){
  const hoop=mesh(p,new T.TorusGeometry(w,r,7,48),m);hoop.position.set(0,height,z);hoop.rotation.x=pi/2;hoop.scale.y=d/w;
 }
 // Three front and two back panels, bounded by raised boning and eyelets.
 const bodice=curve([[10,14.4,10.8],[14,12.6,9.3],[18,11.8,8.7],[23,12.3,9.7],[28,13.4,10.8],[32,14.8,11.7],[35.8,15.95,12.8],[41,16.51,13],[44.3,16.01,12.88]]);
 function corset(u,a,off=0){
  const p=bodice(u);return [(p.x+off)*sin(a),p.y,(p.z+off)*cos(a)+.21+.52*sm((u-.46)*4)];
 }
 sheet(suit,inky,36,80,(u,v)=>corset(u,tau*v));
 for(const side of [-1,1]){
  for(const [a,w] of [[.422,.077],[1.007,.054],[2.758,.075]]){
   sheet(suit,lace,36,6,(u,v)=>corset(.681*u,side*(a+(2*v-1)*w),.16),(u,v)=>[u*4,v]);
  }
  for(const a of [.32,.528,.93,1.1,1.51,2.1,2.61]){
   wire(suit,satin,Array.from({length:10},(_,i)=>corset(.74*i/9,side*a,.27)),.29);
  }
 }
 for(const [center,r] of [[0,.277],[-.728,.166],[.728,.166],[pi,.276]]){
  for(const s of [-1,1]){
   for(let j=0;j<=3;j++){
    const u=.073+j*.192,a=center+r*s;
    oval(suit,silver,corset(u,a,.3),[.28,.26,.23]);
    if(j===3)continue;
    wire(suit,cream,Array.from({length:6},(_,i)=>corset(u+i*.0384,center+s*r*(1-i*.4),.39+.074*s)),.178)
   }
  }
 }
 // Fitted bust and narrow satin shoulder straps.
 for(const s of [-1,1]){
  const cup=(u,v,offset=0)=>{
   const a=tau*v,ang=-pi*.5+u*(1.93+.18*sin(a)*s+.023*cos(a*14));
   return [s*7.11+(8.43+offset)*sin(a)*cos(ang),41.55+(9.36+offset)*sin(ang),10+(8.45+offset)*cos(a)*cos(ang)]
  };
  sheet(suit,black,20,68,(u,v)=>cup(u,v));
  sheet(suit,floral,8,90,(u,v)=>cup(.886+.165*u,v,.18),(u,v)=>[8*v,u]);
  wire(suit,satin,Array.from({length:32},(_,i)=>cup(.91,i/31,.22)),.16);
  const pts=[[11.95,43,15.78],[12.68,49,10.44],[12.94,53.42,5.6],[12.86,54.64,-.74],[12.38,52.51,-7],[11.3,44,-10.77],[10,38,-10.8]];
  const path=new T.CatmullRomCurve3(pts.map(([x,y,z])=>V(s*x,y,z)));
  sheet(straps,inky,27,6,(u,v)=>path.getPoint(u).add(V((v-.5)*2.65,.18*sin(v*pi),0)).toArray());
  for(const e of [-1,1])wire(straps,satin,pts.map(([x,y,z])=>[x*s+e*1.12,y,z]),.16);
 }
 function bow(parent,y,z,w,material){
  const b=group(parent);b.position.set(0,y,z);b.scale.setScalar(w);
  for(const s of [-1,1]){
   sheet(b,material,12,16,(u,v)=>[s*(u*4.04+.24+.14*cos(tau*v)),u*.98+(.47+1.04*u)*cos(tau*v),1.2*u+sin(tau*v)*(.19+.62*u)+.56*sin(u*pi)]);
   sheet(b,material,14,7,(u,v)=>[s*(.33+u*2.7+.35*sin(pi*u)+2.01*(v-.5)),-u*(5.32+.94*(v-.5)),u*1.17+.28*sin(pi*v)+.25*sin(u*tau)]);
  }
  oval(b,material,[0,0,.32],[.98,1.09,.92]);
  oval(b,pearl,[0,0,1.11],[.56,.55,.49]);
 }
 bow(suit,44.38,16.55,.97,cream);
 // Overlapping ruffles, pleats and a gathered underskirt. Hem scallops stay
 // aligned with their outer embroidery as the whole skirt sways with the hips.
 const layers=[[12.7,-5,14.1,24.55],[4,-12.1,17.92,27.28],[-5.65,-19,20.23,29.43],[-12,-25.5,22.94,30.68]];
 layers.forEach(([top,bottom,from,to],tier)=>{
  const panel=(u,v,off=0)=>{
   const a=v*tau,k=.7*tier+.33*sin(5*a)+.46*u;
   const wave=sin(a*16+k)*.079+.026*sin(a*32+2*k)+.017*cos(a*46-.55*u);
   const r=from+(to-from)*Math.pow(u,.74)+wave*(.17+.83*u)*to+off+1.02*Math.pow(u,6)*sin(35*a+.33*tier);
   const h=top+(bottom-top)*u+u*u*(.7*sin(a*16+k)+.47*cos(6*a)+1.2*sin(3*a+.76*tier)+1.27*cos(a));
   return [r*sin(a),h,r*(.75+.115*u)*cos(a)-1.04*u]
  };
  sheet(skirt,tier%2?inky:black,14,160,(u,v)=>panel(1-u,v));
  sheet(skirt,floral,7,192,(u,v)=>panel(1.042-.345*u,v,.445),(u,v)=>[(21+tier*2)*v,1-u]);
  sheet(skirt,satin,2,160,(u,v)=>panel(.777-.036*u,v,.56));
 });
 ring(skirt,satin,11.99,14.41,10.6,0,1.01);ring(skirt,cream,12.6,14.86,11.2,0,.174);
 bow(skirt,11.62,11.85,.86,satin);
 for(const s of [-1,1]){
  wire(skirt,cream,[[0,11.46,12],[4*s,12.5,11.4],[6*s,11.34,12.33],[2*s,10,13.3],[0,11.4,12.8]],.16);
  wire(skirt,cream,[[0,11.46,13],[s,8.4,14.35],[4*s,5.4,15.9],[7*s,1.44,16.5]],.14);
 }
 // Pearl necklace and two rows on each cuff.
 const chain=new T.CatmullRomCurve3([[-6,56.9,-.91],[-6.94,54.1,8.52],[-4.5,52.41,10.24],[0,50.14,11.25],[4.5,52.41,10.24],[6.94,54.1,8.52],[6,56.9,-.91]].map(a=>V(...a)));
 for(let j=0;j<=39;j++)oval(neck,pearl,chain.getPointAt(j/39).toArray(),[.425,.425,.425]);
 oval(neck,silver,[0,49.8,11.41],[1.11,1.24,.52]);oval(neck,pearl,[0,49.91,11.86],[.63,.8,.44]);
 const shoes=rig.limbs.map(bone=>{
  const cuff=group(root),calf=group(root),boot=group(root);
  for(let j=0;j<16;j++)for(const ring of [-1,1]){
   const a=tau*(j+.21*ring)/16;
   oval(cuff,ring===1?pearl:silver,[3.97*sin(a),3.97*cos(a),.78*ring],[.81,.81,.81])
  }
  const leatherCut=curve([[0,5.4,5.45],[6,5.73,5.95],[12,5.08,5.78],[19,5.84,6.35],[26,6.64,7.43],[33,6.63,7.41],[38,6.37,7.12]]);
  function shaft(u,a,extra=0){
   const p=leatherCut(u),r=extra+.17*sin(a*3+u*57)*sin(4.5*u);
   return [(p.x+r)*sin(a),p.y,(p.z+r)*cos(a)-1.06*u]
  }
  sheet(calf,leather,32,36,(u,v)=>shaft(u,tau*v));
  sheet(calf,floral,9,48,(u,v)=>shaft(.913+.12*u,v*tau,.23),(u,v)=>[v*6,u]);
  for(const s of [-1,1]){
   wire(calf,satin,Array.from({length:8},(_,j)=>shaft(j/7,s*.44,.2)),.32);
   for(let j=0;j<8;j++){
    const u=.09+.11*j;
    oval(calf,trim,shaft(u,s*.385,.29),[.43,.43,.42]);
    wire(calf,trim,[shaft(u,s*.38,.44),shaft(u+.055,0,.49+s*.13),shaft(u+.11,-s*.38,.44)],.232)
   }
  }
  for(let i=0;i<3;i++)ring(calf,inky,31+i*2.32,6.94,7.74,-.88,.59);
  const sole=curve([[-6.7,5.82,13.4],[-6.34,6.51,14.02],[-3.14,6.6,14.08],[-2.64,6.45,13.63],[-2.1,5.98,13.43]]);
  sheet(boot,inky,10,48,(u,v)=>{const a=tau*v,p=sole(u);return [p.x*sin(a),p.y,7+p.z*cos(a)]});
  oval(boot,inky,[0,-6.59,7],[5.91,.16,13.55]);
  ring(boot,trim,-2.61,6.39,13.72,7,.186);
  oval(boot,leather,[0,-2.12,8.15],[6.29,4.52,12.34],[-.087,0,0]);
  oval(boot,leather,[0,-.53,2.01],[5.63,5.53,8.19]);
  return {cuff,calf,boot,bone}
 });
 // Batch ornaments by material once, preserving each moving part's local frame.
 const beadGeo=new T.SphereGeometry(1,11,8);
 function merge(part){
  const byMat=new Map();
  part.updateWorldMatrix(true,true);
  const local=part.matrixWorld.clone().invert();
  part.traverse(o=>{if(o.isMesh){if(!byMat.has(o.material))byMat.set(o.material,[]);byMat.get(o.material).push(o)}});
  for(const [m,meshes] of byMat){
   if(meshes.length<2)continue;
   const ps=[],ns=[],uv=[],faces=[],g=new T.BufferGeometry();
   for(const o of meshes){
    const geometry=o.geometry===sphere?beadGeo:o.geometry;
    const c=geometry.clone().applyMatrix4(local.clone().multiply(o.matrixWorld));
    const start=ps.length/3;
    for(const i of c.index.array)faces.push(i+start);
    for(const v of c.attributes.position.array)ps.push(v);
    for(const v of c.attributes.normal.array)ns.push(v);
    if(m===lace||m===floral)for(const v of c.attributes.uv.array)uv.push(v);
    o.removeFromParent();c.dispose();
   }
   g.setIndex(faces);g.setAttribute('position',new T.Float32BufferAttribute(ps,3));g.setAttribute('normal',new T.Float32BufferAttribute(ns,3));
   if(uv.length)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
   mesh(part,g,m)
  }
 }
 for(const part of root.children)merge(part);
 const up=V(0,1,0),delta=V();
 return ({t,walk,stride,strip,hip,py,slide,drop,free,sway,arch,rot,lift})=>{
  const peel=interval(strip,.105,.69),fall=interval(strip,.43,.935),shrink=interval(strip,.72,.95);
  const off=interval(strip,.01,.27);
  suit.visible=skirt.visible=strip<.95;neck.visible=strip<.23;straps.visible=off<.98;
  if(suit.visible){
   for(const o of [suit,straps,neck]){
    o.position.copy(hip);o.rotation.copy(rot);o.scale.y=1+.009*lift;
   }
   neck.position.y+=off*1.8;
   straps.scale.x=1+.31*off;straps.position.y-=16*off;
   skirt.position.copy(hip);skirt.rotation.set(.014*sin(2*t)+.042*walk,.11*sway+.024*sin(t*2),.031*sway+.011*sin(t));
   skirt.scale.set(1+.061*walk,1,1+.11*walk);
   suit.position.y=lerp(py-24*peel,0,fall);
   suit.quaternion.slerp(skirt.quaternion,peel);
   suit.scale.set(1+.59*peel,(1+.009*lift)*(1-.4*peel-.517*fall),1+.49*peel);
   skirt.position.y=lerp(py-21*peel,3.8,fall);skirt.scale.y*=1-.88*fall;
   skirt.scale.x+=.28*peel;skirt.scale.z+=.38*peel;
   skirt.position.z-=3*shrink;suit.position.z-=3*shrink
  }
  for(const {calf,boot,cuff,bone} of shoes){
   const {k,a,bangle,footQ}=bone;
   cuff.visible=strip<.206;calf.visible=boot.visible=strip<.927;
   if(cuff.visible){cuff.position.copy(bangle.position);cuff.quaternion.copy(bangle.quaternion)}
   if(!boot.visible)continue;
   boot.position.copy(a);boot.quaternion.copy(footQ);calf.position.copy(a);
   delta.subVectors(k,a);calf.scale.y=(delta.length()/40)*(1-.924*shrink);
   calf.quaternion.setFromUnitVectors(up,delta.normalize());
   boot.position.y-=10*shrink;calf.position.y-=5*shrink
  }
 };
}

function makeSalomeWardrobe(root,rig){
 const holder=group(root),metal=paint('#ccc6c4','#595268','#fffcee','#eef3ff');
 const onyx=paint('#242534','#131524','#424856','#838599');
 const lining=[flat('#141523'),flat('#bbb0b2')];
 const gusset=oval(holder,lining[0],[0,0,0],[4.03,1.81,5.62]);
 const chain=group(holder);
 const line=[[-5.7,57,1.3],[-6.4,54.1,8.48],[-4.7,52.46,10.81],[0,50.7,11.31],[4.7,52.46,10.81],[6.4,54.1,8.48],[5.7,57,1.3]];
 strand(chain,metal,line,line.map(()=>.102),7);
 oval(chain,metal,[0,50.5,11.39],[.33,.42,.29]);
 const watch=group(holder);
 const strap=mesh(watch,new T.CylinderGeometry(3.38,3.54,2.1,36),onyx);
 strap.rotation.x=pi/2;
 box(watch,metal,[3.19,.06,0],[.73,3.7,3.45]);
 box(watch,onyx,[3.64,.06,0],[.32,3.24,3.09]);
 box(watch,metal,[3.83,.08,-.53],[.08,.12,1.07]);
 box(watch,metal,[3.83,.61,0],[.08,1.04,.12]);
 const silver=mesh(watch,new T.TorusGeometry(3.45,.115,7,28),metal);silver.position.z=-1.52;
 const shoes=rig.limbs.map(bone=>{
  const shoe=group(holder),leather=paint('#efeaf0','#938ba9','#ffffff','#fff0e8');
  const sole=paint('#d7d2dc','#796f8b','#f4f4f2','#fff8ee');
  const lace=flat('#fffafb');
  function form(m,rows){
   const profile=new T.CatmullRomCurve3(rows.map(x=>V(...x)),false,'catmullrom');
   const g=surface(21,46,(u,v)=>{
    const a=pi*2*v,p=profile.getPoint(u);return [p.x*sin(a),p.y,7.38+p.z*cos(a)];
   });g.setIndex(Array.from(g.index.array).reverse());g.computeVertexNormals();m.side=T.DoubleSide;mesh(shoe,g,m)
  }
  form(sole,[[.02,-6.69,.06],[5.24,-6.65,13.43],[5.74,-6.1,14.4],[5.76,-4,14.52],[5.54,-3.22,14.23]]);
  form(leather,[[5.65,-3.57,14.44],[5.59,-1.45,14.45],[5.22,.25,13.63],[3.6,1.7,10.43],[.06,2.1,.4]]);
  oval(shoe,leather,[0,.77,1.2],[4.89,4.2,6.52]);
  oval(shoe,leather,[0,.69,7.46],[3.39,3.19,7.94]);
  for(let j=0;j<6;j++){
   const h=4.23-.44*j,z=4.31+1.79*j;
   strand(shoe,lace,[[-2.8,h-.82,z],[0,h+.25,z+.47],[2.8,h-.88,z+.92]],[.16,.22,.16],5)
  }
  return {shoe,bone}
 });
 return ({hip,rot,strip})=>{
  holder.visible=isSalome&&strip<.585;if(!holder.visible)return;
  gusset.visible=strip<.355;
  if(gusset.visible){
   gusset.material=lining[style()];
   gusset.position.set(0,-10.51,.3).applyEuler(rot).add(hip);
   gusset.rotation.copy(rot);
   gusset.scale.y=1.81*(1-sm((strip-.29)/.065))
  }
  chain.position.copy(hip);chain.rotation.copy(rot);chain.visible=strip<.19;
  const wrist=rig.limbs[1].bangle;
  watch.visible=strip<.275;watch.position.copy(wrist.position);watch.quaternion.copy(wrist.quaternion);
  for(const {shoe,bone} of shoes){
   shoe.position.copy(bone.a);shoe.quaternion.copy(bone.footQ);
   shoe.scale.setScalar(1-sm((strip-.39)/.195))
  }
 }
}

function makeWoman(root,head){
 const torso=group(root),waist=group(root),arms=[],eyes=[];const rig={torso,hip:waist,head,limbs:[]};
 root.add(head);head.rotation.order="YXZ";
 const linen=paint('#952446','#421734','#ee5364','#ffb776'),seam=paint('#f29675','#9d404c','#ffe1ad'),ribbon=paint('#271a31','#150f21','#523044');
 const pearl=flat('#fff2d6');
 const mid=(a,b,q)=>a+(b-a)*q,step=(x,a,b)=>sm((x-a)/(b-a));
 // Keep cross-sections perpendicular to the joint chain, including the kneeling pose.
 function skinLine(n,mat,parent,kind=0){
  const k=kind?48:18,g=surface(n,k,()=>[0,0,0]),p=g.attributes.position;
  const obj=mesh(parent,g,mat);obj.frustumCulled=false;
  mat.side=T.DoubleSide;
  const A=V(),B=V(),D=V(),C=V();
  function set(data,wrinkle=0){
   const parts=data.length-1;
   const val=(i,j)=>data[clamp(i,0,parts)][j];
   function valAt(i,t,j){
    const x=val(i,j),y=val(i+1,j);
    return x+(y-x)*sm(t)+.5*t*(1-t)*((val(i+1,j)-val(i-1,j))*(1-t)-(val(i+2,j)-x)*t)
   }
   for(let l=0;l<=n;l++){
    const u=l/n,q=u*parts,i=Math.min(parts-1,Math.floor(q)),t=q-i;
    C.set(valAt(i,t,0),valAt(i,t,1),valAt(i,t,2));
    D.set(val(i+1,0)-val(i,0),val(i+1,1)-val(i,1),val(i+1,2)-val(i,2)).normalize();
    if(kind){A.set(1,0,0);B.set(0,0,1)}
    else {B.set(1,0,0).cross(D).normalize();A.copy(D).cross(B).normalize()}
    const w=valAt(i,t,3),d=valAt(i,t,4);
    for(let j=0;j<=k;j++){
     const a=tau*j/k,front=cos(a),sx=sin(a);
     let r=1,dy=0;
     if(kind>=2){
      r+=(.018+.047*wrinkle)*cos(10*a+.41*sin(4*u))*(1-u)+.009*sin(18*a+u*5);
      dy=(kind===2?1:0)*(1-wrinkle)*(-6*Math.pow(Math.abs(front),4)+1.2*cos(a*3))*sm((u-.77)/.23)+.8*sin(5*a)*wrinkle;
     }
     const x=sx*w*r,z=d*r*front;
     p.setXYZ(l*(k+1)+j,C.x+x*A.x+z*B.x,C.y+x*A.y+z*B.y+dy,C.z+x*A.z+z*B.z)
    }
   }
   p.needsUpdate=true;g.computeVertexNormals();
  }
  g.setIndex(Array.from(g.index.array).reverse());return {obj,set}
 }
 for(const s of [-1,1]){
  const palm=group(root);
  const strap=skinLine(12,linen,root),bangle=group(root);
  const limb={s,a:V(),k:V(),h:V(),sh:V(),el:V(),wrist:palm.position,footQ:new T.Quaternion(),palm};
  limb.bangle=bangle;limb.jewel=mesh(scene,new T.TorusGeometry(3.43,.37,8,32),gold);arms.push({s,palm,bangle,strap,limb});rig.limbs.push(limb)
 }
 const gems=group();rig.gems=gems;
 const chain=strand(gems,gold,[[-6.3,54,1.1],[-6.6,51,7.8],[0,46.6,11.5],[6.6,51,7.8],[6.3,54,1.1]],[.17,.155,.14,.155,.17]);
 oval(gems,gold,[0,45.92,11.86],[.8,1.43,.37]);
 oval(gems,pearl,[0,46,12.2],[.4,.61,.21]);
 // Open eyes during the greeting, with a lid closing over the iris.
 for(const {eye,brow,i} of head.userData.features){
  const hidden=eye.children.filter(o=>o!==brow&&o.geometry!==sphere||o.scale.x>1.8);
  const open=group(eye);
  oval(open,pearl,[0,.06,.20],[1.76,.70,.38]);
  oval(open,ink,[-i*.11,.08,.56],[.705,.696,.233]);
  oval(open,paint('#5f4034','#301d2b','#bf854d'),[-i*.11,.05,.606],[.57,.54,.229]);
  oval(open,flat('#251728'),[-i*.11,.13,.81],[.335,.385,.12]);
  oval(open,pearl,[-i*.11-.17,.36,.95],[.136,.14,.07]);
  strand(open,ink,[[-1.85*i,-.05,.21],[-.81*i,.70,.52],[.38*i,.78,.62],[1.5*i,.51,.42],[2.23*i,.74,.06]],[.03,.12,.19,.16,.005]);
  eyes.push({hidden,open})
 }
 const dress=skinLine(44,linen,root,2);
 const trim=skinLine(3,seam,root,3);
 const belt=mesh(torso,new T.TorusGeometry(13.45,.84,10,54),seam);belt.position.set(0,20,-.35);belt.rotation.x=pi/2;belt.scale.y=.772;
 const clasp=oval(torso,gold,[0,20,10],[2.16,1.53,.61]);
 const layers=group(root),outfit=isIris&&makeIrisCostume(layers,rig);
 const ksWardrobe=isSalome?makeSalomeWardrobe(root,rig):null;
 const pose=({t,walk,stride,wave,strip,kneel,bend,gaze,breathing=1,plant=null})=>{
  const moving=walk*(1-kneel),sway=sin(stride)*moving;
  const slide=step(strip,.12,.75),drop=step(strip,.51,.99),free=step(strip,.76,1);
  const lift=sin(t*2.35)*.39*breathing;
  const arch=kneel*(.12+1.418*bend)+.053*walk+.17*sin(pi*slide);
  const py=mid(89.3+1.52*moving*cos(2*stride),49.8,kneel)-2.4*sin(pi*slide);
  const hip=V(1.48*sway,py,-5.15*kneel+1.62*free),rot=new T.Euler(arch,-sway*.118,.028*sway+.031*sin(t*.92)*(1-kneel),'YXZ');
  const q=(x,y,z)=>V(x,y,z).applyEuler(rot).add(hip);
  torso.position.copy(hip);torso.rotation.copy(rot);torso.scale.y=1+lift*.009;
  waist.position.copy(hip);waist.rotation.x=.34*bend;waist.rotation.y=.12*sway;
  const hp=q(0,66.1+lift+(isSalome?2.16*(1-kneel):0),2.27-11.42*bend);
  rig.neck=hp;
  head.position.copy(hp);head.rotation.set(.025+.044*sin(t*1.67)+.25*slide*(1-free)+.13*bend,gaze+.056*sin(t*.87)+.84*bend,-.06+.07*bend+.037*sin(t*1.56),'YXZ');
  if(isSalome&&story.stage==='costume')head.rotation.set(.034+.024*sin(t*1.6), .19+.038*sin(t*.71),-.301+.026*sin(t*.67),'YXZ');
  if(isIris&&story.stage==='costume')head.rotation.set(.155+.016*sin(1.67*t),.19+.029*sin(t*.87),-.244+.021*sin(t*.92),'YXZ');
  else if(isIris&&!kneel){
   const poseAmount=(1-walk)*(1-strip)*.85;
   head.rotation.x+=.103*poseAmount;head.rotation.z-=.145*poseAmount;head.rotation.y+=.123*poseAmount
  }
  head.userData.update(.036+.13*bend,.083+.07*sin(t),.4+.22*sin(t*1.43),.22*sway,cos(t*.73));
  const blink=Math.max(0,1-Math.abs(((t+.18)%3.62)-1.4)/.136);
  for(const {hidden,open} of eyes){
   open.visible=bend<.47&&blink<.82;open.scale.y=1-blink*.93;
   for(const o of hidden)o.visible=!open.visible
  }

  const pt=(a,r,d=r)=>[a.x,a.y,a.z,r,d];
  for(const bone of rig.limbs){
   const s=bone.s;
   const z=s*23*sway,raise=moving*Math.max(0,s*cos(stride))*10;
   const ankle=V(s*mid(10,34,kneel),mid(6.7+raise,4.8,kneel),mid(z-2,-30,kneel));
   const K=V(s*mid(9.4,22.7,kneel),mid(46+2.6*walk+raise*.56,6,kneel),mid(2+z*.52+raise*.86,7.7,kneel)+21*sin(kneel*pi));
   const H=hip.clone().add(V(9.1*s,-.6,s*sway*1.1));
   if(plant){
    const mix=plant(s,ankle,6.65),axis=ankle.clone().sub(H),dist=axis.length();
    axis.normalize();
    const fwd=V(.07*s,0,1);fwd.addScaledVector(axis,-axis.dot(fwd)).normalize();
    const kneePos=H.clone().lerp(ankle,.5).addScaledVector(fwd,Math.sqrt(Math.max(0,42*42-dist*dist*.25)));
    K.lerp(kneePos,mix)
   }
   bone.a.copy(ankle);bone.h.copy(H);bone.k.copy(K);
   bone.footQ.setFromEuler(new T.Euler(.16*raise/10+2.88*kneel,s*(.125+.28*kneel),0))
  }
  const armsUp=step(strip,0,.19)*(1-step(strip,.3,.74));
  for(const {s,palm,bangle,strap,limb} of arms){
   const posed=isIris&&story.stage==='costume';
   const up=wave*(s===-1?1:0);
   const sh=q(15.7*s,46.2,0);
   const elbow=V((isSalome?22.2:isIris?24.3:21.3)*s,py+21,hip.z-4-10*sway*s);
   const wrist=V(s*(isSalome?24.8:isIris?27:21.1),py-1,hip.z+3-s*17*sway);
   elbow.lerp(V(s*31.7,py+25,hip.z+7),armsUp);
   wrist.lerp(q(13*s,44-38*slide,12.17),armsUp);
   elbow.lerp(V(s*33,py+29,6),up);wrist.lerp(V(s*(36+4.4*sin(t*7)),py+51,12),up);
   if(posed&&s===1){
    elbow.set(36.4,py+29,6.8);wrist.set(32.4+sin(t*.8)*1.5,py+52.1,14.4);
   }
   elbow.lerp(V(s*20,24.5,43),bend);wrist.lerp(V(s*21,4.21,62),bend);
   elbow.z+=13*sin(pi*bend);wrist.z+=27*sin(pi*bend);
   limb.sh.copy(sh);limb.el.copy(elbow);
   const down=V(-1,0,0),v=wrist.clone().sub(elbow).normalize().lerp(V(0,-.085,1),bend).normalize();
   palm.position.copy(wrist);palm.quaternion.setFromUnitVectors(down,v);palm.rotateX((1-bend)*((s>0?pi:0)-up*1.46+armsUp*s*.8));
   if(posed&&s===1){
    palm.quaternion.setFromUnitVectors(down,V(-.52,.83,-.18).normalize());palm.rotateX(.68)
   }
   bangle.position.copy(wrist).lerp(elbow,.1);bangle.quaternion.setFromUnitVectors(V(0,0,1),v);
   const off=step(strip,.01,.28);strap.obj.visible=off<.98;
   if(strap.obj.visible){
    const x=s*(11.89+9*off),y=py-14*off;
    strap.set([[x,y+39,14.1,.94,.74],[x,y+49,8,.95,.62],[x,y+52,1,1,.62],[x,y+49,-7,.93,.62],[x,y+39,-11,.84,.62]])
   }
  }
  layers.visible=isIris;
  ksWardrobe?.({t,walk,stride,wave,strip,hip,rot,py,slide,drop,free,kneel,bend});
  if(isSalome){
   for(const a of arms)a.strap.obj.visible=false;
   dress.obj.visible=trim.obj.visible=belt.visible=clasp.visible=false;
   return
  }
  if(isIris){
   for(const a of arms)a.strap.obj.visible=false;
   dress.obj.visible=trim.obj.visible=belt.visible=clasp.visible=false;
   outfit({t,walk,stride,wave,strip,kneel,bend,gaze,hip,py,slide,drop,free,sway,arch,rot,lift});
   return
  }
  dress.obj.visible=trim.obj.visible=strip<.998;
  belt.visible=clasp.visible=slide<.28;
  if(dress.obj.visible){
   const rows=[[-23,23.5,20,0],[-18,23,19.5,0],[-6,21.1,17.8,-1],[2,20.6,17.8,-1],[9,18.3,14.7,0],[19,13.8,10.7,-.6],[28,14.65,12.7,.58],[36,18.4,16.24,2.65],[41,18.72,16.4,2.74],[47.6,17.76,14.61,2.55]];
   const outfit=rows.map(([h,w,d,z],j)=>{
    const u=j/(rows.length-1),freeFall=step(strip,.35,.93);
    const y=mid(mid(py+h,py-32+29*u,slide),.66+u*4+drop*3,freeFall);
    const slink=step(slide,.005,.54);
    return [hip.x*(1-drop),y,mid(hip.z+z+Math.max(0,h)*sin(arch),-4,drop),mid(w+1.6*walk,25+3*cos(u*8),slink),mid(d+Math.abs(sway)*6*(1-u),21+2.35*sin(7*u),slink)]
   });
   dress.set(outfit,slide);
   const edge=outfit[0];trim.set([[...edge.slice(0,3),edge[3]+.28,edge[4]+.28],[edge[0],edge[1]+1,edge[2],edge[3]+.23,edge[4]+.23]],slide)
  }
 };
 return {pose,rig}
}

function makeMan(root,head){
 const silk=paint('#e4e0db','#908597','#fffcf6','#eadbf5'),
 lapel=paint('#f5f2ea','#9893a3','#fffef7','#f1e7ff'),
 seam=paint('#9d969b','#746579','#d3c8c0','#f0c7ca'),
 trouser=paint('#24202b','#100f1b','#413a48','#845169'),
 braid=paint('#292433','#15131e','#4e4350','#734252'),
 hide=paint('#261e24','#131016','#443138','#674451'),
 sole=paint('#211726','#120e1c','#4f3340','#b96b5b'),
 brass=paint('#66606a','#241f32','#bbb1a2','#ddd6da');
 const sides=[-1,1],down=V(0,-1,0),mix=(a,b,u)=>a+(b-a)*u;
 const link=(p,m,a,r)=>strand(p,m,a,r,8);
 // Closed elliptical sections, ordered from bottom to top. Optional axial offsets.
 function shape(p,m,rows,wrinkle=0){
  const n=32,v=[],idx=[],g=new T.BufferGeometry();
  rows.forEach(([y,w,d=w,z=0,x=0],j)=>{
   for(let i=0;i<n;i++){
    const a=2*pi*i/n,k=j*n+i,l=j*n+(i+1)%n;
    const r=1+wrinkle*(sin(7*a+.18*y)+.45*cos(11*a-.4*y));
    v.push(x+w*r*sin(a),y,z+d*r*cos(a));
    if(j)idx.push(k-n,l-n,k,k,l-n,l);
   }
  });
  const b=v.length/3-n;
  if(p!==shirt && p!==collar && p!==belt)for(let i=1;i<n-1;i++)idx.push(0,i+1,i,b,b+i,b+i+1);
  g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.computeVertexNormals();
  return mesh(p,g,m)
 }
 const hips=group(root),body=group(root),shirt=group(body),belt=group(hips),collar=group(shirt);
 body.add(head);
 const rig={torso:body,hip:hips,head,limbs:[]};
 // White cotton poplin. Cut the front, back and button stand from the same
 // folded surface, so buttons and darts follow the cloth under movement.
 const pearl=paint('#fbf4df','#98909c','#fffffc','#fffcf3');
 const folded=paint('#eae8df','#898194','#fffdf7','#d7d1f6');
 const hem=paint('#b5abb8','#8e7c8e','#f3e7df','#f3f2ff');
 const cotton=paint('#e2e0db','#8c8393','#fffdf8','#ddd8f4');
 for(const cloth of [silk,lapel,seam,pearl,folded,hem,cotton]){
  cloth.side=T.DoubleSide;
  cloth.fragmentShader=cloth.fragmentShader
   .replace('normalize(n),V=', 'normalize(n)*(gl_FrontFacing?1.:-1.),V=')
   .replace('.53*smoothstep(-.19,-.12,a)', '.53*smoothstep(-.45,.31,a)')
   .replace('smoothstep(.57,.63,a)','smoothstep(.37,.81,a)')
 }
 const profile=[[4,16.3,11.9],[7.6,17.1,12.76],[9.1,18,13.35],[13.2,17.28,12.85],[21,16.9,11.91],[30,18.75,12.59],[39,21,13.13],[45,22.64,12.3],[49,22.5,10.4],[52,17.4,8.5],[54,11.3,7.88],[55.2,7.2,6.85]];
 const ringShape=new T.CatmullRomCurve3(profile.map(([y,w,d])=>V(w,y,d)));
 const delta=(x,m)=>Math.exp(-((x/m)**2));
 const sizes=Array.from({length:341},(_,i)=>ringShape.getPoint(i/340));
 const width=y=>{
  let idx=sizes.findIndex(o=>o.y>=y);
  if(idx===-1)return sizes.at(-1);
  if(!idx)return sizes[0];
  const a=sizes[idx-1],b=sizes[idx];
  return a.clone().lerp(b,(y-a.y)/(b.y-a.y))
 };
 function dressPoint(y,a,margin=0){
  const c=cos(a),sx=sin(a),{x:w,z:d}=width(y),x=w*sx,side=Math.abs(sx);
  const front=sm((c+.25)/1.1),fitted=sm((y-5)/6)*sm((52-y)/14);
  let excess=(.33*sin(y*1.12-.29*x+c)+.26*cos(.6*y+.21*x-.6*c))*(1-sm((y-8)/18));
  for(const [mid,slant,amount,broad] of [[10,-.31,.45,.82],[17,.46,.54,1.02],[23,.53,.44,1.27],[30,.45,.36,1.13],[39,-.21,.32,1.1]]){
   const u=y-mid-slant*Math.abs(x)+(sx>0?1.63:-1.3);
   excess+=amount*(delta(u,broad)-.74*delta(u+1.35,broad*1.12))*(.36+.64*side);
  }
  excess+=.38*side*sin(7*a+.04*y)*cos(y*.125+3*a);
  excess-=.46*delta(Math.abs(x)-8+.071*(25-y),.96)*(1-front)*sm((42-y)/6);
  excess*=fitted*(1-.59*front*delta(x,2));
  const open=sm((y-46.3)/8.7)*sm((c-.78)/.215);
  return [(w+margin+excess)*sx,y-4.1*open,(d+excess+margin)*c];
 }
 const cloth=surface(104,108,(u,v)=>dressPoint(4+51.2*u,tau*v));
 cloth.setIndex(Array.from(cloth.index.array).reverse());cloth.computeVertexNormals();
 mesh(shirt,cloth,cotton);
 function stitch(parent,mat,n,fn,r){
  const pts=Array.from({length:n},(_,i)=>fn(i/(n-1)));
  link(parent,mat,pts,pts.map((_,j)=>r*(j===0||j===n-1?.44:1)))
 }
 mesh(shirt,surface(64,6,(u,v)=>dressPoint(7+44*u,(v-.5)*.136,.12+.085*sin(pi*v))),folded);
 for(const s of sides)stitch(shirt,s>0?hem:pearl,19,u=>dressPoint(7+44*u,s*.069,.17),.058);
 for(const y of [10.5,17.7,25,32.4,39.8,47.2]){
  const pos=dressPoint(y,.004,.31);
  oval(shirt,hem,pos,[.52,.52,.153]);
  oval(shirt,pearl,[pos[0],pos[1]+.067,pos[2]+.096],[.46,.46,.18]);
  for(const s of sides)oval(shirt,seam,[pos[0]+s*.138,pos[1],pos[2]+.27],[.06,.099,.042]);
 }
 stitch(shirt,hem,31,u=>dressPoint(42.4+1.28*(2*u-1)**2,pi+(u-.5)*2.71,.09),.118);
 stitch(shirt,pearl,31,u=>dressPoint(42.68+1.28*(2*u-1)**2,pi+(u-.5)*2.71,.11),.089);
 // V-shaped unfastened top and turned-down collar.
 const openNeck=him.clone();openNeck.side=T.DoubleSide;
 openNeck.fragmentShader=openNeck.fragmentShader.replace('normalize(n),V=', 'normalize(n)*(gl_FrontFacing?1.:-1.),V=');
 mesh(collar,surface(12,28,(u,v)=>{
  const t=(v-.5)*2;
  return [t*(1.6+4.14*u),48.72+8.1*u,12.26-3.86*u-1.92*t*t*u]
 }),openNeck);
 mesh(collar,surface(12,72,(u,v)=>{
  const a=.39+v*(tau-.78),f=sm((cos(a)-.36)/.64);
  return [sin(a)*(9.85-1.1*u),52.2+5.72*u-f*3.1,cos(a)*(8.36-.9*u)+1.2*f]
 }),folded);
 for(const s of sides){
  function point(u,v){
   const x=mix(.32+u*3.1,9.3+u*.88,v);
   const y=mix(48.69+5.79*u,46.6+8.26*u,v)+sin(pi*v)*1.21;
   const z=mix(12.02-3.06*u,11.4-8.27*u,v)+sin(pi*v)*1.2+.63*sin(u*pi);
   return [s*x,y,z]
  }
  mesh(collar,surface(14,24,point),lapel);
  stitch(collar,pearl,17,u=>point(.013,u),.13);
  stitch(collar,hem,10,u=>point(u,.995),.092)
 }
 shape(belt,trouser,[[-11,14,10.8],[-8,17,14.1],[-3,18.5,14.4],[1,18,13.4],[7,16.7,12.25]]);
 shape(belt,hide,[[3.5,17.6,13.2],[4,17.85,13.45],[7.6,17.24,12.8],[8,17,12.5]]);
 box(belt,brass,[0,5.8,13.42],[6.7,3.8,.65]);box(belt,sole,[0,5.8,13.83],[5.4,2.6,.3]);
 for(const s of sides){
  for(const z of [-11,11])box(belt,trouser,[s*9,5.7,z],[1.35,5.3,1.45]).rotation.y=Math.sign(z)*s*.4;
  link(belt,braid,[[s*3,-1,-13.9],[s*9,-.6,-12.4],[s*14,.1,-9.2]],[.22,.55,.24]);
  oval(belt,brass,[s*8,-2,-12.7],[.52,.52,.33]);
 }
 function limb(m,rows,cloth,tailor){
  const bone=group(root),cover=group(bone);
  shape(cover,cloth,tailor,.021);
  return {bone,cover,len:-rows[0][0]}
 }
 const limbs=sides.map(s=>{
  const thigh=limb(him,[[-44,5.9],[-39,6.6],[-29,7.5,8.6,1],[-18,8.7,10,1],[-9,9,10.45],[-4,8.65,10],[0,7.8,9],[3,6.35,7.8],[5,4.35,5.3],[6,1,1]],trouser,[[-46,7.15],[-43,7.8],[-40,7.2],[-30,8.4,9.8,1],[-12,9.65,11.6],[-6,9.4,11.44],[-1,8.7,10.35],[2,7.77,9.44]]);
  const shin=limb(him,[[-44,3.6,4.3],[-37,3.75,4.7],[-25,5.45,6.4,-1.2],[-16,6.43,7.3,-1.2],[-9,6.25,6.6],[0,5.86]],trouser,[[-43,6.95,7.6],[-40,7.3,7.8],[-37,6.5,7.1],[-35,6.9,7.7],[-31,6.44,7.5],[-15,7.44,8.5,-1],[-6,7.2,7.5],[0,7.3]]);
  link(shin.cover,braid,[[s*7,-1,0],[s*7.55,-15,-1],[s*6.58,-30,0],[s*7,-43,0]],[.15,.22,.21,.17]);
  const arm=limb(him,[[-31,4.1],[-23,4.72],[-16,5.6,6.1,.63],[-10,5.9],[0,6.6],[4,5.2],[6,2.6],[6.4,.4]],silk,[[-33,5.5],[-30,6.3],[-27,5.8],[-24,6.25],[-14,7.3],[-5,7.7],[0,7.9],[4,6.8],[6.5,4.55],[7.6,1]]);
  const fore=limb(him,[[-26,2.95,3.49],[-21,3.33,3.5],[-12,4.5,4.95],[-7,4.85,5.05],[0,4.1]],silk,[[-25,4.2,4.6],[-20,4.6,4.9],[-19,5.35],[-16,5.1],[-8,5.96],[-3,5.55],[0,6]]);
  shape(fore.cover,lapel,[[-26,4.5,4.9],[-21,4.8,5.24]]);
  oval(fore.cover,pearl,[s*4.68,-23,0],[.44,.62,.62]);
  const knee=group(root),elbow=group(root);
  const ck=oval(root,trouser,[0,0,0],[7.65,7.65,7.8]),ce=oval(root,silk,[0,0,0],[6,6,6]);
  const shoe=group(root);
  shape(shoe,sole,[[-7.3,5.85,14.3,7.55],[-5.3,6.12,14.8,7.55]]);
  shape(shoe,hide,[[-5.3,5.96,14.6,7.55],[-2,5.86,14.35,7.55],[.2,5.28,11,4.64],[3.8,5.1,7,1],[6,4.9,5.55,0]]);
  for(let j=0;j<3;j++)link(shoe,sole,[[-2.8,1+j,8-j],[0,1.55+j,9-j],[2.8,1+j,8-j]],[.22,.24,.22]);
  const palm=group(root);
  rig.limbs.push({s,h:thigh.bone.position,k:knee.position,a:V(),footQ:new T.Quaternion(),sh:arm.bone.position,el:elbow.position,wrist:palm.position,palm});
  return {s,thigh,shin,arm,fore,knee,elbow,ck,ce,shoe,palm,sleeveFit:sleeve()}
 });
 // Continous cloth along a curved elbow. The wrist follows the ringing hand.
 function sleeve(){
  const n=48,k=36;
  const g=surface(n,k,()=>[0,0,0]),p=g.attributes.position;
  const m=mesh(root,g,silk);m.frustumCulled=false;
  const c=V(),a=V(),b=V(),e=V(),d=V(),front=V(),side=V(),last=V();
  const radii=[[0,.18],[.035,4.76],[.094,7.23],[.17,7.48],[.33,6.78],[.4,6.13],[.526,5.63],[.594,5.91],[.76,5.51],[.847,5.18],[.88,5.32],[.943,4.74],[1,4.57]];
  function point(t,target){
   if(t<.42)return target.copy(a).lerp(b,t/.42);
   if(t>.68)return target.copy(e).lerp(d,(t-.68)/.32);
   const v=(t-.42)/.26;
   return target.copy(b).multiplyScalar((1-v)*(1-v)).addScaledVector(e,v*v).addScaledVector(mid,2*(1-v)*v)
  }
  const mid=V(),direction=V(),tmp=V();
  return (shoulder,hinge,wrist,release,s)=>{
   m.visible=release<.992;if(!m.visible)return;
   mid.copy(hinge);a.copy(shoulder);a.y+=5.82;a.x-=3.32*s;
   b.copy(a).lerp(mid,.746);
   d.copy(wrist).lerp(mid,.132);e.copy(mid).lerp(d,.271);
   for(let j=0;j<=n;j++){
    const u=j/n,t=lerp(release*.985,1,u);
    point(t,c);direction.copy(point(t+.002,tmp)).sub(point(t-.002,last)).normalize();
    side.set(1,0,0);front.crossVectors(direction,side).normalize();side.crossVectors(front,direction).normalize();
    let r=0;
    for(let i=1;i<radii.length;i++){
     if(t>radii[i][0])continue;
     const [t0,r0]=radii[i-1],[t1,r1]=radii[i];r=lerp(r0,r1,sm((t-t0)/(t1-t0)));break
    }
    const wrinkle=.34*delta(t-.58,.125)+.27*delta(t-.88,.07)+.13*delta(t-.35,.15);
    for(let i=0;i<=k;i++){
     const v=tau*i/k;
     const rad=r+wrinkle*(.76*sin(t*106+2*cos(v)+s)+.44*sin(t*61-4*cos(v+.44))+.23*cos(7*v-t*9));
     tmp.copy(c).addScaledVector(side,rad*sin(v)).addScaledVector(front,rad*cos(v));
     p.setXYZ(j*(k+1)+i,tmp.x,tmp.y,tmp.z)
    }
   }
   p.needsUpdate=true;g.computeVertexNormals()
  }
 }

 // Bend both segments in the plane selected by the pole.
 function solve(a,b,pole,u,v,joint,cloth){
  const axis=b.clone().sub(a),d=axis.length();axis.normalize();
  const x=clamp((d*d+u.len*u.len-v.len*v.len)/(2*d),0,u.len);
  pole.addScaledVector(axis,-pole.dot(axis)).normalize();
  const q=a.clone().addScaledVector(axis,d>=u.len+v.len?d*u.len/(u.len+v.len):x).addScaledVector(pole,Math.sqrt(Math.max(0,u.len*u.len-x*x)));
  for(const [l,p,r] of [[u,a,q],[v,q,b]]){
   const delta=r.clone().sub(p);l.bone.position.copy(p);l.bone.scale.y=delta.length()/l.len;
   l.bone.quaternion.setFromUnitVectors(down,delta.normalize());
  }
  joint.position.copy(q);cloth.position.copy(q)
 }
 function roll(l,f){
  l.cover.visible=f<.998;l.cover.scale.y=1-f;l.cover.position.y=-l.len*f
 }
 function pose({t=0,walk=0,stride=0,ring=0,strip=0,kneel=0,reach=0,plant=null}={}){
  const stage=(a,b)=>sm((strip-a)/(b-a)),k=sm(kneel),r=sm(reach),bell=sm(ring);
  const undress=stage(.01,.12)-stage(.92,1),pull=stage(.12,.34),up=pull-stage(.39,.55),grip=stage(.015,.12)-stage(.39,.55);
  const pants=stage(.56,.88),bend=stage(.57,.8)-stage(.88,1),tug=stage(.47,.56)-stage(.87,.99);
  const w=walk*(1-k)*(1-bell)*(1-undress),step=cos(stride)*w,breath=sin(t*2.35);
  // Alternating weight shift as each heel clears its shoe.
  const exitShoe=s=>sin(pi*stage(s<0 ? .704:.825,s<0 ? .835:.964));
  const balance=exitShoe(-1)-exitShoe(1);
  const h=mix(94.6-2.6*step*step-16*bend,49.95,k),sway=2.05*sin(stride)*w+5.4*balance;
  hips.position.set(sway,h,-10*bend);hips.rotation.y=.108*step;
  body.position.copy(hips.position);body.rotation.set(.035+.045*w+.93*bend+.18*r+.03*bell-.048*up,-.126*step-.11*bell,.027*sin(stride)*w);
  body.scale.y=1+.0048*breath;
  head.position.set(0,71.5-2.95*r,1.65);
  head.rotation.set(.02+.02*breath+.055*w+.24*r+.24*undress-.36*bend-.44*up-.04*bell,.09*step-.17*bell+.041*sin(t*1.22),-.018*sin(t*1.63),'YXZ');
  if(root.userData.portrait===true)head.rotation.set(-.114+.02*breath,-.162+.025*sin(1.13*t),-.155+.02*sin(.86*t),'YXZ');
  head.userData.update?.(t%6,t);
  const off=stage(.345,.43),lift=stage(.12,.31),over=stage(.25,.36);
  const toss=clamp((strip-.405)/.21);
  shirt.visible=strip<.615;
  shirt.position.set(-18*off-83*toss,52*lift+35*over+3*off-182*toss*toss,4*over+7*off+22*toss);
  shirt.rotation.set(toss*3,off*.4,toss*4);
  shirt.scale.set(1+.24*lift-.43*over-.36*off,1-.74*lift-.08*off,1+.83*lift-.32*over-1.02*off);
  shirt.scale.multiplyScalar(1-.99*stage(.56,.615));
  collar.scale.set(1+.6*lift,1,1+.55*lift);
  rig.neck=head.position.clone().applyQuaternion(body.quaternion).add(body.position);
  const settle=stage(.844,.95);
  belt.visible=strip<.95;
  belt.position.set(-sway*pants,-pants*(h-5)-4*settle,22*sin(pi*pants)+6*bend+15*settle);
  belt.scale.set(1+.39*pants,1-.71*pants,1).multiplyScalar(1-.99*settle);
  for(const {s,thigh,shin,arm,fore,knee,elbow,ck,ce,shoe,palm,sleeveFit} of limbs){
   const swing=step*s,air=Math.max(0,-s*sin(stride))*w;
   const pitch=.34*air-.09*swing+2.60*k;
   const soleY=7.3*cos(pitch)+Math.max(-6.4*sin(pitch),mix(22,18,stage(.7,.82))*sin(pitch));
   const ankle=V(s*mix(10+3*bend,10,k),Math.max(6,soleY)+8*air*air,mix(28*swing-3,-44,k));
   if(plant)plant(s,ankle,8);
   const heel=exitShoe(s),kick=s<0?stage(.714,.82):stage(.835,.947);
   shoe.position.copy(ankle).add(V(s*15*kick,0,26*kick));
   shoe.rotation.set(pitch,s*(.1+.61*kick),0);
   const clear=s<0?stage(.78,.89):stage(.886,.986);
   shoe.scale.setScalar(1-.99*clear);shoe.position.y*=1-clear;
   ankle.add(V(1.7*s*heel,13*heel,-8*heel));
   const leg=rig.limbs[s<0?0:1];
   leg.a.copy(ankle);leg.footQ.setFromEuler(new T.Euler(pitch+.31*heel,s*.1*(1-k),0));
   shoe.visible=clear<1;
   solve(V(s*9,0,0).applyQuaternion(hips.quaternion).add(hips.position),ankle,V(.06*s,0,1),thigh,shin,knee,ck);
   roll(thigh,stage(.56,.72));roll(shin,stage(.71,s<0 ? .798:.866));ck.visible=strip<.72;
   const shoulder=V(s*20,47*body.scale.y,0).applyQuaternion(body.quaternion).add(body.position);
   const wrist=V(s*26+sway,h-8+5*swing*swing,6-21*swing);
   wrist.lerp(V(s*(15+4*up),h+9+74*up+6*over,12+19*sin(pi*up)),grip);
   if(s<0)wrist.x-=18*(stage(.4,.47)-stage(.47,.55));
   wrist.lerp(V(17*s+sway,h+5-28*pants,9+16*bend),tug);
   const press=s<0?bell:0;
   wrist.lerp(V(-20.42,122.09,39.92),press).lerp(V(s*14,67,30.5),r);
   solve(shoulder,wrist,V(s*(.49+grip*1.7+tug),-.79*press-.5*up,-1+1.5*up),arm,fore,elbow,ce);
   arm.cover.visible=false;fore.cover.children[0].visible=false;ce.visible=false;
   roll(fore,stage(.32,.43));
   sleeveFit(arm.bone.position,elbow.position,wrist,stage(.205,.43),s);
   palm.position.copy(wrist);
   const v=wrist.clone().sub(elbow.position).normalize().lerp(V(0,-1,.18),.35*(1-press)*(1-grip));
   v.lerp(V(0,.14,1),press).normalize();
   palm.quaternion.setFromUnitVectors(V(-1,0,0),v);
   palm.rotateX(((s>0?pi:0)+s*grip*.68)*(1-r)*(1-press));
  }
 }
 pose({});return {pose,rig}
}

 return {makeMan,makeWoman};
}
