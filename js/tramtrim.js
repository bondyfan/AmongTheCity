// Fixed fittings shared by all instances of a section. Dimensions are local
// metres, with the driving end towards -z and the doors on +x.
import { C, MAT_PAINT as P, MAT_GLASS as G, MAT_LAMP as L } from './tramgeometry.js';

const BLACK = 0x14191c, ALLOY = 0xbebdb3, RUBBER = 0x292a29, YELLOW = 0xffb620;
const SIDES = [-1,1];

export function cab(s, classic, edge, out, rake, sill, rim) {
  const front = out < 0;
  const z = (y,d) => edge + out*(d - rake*Math.max(0, y-sill));
  const beam = (a,b,r,col) => s.bar(P,a,b,r,col);
  const panel = (x0,x1,y0,y1,d,col,mat=P,top0=x0,top1=x1) => {
    const a = [x0,y0,z(y0,d)], b = [x1,y0,z(y0,d)], c = [top1,y1,z(y1,d)], e = [top0,y1,z(y1,d)];
    if (front === (x1 > x0)) s.quad(mat,b,a,e,c,col);
    else s.quad(mat,a,b,c,e,col);
  };
  const mask = classic ? C.cream : BLACK;
  const glassTop = classic ? 2.46 : 2.44, glassBottom = classic ? 1.52 : 1.04;
  // Gaskets and the recessed destination box.
  panel(-rim,rim,glassTop,classic ? 2.77 : 2.86,.008,mask,P,-rim*.92,rim*.92);
  panel(-rim,rim,glassTop-.026,glassTop+.025,.015,RUBBER);
  panel(-rim,rim,glassBottom-.046,glassBottom+.025,.017,BLACK);
  if (front) {
    const w = classic ? .636 : .805;
    panel(-w,w,classic ? 2.49 : 2.525,classic ? 2.749 : 2.835,.016,0x353639);
    if (classic) beam([0,1.52,z(1.52,.026)],[0,2.447,z(2.447,.026)],.019,RUBBER);
  }
  for (const sign of SIDES) {
    const x = sign*rim, xt = x*(classic ? .967 : .911);
    beam([x,glassBottom,z(glassBottom,.015)],[xt,glassTop,z(glassTop,.015)],.03,BLACK);
    if (front) {
      // Mirror housings on articulated stays.
      const root = [sign*(classic ? .97 : 1.04),2.37,edge+(classic ? .42 : .72)];
      const tip = [sign*1.377,2.24,edge+(classic ? .16 : .31)];
      beam(root,tip,.023,RUBBER);
      beam(tip,[tip[0],2.08,tip[2]],.018,RUBBER);
      s.box(P,tip[0]-.079,tip[0]+.079,1.855,2.166,tip[2]-.048,tip[2]+.048,classic ? 0x4d4840 : BLACK);
      if (classic || sign===1) {
        const a = classic ? sign*.51 : .61, b = classic ? sign*.23 : -.04;
        beam([a,glassBottom,z(glassBottom,.046)],[b,glassBottom+.36,z(glassBottom+.36,.046)],.012,RUBBER);
        beam([b-.096,glassBottom+.12,z(glassBottom+.12,.057)],
          [b+.159,classic ? 2.23 : 2.07,z(classic ? 2.23 : 2.07,.057)],.014,BLACK);
      }
    }
    const lampColor = front ? C.head : C.tail;
    if (classic) {
      // Pressed round lamp wells, chromed bezels, separate marker lenses.
      s.lathe('z',out,[sign*.496,.989,edge],[
        [0,.163,0x6e1516],[.037,.146,ALLOY],[.052,.124,0x383633],
        [.057,.105,front?0xb7af97:0xac1916,L],[.072,.081,lampColor,L],[.083,0]],20);
      s.lathe('z',out,[sign*.636,1.221,edge],[[.002,.058,ALLOY],[.028,.048,0xff8420,L],[.04,0]],10);
      beam([0,.66,z(.66,.042)],[sign*.73,.66,z(.66,.042)],.069,RUBBER);
      beam([sign*.73,.66,z(.66,.042)],[sign*1.14,.66,z(.66,-.399)],.069,RUBBER);
      beam([0,.703,z(.703,.116)],[sign*.74,.703,z(.703,.116)],.012,ALLOY);
      beam([sign*.74,.703,z(.703,.116)],[sign*1.148,.703,z(.703,-.323)],.012,ALLOY);
    } else {
      // Swept black cheek, projector, amber signal and a blade of light.
      panel(sign*.435,sign*1.022,.5,1.026,.017,BLACK,P,sign*.71,sign*1.022);
      panel(sign*.545,sign*.972,.572,.617,.022,lampColor,L,sign*.568,sign*.972);
      panel(sign*.918,sign*.969,.675,.83,.021,0xff8420,L);
      s.lathe('z',out,[sign*.771,.767,edge],[[.022,.116,0x777878],[.037,.092,RUBBER],
        [.04,.074,lampColor,L],[.052,0]],12);
      panel(sign*.99,sign*1.033,.514,1.05,.023,YELLOW);
      panel(sign*.181,sign*.908,.323,.395,.022,C.metal,P,sign*.237,sign*.953);
    }
  }
  if (classic) {
    panel(-.739,.739,1.36,1.406,.01,ALLOY);
    panel(-.74,.74,.508,.58,.011,0x762323);
    // Buffers and drawgear extend half the one-metre inter-car gap.
    beam([0,.435,edge-out*.4],[0,.435,edge+out*.464],.078,0x433e38);
    const end = edge+out*.46;
    s.box(P,-.147,.147,.343,.524,end-.04,end+.04,RUBBER);
    s.lathe('z',out,[0,.434,end],[[.042,.078,C.metal],[.049,.057,BLACK],[.051,0]],10);
    s.lathe('z',out,[0,1.292,edge],[[.015,.113,ALLOY],[.033,.096,0x9a1f1b],[.034,0]],16);
    for (const sign of SIDES) beam([0,1.292,z(1.292,.049)],[sign*.157,1.332,z(1.332,.049)],.014,ALLOY);
  } else {
    panel(-.991,.991,.241,.336,.013,0x252928);
    panel(-.449,.449,.456,.507,.015,RUBBER);
    panel(-1.021,1.021,.975,1.039,.028,BLACK);
    panel(-.471,.471,.882,.978,.021,BLACK,P,-.73,.73);
    panel(-.35,.35,.742,.785,.02,ALLOY,P,-.44,.44);
    s.lathe('z',out,[0,.777,edge],[[.027,.1,ALLOY],[.04,.086,BLACK],[.041,0]],16);
    for (const side of SIDES) beam([0,.742,z(.742,.052)],[side*.053,.797,z(.797,.052)],.011,ALLOY);
  }
  // Instrument binnacle below the windscreen, with a cab partition behind.
  if (front) {
    const top = glassBottom+.128;
    s.box(P,-.72,.72,glassBottom-.185,top,edge+.135,edge+.72,0x404342);
    s.box(P,-.49,.33,top,top+.085,edge+.227,edge+.51,BLACK);
    s.box(P,-1.08,1.08,glassBottom-.4,2.63,edge+1.655,edge+1.705,0x333333);
    s.box(P,-.216,.216,top-.128,top+.371,edge+1.22,edge+1.339,0x272827);
    // Seated operator, seen in silhouette through the tinted cab glass.
    const head = classic ? 1.982 : 1.75, seat = edge+1.05, coat = 0x283746;
    s.box(P,-.196,.196,head-.589,head-.147,seat-.102,seat+.136,coat);
    s.lathe('z',-1,[0,head,seat],[
      [-.127,.035,0x392c23],[-.032,.128,0x482f20],[.059,.112,0xa36c4f],[.129,.065,0xa36c4f],[.137,0]],10);
    s.box(P,-.058,.058,head-.177,head-.079,seat-.03,seat+.06,0x90624a);
    for (const sign of SIDES) {
      const elbow = [sign*.221,head-.38,seat-.116];
      beam([sign*.174,head-.21,seat],elbow,.067,coat);
      beam(elbow,[sign*.142,top+.055,edge+.599],.044,coat);
    }
  }
}

