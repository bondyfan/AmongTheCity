import * as THREE from 'three';

// Build each moving assembly as one vertex-coloured mesh. Local origin is
// the palm, -Z is forward. Fixed parts are shared by all frames.
function assembly() {
  const pos = [], normal = [], color = [];
  function add(shape, tint, x,y,z, rx=0, ry=0, rz=0) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    const c = new THREE.Color(tint);
    pos.push(...g.attributes.position.array);
    normal.push(...g.attributes.normal.array);
    for (let i=0; i<g.attributes.position.count; i++) color.push(c.r,c.g,c.b);
    shape.dispose();
    if (g !== shape) g.dispose();
  }
  return {
    box: (c,w,h,l,...args) => add(new THREE.BoxGeometry(w,h,l),c,...args),
    tube: (c,r,l,...args) => add(new THREE.CylinderGeometry(r,r,l,12),c,...args),
    bevel(c,w,h,l,x,y,z) {
      const a = w/2, b = h/2, k = Math.min(w,h)*.17;
      const shape = new THREE.Shape();
      shape.moveTo(-a,-b); shape.lineTo(a,-b); shape.lineTo(a,b-k);
      shape.lineTo(a-k,b); shape.lineTo(-a+k,b); shape.lineTo(-a,b-k);
      add(new THREE.ExtrudeGeometry(shape, {depth:l,bevelEnabled:false}),c,x,y,z-l/2);
    },
    finish() {
      const geo = new THREE.BufferGeometry();
      for (const [k,v] of Object.entries({position:pos, normal, color})) geo.setAttribute(k,new THREE.Float32BufferAttribute(v,3));
      const mesh = new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,metalness:.37,roughness:.48}));
      mesh.material.userData.heldWeapon = true;
      mesh.castShadow = true;
      return mesh;
    },
  };
}

const black = 0x171b20, steel = 0x515e69, dark = 0x303940, bronze = 0xab7849;
const graphite=0x252a30, edge=0x78838b, rubber=0x101419, wood=0x9a4827, sand=0xab9267, olive=0x626e45;
const along=Math.PI/2;
const barrel=(a,c,r,back,front,y,x=0)=>a.tube(c,r,back-front,x,y,(front+back)/2,along);

function grip(a,long,tint) {
  a.bevel(black,.042,.105,.05,0,-.003,.001);
  a.box(rubber,.04,.114,.045,0,-.013,.008,-.23);
  for (const sign of [-1,1]) {
    const x=sign*.022;
    a.box(tint,.004,.094,.041,x,-.016,.005,-.23);
    for(let i=0;i<9;i++) a.box(graphite,.002,.003,.034,sign*.024,.017-i*.008,-.003+i*.0019,-.23);
    a.tube(steel,.004,.004,x, .023,-.004,0,0,along);
  }
  a.box(black,.015,.007,.057,0,-.007,-.048);
  a.box(black,.015,.039,.008,0,.01,-.074,.12);
  a.box(steel,.009,.023,.007,0,.012,-.048,-.3);
  a.box(black,.044,.019,long ? .166:.162,0,.032,-.039);
}

function irons(a,y,back,front) {
  a.box(black,.009,.012,.014,0,y,front);
  a.box(0xff8238,.006,.007,.002,0,y+.002,front+.007);
  for(const s of [-1,1]) {
    a.box(black,.012,.012,.018,.014*s,y,back);
    a.box(0xfaf8c7,.005,.005,.002,.014*s,y+.001,back+.009);
  }
}

