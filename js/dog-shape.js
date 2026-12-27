import { BufferGeometry, Color, Float32BufferAttribute, Uint8BufferAttribute } from 'three';
import { JOINT as J } from './dog-rig.js';
import { shepherdShape } from './dog-shepherd.js';

// Each section is [centre x,y,z, half width, half depth, joint, optional dye].
// Negative dyes scale the dog's coat. Positive ones are fixed sRGB markings.
const WHITE = 0xf3ebdb, BLACK = 0x171415, TAN = 0xb96c35, LIP = 0x26181a;
const DOWN = [0,1], BACK = [1,0], NECK = [-.705,-.71];

// Subdivide the profiles only at close range. At a hinge the inserted
// section shares both bones, even if they are far apart in the pose table.
function rounded(profile) {
  const sections = [];
  for (let i=0; i<profile.length-1; i++) {
    const a=profile[i], b=profile[i+1], prev=profile[i-1] ?? a, next=profile[i+2] ?? b;
    const mid = a.slice();
    for (let j=0; j<5; j++) mid[j] = (9*(a[j]+b[j])-prev[j]-next[j])/16;
    if (Number.isInteger(a[5]) && Number.isInteger(b[5])) mid[7] = b[5];
    else mid[5] = .5*(a[5]+b[5]);
    sections.push(a,mid);
  }
  sections.push(profile.at(-1));
  return sections;
}