function door(s, classic, z) {
  const x = classic ? 1.26 : 1.239, w = classic ? .631 : .685, bottom = classic ? .546 : .318;
  const panes = classic ? 4 : 2, width = 2*w/panes;
  const face = (a,b,h,t,d,col,mat=P) => {
    s.quad(mat,[x+d,h,z+b],[x+d,h,z+a],[x+d,t,z+a],[x+d,t,z+b],col);
  };
  s.box(P,x-.098,x,bottom-.035,2.405,z-w-.044,z+w+.044,BLACK);
  for (let j=0; j<panes; j++) {
    const a = j*width-w, b = a+width;
    face(a+.014,b-.014,bottom+.025,2.368,.008,classic ? C.cream : 0x343b3c);
    face(a+.031,b-.031,bottom+.128,2.309,.014,BLACK);
    face(a+.054,b-.054,bottom+.163,2.282,.021,0x66767b);
    face(a+.053,b-.053,bottom+.161,2.284,.026,0x576871,G);
    face(a+.032,b-.032,1.17,classic ? 1.38 : 1.24,.032,classic ? C.cream : C.red);
    if (!classic) face(a+.049,b-.049,1.297,1.316,.035,YELLOW);
  }
  face(-w,w,bottom,bottom+.036,.025,YELLOW);
  face(-w-.055,w+.055,2.378,2.406,.028,ALLOY);
  s.lathe('x',1,[x,1.11,z+w+.095],[[0,.079,BLACK],[.018,.065,YELLOW],[.023,.043,0x359242],[.028,0]],10);
}

