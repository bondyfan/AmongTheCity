// FD two-seater. Axle centres are the longitudinal datum. The waist pulls
// in behind the front arches and grows out again over the driven wheels.
import * as T from 'three';
import { Soup, ellipse, rect, rrect } from './carbody.js';
import { mergeBody } from './carmerge.js';

export const rx7 = {
  len: 4.32, wid: 1.86, axle: 1.213, wheelR: .319, wheelW: .256,
  accel: 11.6, vmax: 78, grip: 9.18, mass: 1.245, driveRear: 1, cgH: .445, brakeK: 1.11,
  brand: 'mazda', badgeF: { size: .086, y: .466 }, badgeR: { size: .107, y: .68 },
  plateF: .354, plateR: .476,
  exhaust: [.562,.24,2.1865],
  hull: { sh: .86, bw: .945, yA: .33, yB: .79, sts: [
    [-2.197,.141,.434,.729], [-2.137,.113,.516,.863], [-1.964,.105,.576,.937],
    [-1.65,.115,.627,.981], [-1.21,.105,.676,.999], [-.81,.101,.744,.964],
    [-.615,.101,.777,.95], [.02,.099,.78,.947], [.68,.104,.805,.971],
    [1.207,.11,.843,1], [1.64,.124,.848,.991], [1.94,.148,.85,.96],
    [2.089,.188,.814,.898], [2.123,.227,.768,.807],
  ] },
  green: { baseW: .878, topW: .666, sts: [
    [-.615,.777,.79], [.172,.781,1.176], [.548,.798,1.218],
    [.635,.804,1.214], [.83,.816,1.183], [1.826,.849,.859],
  ], segs: ['gp','pg','pp','pg','gp'] },
};
export const rx7Style = {
  wheel: 'bronze6', archGap: .027, sweepF: .209, sweepLenF: .65, sweepR: .123,
  crease: .805, fender: .069, crown: .029, ridge: .034, beltIn: .891,
};

const finish = (hex,r,m) => ({ c:new T.Color(hex).toArray(), r, m });
const carbon = finish(0x22232b,.235,.45);
const smoked = finish(0x160e16,.107,.33);
const titanium = finish(0x6a718b,.19,.91);
const honey = finish(0xd99c56,.24,.68);
const fin = finish(0x474852,.4,.7);
const black = finish(0x09090d,.42,.18);
const glass = finish(0x778497,.08,.82);
const pearl = finish(0xd7dfea,.14,.81);
const sides = { mirror:true, h:.051, hu:.043 };
const axisZ = -1.545;

export function mazdaBadge(g) {
  g.beginPath();
  g.ellipse(64,64,57,45,0,0,Math.PI*2);
  g.fillStyle='#11151c'; g.fill();
  g.lineWidth=8; g.strokeStyle='#e2e7ec'; g.stroke();
  g.beginPath();
  g.moveTo(11,47);
  g.bezierCurveTo(35,51,46,52,64,75);
  g.bezierCurveTo(82,52,93,51,117,47);
  g.quadraticCurveTo(86,65,64,97);
  g.quadraticCurveTo(42,65,11,47);
  g.fillStyle='#c8cdd8'; g.fill();
}