export function dogShape(rig, close, breedKey) {
  if (breedKey === 'large') return shepherdShape(rig,close);
  const { y, width:w, neck:r, front:f, rear:b, hy, hz, cheek:c, muzzle:m, low, small, bull } = rig;
  const positions=[], colors=[], joints=[], weights=[], uv=[], indices=[], zones=[];
  const color = new Color();
  const N = close ? 18 : 6, S = close ? 10 : 5;
  const breed = bull ? 1 : small ? 2 : 3;
  const smooth = rings => close ? rounded(rings) : rings;
  function loft(rings, dye, axis=BACK, n=S, rough=.87, zone=0) {
    const start = positions.length/3;
    for (let i=0; i<rings.length; i++) {
      const [x,y,z,rx,ry,bone,col=dye,other] = rings[i];
      for (let j=0; j<n; j++) {
        const a = j * 2 * Math.PI / n, d = Math.sin(a)*ry;
        const X = x+Math.cos(a)*rx, Y = y+axis[0]*d, Z = z+axis[1]*d;
        if (col < 0) color.setScalar(-col);
        else color.setHex(col);
        positions.push(X,Y,Z);
        colors.push(color.r,color.g,color.b);
        uv.push(+(col<0),rough);
        zones.push(zone);
        const id = Math.floor(bone), blend = other != null ? .5 : bone-id;
        joints.push(id, other ?? (blend ? id+1 : 0), 0, 0);
        weights.push(1-blend, blend, 0, 0);
        if (i) {
          const v = start + i*n + j, next = j===n-1 ? v+1-n : v+1;
          indices.push(v-n,next-n,v, v,next-n,next);
        }
      }
    }
    const end = start+(rings.length-1)*n;
    for (let j=1; j<n-1; j++) indices.push(start,start+j+1,start+j, end,end+j,end+j+1);
  }
  function oval(bone, dye, x,y,z, rx,ry,rz, n=S, rough=.87) {
    const sections = [], count = n>7 ? 7 : close ? 5 : 3;
    for (let i=0; i<count; i++) {
      const a = (i/(count-1)-.5)*2.72;
      sections.push([x,y,z+rz*Math.sin(a),rx*Math.cos(a),ry*Math.cos(a),bone]);
    }
    loft(sections,dye,BACK,n,rough);
  }

  const depth = bull ? .166 : low ? .128 : .132;
  const body = [
    [0,y+.016,f-.144,w*.27,depth*.37,0],
    [0,y,f-.104,w*.76,depth*.82,0],
    [0,y,f,w,depth,0],
    [0,y,f+.105,w*.97,depth*.95,.08],
    [0,y+.012,0,w*.84,depth*.79,.42],
    [0,y+.029,b-.124,w*.70,depth*.65,.78],
    [0,y+.009,b,w*.83,depth*.85,1],
    [0,y,b+.095,w*.68,depth*.73,1],
    [0,y+.008,b+.139,w*.3,depth*.39,1],
  ];
  loft(smooth(body),-1,BACK,N,.87,breed);
  const neckRing = (t,size,bone) => [0,y+t*(hy-y),f+t*(hz-f),size,size,bone];
  loft(smooth([neckRing(-.04,w*.75,0),neckRing(.19,w*.94,0),neckRing(.46,r*1.04,2),
    neckRing(.67,r*.98,2),neckRing(.92,r*.92,2)]),small ? WHITE : -1,NECK,N);
  const leather = low ? 0x197777 : small ? 0x195795 : 0xa5291d;
  loft([neckRing(.49,r*1.09,2),neckRing(.65,r*1.06,2)],leather,NECK,N,.65);
  if (close) {
    for (const t of [.49,.64]) {
      const size = r*(t<.5 ? 1.095 : 1.065);
      loft([neckRing(t,size,2),neckRing(t+.011,size,2)],0x3e201a,NECK,N,.65);
    }
    const {collarY:cy,collarZ:cz} = rig;
    for (const side of [-1,1]) for (const a of [-.47,0,.47]) {
      const offset = Math.sin(a)*r*.77;
      oval(J.neck,0xe3b865,side*Math.cos(a)*r*1.069,cy+offset,cz+offset,.006,.007,.007,6,.22);
    }
    oval(J.neck,0xd19a48,0,cy-r*.88,cz-r*.89,.017,.021,.006,9,.29);
    oval(J.neck,0xba955d,0,cy+r*.75,cz+r*.78,.018,.009,.009,7,.28);
  }

  // Broad cheeks stop abruptly at the bull's muzzle. The hound has a
  // shallow stop and a long narrowing bridge.
  const face = (z,dy,rx,ry) => [0,hy+dy,hz+z,c*rx,ry,J.head];
  loft(smooth([face(-.12,-.015,.45,.039),face(-.087,-.005,.79,.07),
    face(-.053,-.003,.98,bull ? .102 : .093),face(.002,.001,1.04,bull ? .111 : .097),
    face(.056,.009,.89,.091),face(.094,.004,.62,.067),face(.114,.004,.24,.029)]),
    -1,BACK,N,.88,breed+3);
  const snout = bull ? .082 : .05, chin = low ? TAN : WHITE;
  loft(smooth([face(-m,-.019,snout/c*.54,.024),face(-m+.022,-.021,snout/c*.89,.038),
    face(-m+.06,-.017,snout/c,.042),face(-.097,-.015,snout/c*1.08,.054),
    face(-.058,-.017,.8,.064)]),chin,BACK,N,.87,low ? 7 : 0);
  const noseW = bull ? .043 : .031;
  loft([face(-m-.021,-.006,noseW/c*.72,.017),face(-m-.01,-.002,noseW/c,.026),
    face(-m+.016,-.001,noseW/c*.81,.022)],BLACK,BACK,S,.37);
  // The bridge of soft tissue closes the gap as the lower jaw swings.
  const jaw = (z,h,w,v,bone=J.jaw) => [0,hy+h,hz+z,snout*w,v,bone];
  loft([jaw(-m+.011,-.055,.44,.009),jaw(-m+.048,-.054,.88,.014),
    jaw(-.091,-.051,.91,.023,3.54),jaw(-.047,-.044,.95,.03,3.25)],LIP,BACK,S,.63);
  loft(smooth([jaw(-m+.014,-.068,.43,.009),jaw(-m+.038,-.071,.78,.017),
    jaw(-.101,-.071,.83,.021),jaw(-.034,-.057,1,.031)]),chin,BACK,S);
  if (close) {
    oval(J.jaw,0xd46671,0,hy-.045,hz-m*.754,snout*.51,.011,m*.231,9,.54);
    for (const side of [-1,1]) {
      oval(J.head,0x080606,side*noseW*.57,hy-.003,hz-m-.019,noseW*.23,.007,.004,7,.59);
      oval(J.head,chin,side*snout*.48,hy-.035,hz-m+.051,snout*.57,bull ? .036 : .026,.054);
      for (let i=0;i<3;i++) {
        oval(J.head,0x51362b,side*snout*(.94+.06*i),hy-.034+.006*(i%2),hz-m+.026+.011*i,.0026,.0023,.0026,5);
      }
      loft([[side*snout*.72,hy-.052,hz-m+.056,.006,.007,J.head],
        [side*snout*.71,hy-.073,hz-m+.061,.001,.002,J.head]],0xead8bb,DOWN,6,.53);
    }
  }
  for (const side of [-1,1]) {
    const ear = side<0 ? J.earL : J.earR;
    const e = (x,h,z,rx,rz)=>[side*x,hy+h,hz+z,rx,rz,ear];
    if (low) loft(smooth([e(.067,.074,.027,.02,.034),e(.085,.04,.034,.025,.060),
      e(.103,-.042,.042,.016,.075),e(.102,-.121,.039,.014,.063),
      e(.093,-.159,.03,.009,.025)]),-.78,DOWN);
    else if (small) loft(smooth([e(.096,.169,.004,.007,.006),e(.092,.13,.017,.024,.017),
      e(.069,.082,.026,.041,.027),e(.06,.046,.024,.036,.031)]),-.71,DOWN);
    else loft(smooth([e(.115,.126,.041,.009,.01),e(.12,.115,.032,.032,.027),
      e(.119,.086,.031,.047,.034),e(.103,.061,.041,.036,.031)]),-.86,DOWN);
    if (close && !low) {
      if (small) loft([e(.098,.154,0,.003,.005),e(.09,.119,-.002,.016,.005),
        e(.078,.079,.001,.022,.008)],0x865043,DOWN);
      else loft(smooth([e(.125,.12,.028,.023,.02),e(.147,.104,.018,.033,.029),
        e(.164,.066,.005,.021,.022),e(.158,.04,-.011,.008,.009)]),-.66,DOWN);
    }
    const X = side*c*.578, Z = hz-.087;
    oval(J.eyes,BLACK,X,hy+.017,Z,.024,.017,.015,S,.26);
    if (low) oval(J.head,TAN,X,hy+.049,Z+.011,.019,.01,.015);
    if (close) {
      if (!low) oval(J.head,-.93,X,hy+.039,Z+.025,.031,.018,.019);
      oval(J.eyes,0x985c28,X+side*.003,hy+.017,Z-.007,.014,.014,.01,9,.21);
      oval(J.eyes,0x100c0b,X+side*.005,hy+.017,Z-.011,.01,.011,.009,8,.18);
      oval(J.eyes,0xfffcf4,X+side*.007,hy+.023,Z-.018,.0035,.0035,.0035,6,.22);
    }
  }
  for (let i=0; i<4; i++) {
    const hind = i>=2, side = i%2 ? 1 : -1, leg = J.leg + 3*i;
    const z = hind ? b : f, x = side*w*(hind ? .57 : .63);
    const thick = bull ? .045 : .032, toe = low ? TAN : WHITE;
    const ring = (h,dz,size,depth,bone,paint) => [x,h,z+dz,thick*size,thick*depth,bone,paint];
    loft(smooth([[x*.5,y+.094,z,.016,.026,+hind],
      [x*.76,y+.045,z,thick*1.14,thick*1.54,+hind],
      ring(y-.019,0,1.49,hind ? 2.45 : 1.99,+hind),
      ring(y*.74,hind ? -.033 : .013,1.32,hind ? 2.02 : 1.62,leg),
      ring(y*.55,hind ? -.02 : .024,.99,1.23,leg),
      ring(y*.38,hind ? .038 : .012,.78,.9,leg+1,hind && low ? TAN : undefined),
      ring(.067,hind ? .036 : .002,.69,.76,leg+1.79,toe),
      ring(.034,hind ? .027 : -.01,.86,.97,leg+2,toe)]),small ? WHITE : -.94,DOWN,S,.87,small && hind ? 2 : 0);
    const pawZ = z+(hind ? .014 : -.02);
    oval(leg+2,toe,x,.029,pawZ,thick*1.15,.029,thick*1.46);
    if (close) for (const j of [-1,0,1]) {
      oval(leg+2,toe,x+j*thick*.61,.022,pawZ-thick*(1.12-.13*Math.abs(j)),thick*.45,.022,thick*.73,7);
    }
  }
  const tail = (h,z,size,bone,dye) => [0,y+.064+h,b+.102+z,size,size,bone,dye];
  loft(smooth([tail(-.008,-.024,.029,J.tail),tail(.004,.046,.026,J.tail),
    tail(small ? .069 : -.009,small ? .096 : .117,.022,8.28),
    tail(small ? .16 : low ? .024 : -.062,small ? .124 : .231,.015,8.77,small ? WHITE : undefined),
    tail(small ? .229 : low ? .118 : -.058,small ? .127 : .334,.005,J.tip,small ? WHITE : undefined)]),
    -.81,small ? [.56,-.83] : BACK,S);

  const g = new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(positions,3));
  g.setAttribute('color',new Float32BufferAttribute(colors,3));
  g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  g.setAttribute('feature',new Float32BufferAttribute(zones,1));
  g.setAttribute('skinIndex',new Uint8BufferAttribute(joints,4));
  g.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