function optic(a,y,z,scope) {
  const size=scope?.[0]??1, r=size>=3 ? .039:.03, l=size>=3 ? .142:.065;
  for (const s of [-1,1]) {
    a.bevel(dark,.041,.045,.02,0,y-.029,z+l*.47*s);
    barrel(a,black,r*.85,z+l*.47*s+.009,z+l*.47*s-.009,y);
  }
  barrel(a,graphite,r*.70,z+l,z-l,y);
  for (const s of [-1,1]) {
    const end=z+l*s, radius=s===1?r:r*1.14;
    barrel(a,black,radius,end+.032,end-.032,y);
    barrel(a,0x184653,radius*.84,end+.0325*s+.001,end+.0325*s-.001,y);
    barrel(a,0x255e64,radius*.72,end+.034*s+.001,end+.034*s-.001,y);
    for (let i=0;i<3;i++) barrel(a,steel,radius+.001,end-.018+i*.009,end-.021+i*.009,y);
  }
  a.tube(black,.018,.045,0,y+.022,z);
  a.tube(steel,.019,.004,0,y+.041,z);
  a.tube(dark,.017,.05,.019,y,z,0,0,along);
  a.tube(0xff6036,.003,.003,0,y,z+l+.036,along);
  a.box(0xb4dedb,.012,.002,.002,-.009,y+.014,z+l+.036,0,0,.43);
}

function pistol(g,base,slide,mag) {
  const heavy=g.label==='Desert Eagle', compact=g.label==='Glock 18', slim=g.label==='Five-seveN';
  const y=heavy ? .077:.068, w=heavy ? .052:slim ? .039:.043;
  const front=heavy?-.225:compact?-.133:slim?-.172:-.156;
  const finish=heavy?0xc1bdaf:compact?graphite:slim?dark:steel;
  const frame=slim?sand:heavy?edge:compact?0x393e3d:graphite;
  grip(base,false,heavy?black:slim?sand:compact?rubber:bronze);
  base.bevel(frame,w+.002,.028,.041-front,0,.04,(front+.045)/2);
  slide.bevel(finish,w,heavy ? .058:.043,.047-front,0,y,(front+.047)/2);
  for (let i=0;i<8;i++) slide.box(black,w+.001,.026,.0026,0,y,.034-i*.006,.22);
  for (let i=0;i<4;i++) base.box(black,.037,.006,.004,0,.024,front+.02+i*.008);
  slide.box(black,.026,.011,.054,.009,y+.017,-.046);
  slide.box(edge,.019,.005,.028,.009,y+.021,-.043);
  for (const s of [-1,1]) {
    base.tube(edge,.005,.007,s*w/2,.046,-.016,0,0,along);
    base.box(black,.006,.007,.026,s*w/2,.046,.006,-.17);
    slide.box(black,.002,.004,.036,s*w/2,y-.006,front+.058);
  }
  if (heavy) for (let i=0;i<6;i++) slide.box(graphite,.053,.008,.004,0,y+.009,front+.018+i*.009,-.35);
  mag.box(black,.032,.105,.042,0,-.03,.01,-.23);
  mag.bevel(dark,.046,.016,.056,0,-.079,.018);
  irons(slide, y+(heavy ? .034:.026),.029,front+.018);
  return {y, muzzle:front-.013, sight:y+(heavy ? .046:.037)};
}

// Receiver finish, fore-end finish, fore-end length, muzzle distance and stock shape.
const shapes = {
  S30:      [dark,bronze,.42,.53,'wire'],
  AWP:      [olive,olive,.49,.87,'thumb'],
  Scout:    [sand,sand,.46,.75,'solid'],
  'AK-47':  [graphite,wood,.425,.65,'wood'],
  M4A1:     [dark,black,.445,.69,'slide'],
  AUG:      [olive,olive,.33,.52,'bull'],
  'SG 552': [steel,graphite,.37,.53,'fold'],
  M3:       [black,wood,.50,.78,'wood'],
  XM1014:   [dark,graphite,.51,.73,'slide'],
  'MAC-10': [dark,rubber,.205,.28,'wire'],
  UMP45:    [graphite,dark,.345,.455,'fold'],
  P90:      [black,olive,.265,.345,'bull'],
  G3SG1:    [black,olive,.51,.73,'solid'],
  M249:     [steel,olive,.49,.69,'solid'],
};
function stock(a,type,finish) {
  const c=type==='wood'?wood:finish;
  if (type==='solid' || type==='wood' || type==='bull') {
    a.bevel(c,.061,.092,.225,0,.047,.165);
    a.box(c,.059,.084,.207,0,.005,.176,-.19);
  } else {
    barrel(a,dark,.014,.28,.044,.082);
    a.box(c,.032,.022,.225,0,.016,.166,type==='fold' ? .28:0);
    if(type==='slide') a.bevel(black,.058,.081,.127,0,.059,.214);
    if(type==='thumb') {
      a.bevel(olive,.064,.076,.184,0,.061,.176);
      a.bevel(olive,.05,.034,.21,0,-.028,.168);
    }
  }
  a.bevel(rubber,.058,.146,.033,0,.027,.275);
  for(let i=0;i<8;i++)a.box(graphite,.06,.006,.007,0,.078-i*.015,.293);
  if(type==='solid'||type==='thumb')a.bevel(black,.054,.027,.134,0,.099,.173);
}