export function sides(s, B, sec, mid, front, back, classic) {
  const xa = classic ? 1.25 : 1.23, xb = classic ? 1.217 : 1.19;
  const ya = classic ? 1.52 : 1.04, yb = classic ? 2.474 : 2.46;
  const start = front + (sec.z0===0?1.5:.06), stop = back - (sec.z1===B.len?1.5:.06);
  const doors = B.doors.filter(d=>d>=sec.z0 && d<=sec.z1).map(d=>d-mid);
  const sidePanel = (side, a,b,lo,hi,d,col) => {
    const point = (z,y) => [side*(xa+(xb-xa)*(y-ya)/(yb-ya)+d),y,z];
    const l = side>0?b:a, r = side>0?a:b;
    s.quad(P,point(l,lo),point(r,lo),point(r,hi),point(l,hi),col);
  };
  for (const side of SIDES) {
    const spans = [];
    let left = start;
    if (side>0) for (const z of doors) {
      if (z-.71>left) spans.push([left,z-.71]);
      left = z+.71;
    }
    if (stop>left) spans.push([left,stop]);
    for (const [a,b] of spans) {
      const n = Math.max(1,Math.round((b-a)/(classic ? 1.38 : 1.68)));
      for (let k=0; k<=n; k++) {
        const z = a+(b-a)*k/n, w = classic ? .064 : .041;
        sidePanel(side,z-w-.024,z+w+.024,ya,yb,.008,BLACK);
        sidePanel(side,z-w,z+w,ya,yb,.015,classic ? C.cream : 0x303638);
        if (k===n) continue;
        if (classic) sidePanel(side,z+w,z+(b-a)/n-w,2.168,2.193,.012,ALLOY);
        const px = side*.84;
        s.box(P,px-.18,px+.18,B.floor+.24,B.floor+1.005,z+.25,z+.354,classic ? 0x945036 : 0x684431);
        s.bar(P,[side*.688,B.floor+.27,z+.167],[side*.688,2.582,z+.167],.017,classic ? 0x857867 : YELLOW);
      }
      sidePanel(side,a,b,ya,ya+.041,.013,RUBBER);
      sidePanel(side,a,b,yb-.049,yb,.013,RUBBER);
      const skirt = side*(xa+.006);
      s.box(P,skirt-.014,skirt+.014,classic ? .669 : .339,classic ? .708 : .389,a,b,classic ? ALLOY : RUBBER);
      // Flush access seams and quarter-turn catches.
      for (let z=a+.48;z<b-.14;z+=1.46) {
        const x = side*xa;
        s.box(P,x-.012,x+.012,classic ? .738 : .403,ya-.062,z,z+.012,classic ? 0x8c1d1b : 0x811518);
        s.box(P,x-.019,x+.019,ya-.155,ya-.116,z+.034,z+.12,ALLOY);
      }
    }
    const ledge = side*(xb-.006);
    s.box(P,ledge-.042,ledge+.042,yb+.032,yb+.078,start,stop,classic ? C.cream : BLACK);
    for (let i=0;i<6;i++) {
      const x = side*(xa+.01), z = start+.899;
      s.box(P,x-.009,x+.009,ya-.421+i*.039,ya-.402+i*.039,z,z+.44,0x422a27);
    }
  }
  for (const z of doors) door(s,classic,z);
  s.box(P,-1.086,1.086,B.floor-.1,B.floor,start,stop,0x545353);
  s.box(P,-1.093,1.093,2.637,2.72,start,stop,0x8d877c);
  if (classic) s.box(P,-.82,.82,.262,.567,-2.36,2.39,C.dark);
}

export function rooftop(s, B, sec, classic) {
  const h = B.roof;
  if (sec.type==='A'||sec.type==='C'||classic) {
    const a = classic ? 2.32 : -2.52, b = classic ? 4.37 : 2.52, w = classic ? .584 : .812;
    s.box(P,-w,w,h-.113,h+.155,a,b,0x8e8e89);
    s.box(P,-w+.025,w-.025,h+.155,h+.201,a+.038,b-.038,0xc0c0b9);
    for (let j=0;j<10;j++) {
      const z = a+.137+j*.102;
      s.box(P,-w+.098,w-.098,h+.202,h+.207,z,z+.049,0x505150);
    }
    if (!classic) for (const side of SIDES) {
      const x = side*.985;
      s.box(P,x-.064,x+.064,h-.385,h+.121,-3.12,3.12,C.white);
      s.box(P,x-.066,x+.066,h+.085,h+.133,-3.12,3.12,C.red);
      for (let j=0;j<4;j++) s.box(P,x-.067,x+.067,h-.156+.051*j,h-.129+.051*j,-1.9,-.08,C.metal);
    }
  }
  if (sec!==B.sections[B.pantograph.section]) return;
  for (const side of SIDES) for (const z of [-.815,.815]) {
    const x = side*.49;
    s.box(P,x-.069,x+.069,h-.108,h+.164,z-.079,z+.079,0x743c28);
    s.box(P,x-.097,x+.097,h+.058,h+.09,z-.101,z+.101,C.dark);
  }
  s.box(P,-.661,.661,h+.153,h+.25,-1.082,1.082,C.metal);
}