// Clip the decal to its chrome perimeter, particularly over the black tail.
export function mazdaOvals(S) {
  const positions=[], uvs=[];
  for(const rear of [false,true]) {
    const {size,y}=rear?rx7.badgeR:rx7.badgeF;
    const p=S.facePoint(y,rear);
    const geo=new T.CircleGeometry(size*.468,24).scale(1,.79,1);
    if(!rear) geo.rotateY(Math.PI);
    geo.rotateX(rear ? Math.atan2(-p.ny,p.nz) : Math.atan2(p.ny,-p.nz)).translate(0,y+.012*p.ny,p.z+.012*p.nz);
    const {position,uv}=geo.toNonIndexed().attributes;
    positions.push(...position.array);
    for(let i=0;i<uv.count;i++) uvs.push(.5+.936*(uv.getX(i)-.5),.5+.746*(uv.getY(i)-.5));
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  geometry.computeVertexNormals();
  return geometry;
}

// Both pods share one pivot and one draw. Make the lids from the actual
// bonnet skin so that they sit flush when parked. The optics are mounted
// in the raised frame and turn with the lids into the nose on closing.
const lift = .566;
let pods;
function lights(S) {
  const panel=new Soup(), trim=new Soup(true), beams=new Soup();
  beams.g=[];
  const baseY=S.topAt(axisZ,.57);
  const local=(geo,x,y,z)=>geo.translate(x,y,z).rotateX(-lift);
  for (const side of [-1,1]) {
    const x=side*.561, rows=[];
    for (let i=0;i<=6;i++) {
      const row=[], t=i/6, z=axisZ-.337*t;
      for(let j=0;j<=6;j++) {
        const u=(j-3)/3, px=x+side*u*(.147-.012*t);
        const point=[px,S.topAt(z,px)+.008,z];
        S.warp(point);
        row.push(panel.v(px,point[1]-baseY,point[2]-axisZ));
      }
      if(i) for(let j=1;j<=6;j++) panel.quad(rows[i-1][j-1],row[j-1],row[j],rows[i-1][j],0,1,0);
      rows.push(row);
    }
    const a=rows[0], b=rows[6];
    for(const j of [0,6]) {
      const pt=k=>trim.v(...panel.p.slice(k*3,k*3+3),null,black);
      const bottom=trim.v(panel.p[3*b[j]],panel.p[3*b[j]+1]-.178,panel.p[3*b[j]+2]+.12,null,black);
      for(let k=0;k<6;k++) trim.tri(pt(rows[k][j]),pt(rows[k+1][j]),bottom,(j?1:-1)*side,0,0);
    }
    // Shallow, radiused rectangular reflector with two projector barrels.
    const tip=new T.Vector3().fromArray(panel.p,b[3]*3).applyAxisAngle(new T.Vector3(1,0,0),lift);
    const y=tip.y-.099, z=tip.z+.014;
    // Let the fascia buckle with the lenses. The recessed skirt continues
    // under the bonnet even when an impact has lifted the upper edge.
    trim.add(local(new T.BoxGeometry(.264,.14,.054,6,3),x,y,z+.011),black);
    trim.add(local(new T.BoxGeometry(.258,.098,.052,6,2),x,y-.105,z+.027),black);
    for(const s of [-1,1]) {
      const r=s<0 ? .051 : .041, px=x+s*side*.061;
      const lens=(radius,depth)=>local(new T.CylinderGeometry(radius,radius,.012,16)
        .rotateX(Math.PI/2),px,y,depth);
      trim.add(lens(r+.009,z-.017),fin);
      trim.add(lens(r+.005,z-.022),pearl);
      trim.add(lens(r,z-.026),glass);
      beams.add(lens(r*.76,z-.031),null,s<0 ? .22 : .88);
    }
  }
  return mergeBody([{geo:panel.build(),kind:'paint'},{geo:trim.build(),kind:'detail'},{geo:beams.build(),kind:'head'}]);
}

// Crush both ends of the hinge travel in the bonnet's frame. Only the
// damaged car owns these positions. A garage repair swaps the geometry.
const dents=new WeakMap();
function dentLights(rest,bend) {
  const pose=angle=>{
    const pos=new T.BufferAttribute(rest.slice(),3);
    pos.applyMatrix4(new T.Matrix4().makeRotationX(angle).setPosition(this.position));
    return {pos,base:pos.array.slice()};
  };
  const d=dents.get(this.geometry) ?? {rest,down:pose(0),up:pose(lift)};
  const down=bend(d.down.pos,d.down.base), up=bend(d.up.pos,d.up.base);
  if (!down && !up) return false;
  dents.set(this.geometry,d);
  applyDents(this,d);
  return true;
}

function applyDents(pair,{rest,down,up}) {
  // Only the displacement is blended. Rotate it back into hinge space so
  // changing the switch never swings a crushed panel out of the bonnet.
  const a=pair.rotation.x, t=a/lift, c=Math.cos(a), s=Math.sin(a);
  const delta=i=>(1-t)*(down.pos.array[i]-down.base[i])+t*(up.pos.array[i]-up.base[i]);
  const p=pair.geometry.attributes.position;
  for (let i=0;i<p.count;i++) {
    const j=i*3, y=delta(j+1), z=delta(j+2);
    p.setXYZ(i,rest[j]+delta(j),rest[j+1]+c*y+s*z,rest[j+2]-s*y+c*z);
  }
}

export function mountRX7Lights(near,dress,S) {
  const pair=new T.Mesh(pods ??= lights(S),dress.hulls[0].material);
  pair.name='rx7-headlights';
  pair.position.set(0,S.topAt(axisZ,.57),axisZ);
  pair.rotation.x=lift;
  pair.castShadow=pair.receiveShadow=true;
  pair.deformHull=dentLights;
  dress.hulls.push(pair);
  near.add(pair);
  if(dress.state) dress.state.rx7Lights=pair;
}

export function moveRX7Lights(state,dt) {
  const pair=state.rx7Lights;
  const target=(pair.userData.headlights ?? state.lit)?lift:0;
  if (pair.rotation.x===target) return;
  pair.rotation.x+=Math.max(-2.2*dt,Math.min(2.2*dt,target-pair.rotation.x));
  const g=pair.geometry, d=dents.get(g);
  if (!d) return;
  applyDents(pair,d);
  g.attributes.position.needsUpdate=true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
  if (g.boundingBox) g.computeBoundingBox();
}

function nose(c,{M,plinth,box}) {
  const {d,put,detail:D}=c;
  // Central intercooler and two outboard ducts with their own brake feeds.
  d('front',[[-.443,.17],[.443,.17],[.517,.355],[.456,.381],[-.456,.381],[-.517,.355]],M.liner);
  d('front',[[.531,.185],[.737,.203],[.778,.349],[.71,.369],[.585,.345]],black,sides);
  d('front',[[.488,.392],[.686,.391],[.772,.444],[.751,.482],[.603,.469],[.484,.441]],M.lens,sides);
  put(c.head,'front',[[.507,.41],[.62,.407],[.689,.433],[.521,.432]],null,{...sides,eps:.011,gate:.64});
  d('front',[[.665,.409],[.712,.419],[.753,.453],[.731,.467],[.681,.446]],M.amber,{...sides,eps:.01});
  put(c.indicator,'front',[[.666,.41],[.714,.421],[.751,.45],[.733,.466],[.682,.445]],null,{eps:.019});
  plinth(c,false,rx7.plateF,.54,.127);
  // A full width curved lip wrapping the lower edge of the nose.
  d('front',[[-.79,.154],[.79,.154],[.789,.195],[.542,.153],[.409,.163],[-.409,.163],[-.542,.153],[-.789,.195]],carbon,{eps:.016});
  d('top',[[-.358,-2.046],[.358,-2.046],[.398,-1.532],[.572,-.654],[-.572,-.654],[-.398,-1.532]],carbon,
    {h:.066,hu:.07,eps:.007});
  c.near(()=>{
    for(let i=0;i<6;i++) {
      const y=.188+i*.022;
      d('front',rect(-.414,y,.414,y+.008),fin,{eps:.009,hu:.065});
    }
    for (const s of [-1,1]) {
      D.add(box(.095,.038,.482,s*.805,.131,-1.847,s*.28),carbon);
      for(let j=0;j<3;j++) {
        const z=-1.372+j*.121;
        d('top',[[s*.069,z],[s*.369,z+.055],[s*.377,z+.117],[s*.077,z+.068]],M.liner,{eps:.012,hu:.055});
        d('top',[[s*.072,z],[s*.37,z+.056],[s*.373,z+.074],[s*.073,z+.019]],fin,{eps:.016,hu:.054});
      }
      d('top',rect(s*.421,axisZ-.342,s*.699,axisZ-.335),black,{eps:.007});
      for(let i=0;i<3;i++) {
        const x=s*(.603+i*.046);
        d('front',[[x,.201],[x+s*.011,.201],[x+s*.036,.337],[x+s*.025,.337]],fin,{eps:.009,h:.035});
      }
    }
    d('side',ellipse(-1.72,.487,.062,.015,10),M.amber,sides);
  });
}

function rear(c,{M,plinth,box,cylZ}) {
  const {d,put,detail:D}=c;
  const housing=[[0,.586],[.396,.569],[.706,.56],[.802,.593],[.829,.697],[.751,.762],[.49,.78],[0,.751]];
  d('rear',housing,smoked,{...sides,shotPart:'tail'});
  for(const x of [.427,.634]) {
    d('rear',ellipse(x,.666,.099,.09,18),M.ruby,{...sides,eps:.009,shotPart:'tail'});
    put(c.tail,'rear',ellipse(x,.666,.085,.075,c.lod?9:18),null,{...sides,eps:.013,gate:.65});
    if(c.lod)continue;
    d('rear',ellipse(x,.666,.058,.052,16),smoked,{...sides,eps:.017});
    put(c.brake,'rear',ellipse(x,.666,.048,.042,14),null,{...sides,eps:.02});
  }
  d('rear',rrect(.751,.616,.795,.697,.017,2),M.amber,{...sides,eps:.013});
  put(c.indicator,'rear',rect(.752,.616,.796,.696),null,{eps:.021});
  d('rear',rrect(-.307,.393,.307,.556,.039,3),black);
  plinth(c,true,rx7.plateR);
  d('rear',[[-.749,.237],[.749,.237],[.631,.343],[-.631,.343]],carbon);
  // Two swept pylons, a shallow aerofoil and two vertical end plates.
  for (const s of [-1,1]) {
    D.add(box(.039,.248,.097,s*.555,.946,1.929,0,.49),carbon);
    D.add(box(.016,.095,.266,s*.824,1.067,2.002,0,-.134),carbon);
    c.near(()=>{
      D.add(box(.088,.032,.162,s*.555,.85,1.899),black);
      D.add(box(.017,.009,.192,s*.825,1.074,2.007,0,-.14),honey);
    });
  }
  const blade=new T.SphereGeometry(1,c.lod?10:22,c.lod?4:8);
  const pos=blade.attributes.position;
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    pos.setXYZ(i,Math.sign(x)*Math.min(.824,Math.abs(x)*1.12),1.061+.024*y+.018*z+.018*x*x,
      1.999+.132*z+.018*x*x);
  }
  D.add(blade,carbon);
  c.near(()=>{
    for(let k=-2;k<=2;k++) D.add(box(.021,.088,.225,k*.18,.224,2.019,0,.23),black);
    const [x,y,z]=c.K.exhaust;
    D.add(cylZ(.082,.201,x,y,z-.1065,22),titanium);
    D.add(cylZ(.078,.039,x,y,z-.0215,22),M.satin);
    D.add(cylZ(.069,.019,x,y,z-.0095,22),M.liner);
    d('rear',rrect(.233,.657,.303,.68,.007,2),pearl,{...sides,eps:.012});
    d('rear',rect(-.22,.795,.22,.811),M.ruby,{eps:.012});
    put(c.brake,'rear',rect(-.201,.795,.201,.811),null,{eps:.017});
  });
}