function clip(a,z,g) {
  if(g.label==='M249') {
    a.bevel(olive,.135,.145,.134,-.036,-.052,z);
    a.box(black,.144,.022,.142,-.036,-.119,z);
    for(let j=0;j<7;j++) barrel(a,bronze,.007,-.064,-.142,.106-j*j*.0016,-.031-j*.012);
    return;
  }
  const short=g.bolt, arc=g.label==='AK-47', tint=g.label==='AUG'?0x83683d:graphite;
  const n=short?2:4;
  for(let j=0;j<n;j++){
    const y=.013-.048*j, p=z-(arc ? .006*j*j:.006*j), angle=arc ? .18*j:.12;
    a.box(tint,.042,.056,.067,0,y,p,angle);
    for(let i=-1;i<=1;i++)a.box(black,.044,.045,.005,0,y,p+i*.016,angle);
    if(j===n-1) a.box(steel,.047,.014,.072,0,y-.024,p-.024*Math.sin(angle),angle);
  }
}

function longGun(g,base,slide,mag) {
  const [finish,fore,len,reach,type]=shapes[g.label];
  const y=.085, muzzle=-reach, compact=g.label==='MAC-10', top=g.label==='P90';
  const magZ=top?-.085:type==='bull' ? .143:compact ? .01:-.136;
  const gripZ=compact ? .14:top ? .179:g.pellets ? .326:Math.min(len-.053,.3);
  grip(base,true,type==='wood'?wood:black);
  stock(base,type,finish);
  base.bevel(finish,.063,.083,len+.062,0,.073,(.062-len)/2);
  const mid=compact?-.099:top?-.127:-(len+.19)/2;
  const span=compact ? .101:top ? .217:len-.179;
  const guard=g.pump?slide:base;
  guard.bevel(fore,.071,.077,span,0,g.pellets ? .047:.069,mid);
  const n=Math.floor(span/.019);
  for(let i=0;i<n;i++) {
    const z=mid+(i-(n-1)/2)*.018;
    guard.box(black,.073,g.pellets ? .047:.014,.008,0,g.pellets ? .051:.079,z);
    if(g.bolt) guard.box(dark,.052,.009,.004,0,.011,z);
  }
  for(const s of [-1,1]){
    for (let i=0;i<3;i++) base.tube(steel,.004,.004,s*.032,.064,.032-i*.067,0,0,along);
    base.box(black,.005,.014,.079,s*.032,.091,-.042);
    slide.box(steel,.007,.011,.053,s*.034,.091,-.039);
  }
  slide.tube(dark,.008,.043,.046,.089,-.018,0,0,along);
  slide.tube(g.bolt?steel:black,g.bolt ? .014:.009,.022,.068,.084,-.018);
  if(g.pellets) {
    barrel(base,black,.019,-.099,muzzle+.056,.03);
    barrel(mag,0xa43425,.012,-.077,-.145,.021);
    barrel(mag,bronze,.013,-.074,-.083,.021);
  } else if(top) {
    mag.bevel(0x926939,.061,.034,.416,0,.125,-.034);
    for(let i=0;i<24;i++) mag.box(0xb99453,.063,.011,.006,0,.124,.144-i*.015);
  } else clip(mag,magZ,g);
  const railY=top ? .151:.119;
  base.bevel(black,.044,.012,.202,0,railY,-.049);
  for(let i=0;i<15;i++) base.box(steel,.046,.006,.007,0,railY+.007,.042-i*.013);
  const lens=g.scope || top || g.label==='S30' || g.label==='M4A1';
  if(lens) optic(base,railY+.057,g.bolt?-.074:-.055,g.scope);
  else irons(base,railY+.016,.021,-len+.018);
  if(g.bolt || g.key===7) for(const side of [-1,1])
    barrel(base,dark,.009,-len+.035,muzzle+.085,.032,.032*side);
  if(g.label==='M4A1')barrel(base,black,.028,muzzle+.168,muzzle+.004,y);
  if(g.label==='AK-47') {
    barrel(base,dark,.013,-len+.035,-len-.093,y+.033);
    base.box(black,.019,.077,.022,0,.114,muzzle+.088);
  }
  return {y,muzzle,grip:gripZ,magZ,sight:railY+(lens ? .105:.029)};
}

function launcher(base,slide,mag) {
  const y=.11;
  grip(base,true,olive);
  barrel(base,olive,.064,.325,-.573,y);
  for(const z of [.32,.23,.105,-.051,-.23,-.412,-.566]) barrel(base,black,.069,z+.013,z-.013,y);
  for(let i=0;i<13;i++) barrel(base,graphite,.066,-.245-i*.012,-.249-i*.012,y);
  barrel(base,rubber,.049,.34,.32,y);
  base.bevel(black,.04,.069,.175,0,.046,-.144);
  base.bevel(olive,.044,.124,.043,0,-.009,-.222);
  slide.box(steel,.032,.031,.073,.052,.11,-.041);
  base.bevel(black,.018,.069,.02,0,.197,-.18);
  irons(base,.232,-.18,-.46);
  base.bevel(black,.018,.063,.023,0,.197,-.46);
  barrel(mag,0xbda354,.067,-.579,-.595,y);
  barrel(mag,graphite,.048,-.592,-.622,y);
  return {y,muzzle:-.624,magZ:-.55,grip:.22,sight:.25};
}

export function makeGun(gun) {
  const base=assembly(), slide=assembly(), mag=assembly();
  const long=gun.key!==2;
  const info=gun.rocket ? launcher(base,slide,mag) : long ? longGun(gun,base,slide,mag) : pistol(gun,base,slide,mag);
  const {y,muzzle}=info, r=gun.rocket ? .041:long ? .018:.014;
  barrel(base,black,r,0,muzzle,y);
  barrel(base,steel,r*1.15,muzzle+.019,muzzle,y);
  barrel(base,0x060607,r*.74,muzzle+.001,muzzle-.001,y);
  const root=new THREE.Group(), moving=slide.finish(), magazine=mag.finish(), tip=new THREE.Object3D();
  root.name=gun.label;
  tip.position.set(0,y,muzzle);
  root.add(base.finish(),moving,magazine,tip);
  return {root,moving,magazine,tip,long,...info};
}

export function animateGun(model,weapon,recoil) {
  const {magazine,moving,long}=model, {gun,reloadPhase:k}=weapon;
  const cycle=(weapon.cooldown||0)/gun.interval;
  const rack=Math.max(0,1-Math.abs(k-.85)/.095);
  const slide=gun.bolt || gun.pump ? Math.max(rack,1-Math.abs(cycle-.57)/.23) : Math.max(rack,recoil);
  moving.position.z=slide*(gun.pump ? .085:long ? .055:.032);
  const travel=Math.min(1,k/.32,Math.max(0,(.64-k)/.14));
  magazine.position.set(0,long?-.23*travel:-.16*travel,0);
  magazine.rotation.z=Math.sin(k*Math.PI)*.23;
  if(gun.label==='P90')magazine.position.y=.185*travel;
  if(gun.rocket)magazine.position.set(0,0,-.23*travel);
  if(gun.pellets)magazine.position.y=-.062*Math.sin(k*Math.PI*4)**2;
  return rack;
}