export function dressRX7(c,T) {
  const {M}=T;
  const gh=T.greenhouse(c,{screenTop:.948,sideStart:.13,sideMax:1.425,sideEnd:.085,backTop:.045,backEnd:.067});
  T.flanks(c,gh,{lines:[-.51,.655],handles:[],mirrorS:.84,mirrorMat:carbon,mirrorY:.068,sill:.047});
  T.wipers(c,gh);
  nose(c,T);
  rear(c,T);
  // Front arch pressure vents, recessed pillar pulls and sculpted sills.
  c.d('side',[[-.839,.305],[-.69,.374],[-.567,.645],[-.817,.574]],black,sides);
  c.d('side',[[.335,.259],[.64,.314],[.85,.539],[.78,.297],[.669,.21]],carbon,sides);
  c.near(()=>{
    c.d('side',[[.58,.837],[.623,.839],[.643,.961],[.616,.951]],M.satin,{...sides,eps:.015});
    c.d('side',[[.579,.849],[.606,.851],[.626,.946],[.597,.937]],black,{...sides,eps:.019});
    c.d('side',[[-.79,.38],[-.774,.396],[-.691,.597],[-.719,.591]],fin,{...sides,eps:.012});
    c.d('side',[[-.844,.164],[.614,.164],[.712,.203],[.535,.192],[-.838,.181]],carbon,{...sides,eps:.018,hu:.16});
    c.d('side',[[.131,.186],[.535,.195],[.698,.211],[.589,.212]],honey,{...sides,eps:.023});
    c.d('side',ellipse(1.532,.731,.071,.071,20),black,{eps:.005});
    c.put(c.paint,'side',ellipse(1.532,.731,.064,.064,20),null,{eps:.011});
  });
}
