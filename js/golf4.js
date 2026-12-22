// Five-door Golf IV, circa 2002. The axles sit at +/-1.256 m. The bumper
// overhang is longer at the front. Keep the rear glass ahead of the hatch.
import * as THREE from 'three';
import { ellipse, rect, rrect } from './carbody.js';

export const golf4 = {
  len: 4.15, wid: 1.74, wheelR: .312, axle: 1.256,
  accel: 5.25, vmax: 53, grip: 7.7, mass: 1.19, driveRear: 0,
  brand: 'vw', badgeF: { size: .138, y: .619 }, badgeR: { size: .105, y: .828 },
  plateF: .415, plateR: .60,
  hull: { sh: .86, bw: .92, yA: .33, yB: .79, sts: [
    [-2.14,.28,.625,.74], [-2.06,.20,.729,.88], [-1.76,.165,.784,.951],
    [-1.24,.146,.826,.989], [-.72,.146,.865,1], [.57,.146,.889,1],
    [1.32,.15,.916,.992], [1.82,.177,.923,.966], [1.978,.216,.915,.913], [2.01,.26,.893,.815],
  ] },
  green: { baseW: .89, topW: .72, sts: [
    [-.79,.865,.89], [-.055,.875,1.389], [.24,.883,1.422],
    [.36,.888,1.423], [1.487,.915,1.399], [1.938,.916,.948],
  ], segs: ['gp','pg','pp','pg','gp'] },
};
export const golfStyle = {
  wheel: 'multi', sweepF: .136, sweepR: .065, archGap: .041, crease: .796,
  crown: .021, ridge: .018, fender: .032,
};

export function volkswagenBadge(g, disc, ring) {
  disc(63, '#0f1621');
  ring(57, 8, '#d6dbe2');
  g.beginPath();
  g.moveTo(42,16); g.lineTo(62,57); g.lineTo(66,57); g.lineTo(86,16);
  g.moveTo(14,42); g.lineTo(41,104); g.lineTo(44,104); g.lineTo(63,71);
  g.lineTo(65,71); g.lineTo(84,104); g.lineTo(87,104); g.lineTo(114,42);
  g.lineWidth = 10;
  g.strokeStyle = '#e0e5eb';
  g.stroke();
  ring(51, 2, '#87919b');
}

export function dressGolf(c, T) {
  const { M } = T;
  const gh = T.greenhouse(c, { sideMax: 1.416, sideEnd: .21, backEnd: .045, backTop: .092 });
  T.flanks(c, gh, { sill: .042, mirrorS: .91, rearLine: -.065, handleDrop: .092 });
  T.wipers(c, gh);
  const pair = { mirror: true, h: .043, hu: .04 };
  // Mouldings run through the bumper corners at the door rubbing strip.
  c.d('side', rrect(-.865,.442,.859,.494,.021,2), M.dark, { mirror: true, hu: .24, eps: .008 });
  for (const face of ['front','rear']) {
    c.d(face, rrect(-.742,.454,.742,.508,.024,2), M.dark, { eps: .006, hu: .068 });
    c.d(face, rrect(-.7,.263,.7,.312,.019,2), M.rubber);
  }
  c.d('front', [[-.36,.534],[.36,.534],[.407,.702],[-.407,.702]], M.gloss);
  for (const y of [.569,.625,.677]) {
    const w = .36 + (y-.54)*.28;
    c.put(c.paint,'front',rect(-w,y,w,y+.017),null,{eps:.009,hu:.062});
  }
  c.d('front', rrect(-.423,.29,.423,.361,.02,2), M.gloss,{eps:.009});
  c.d('front', rrect(.458,.295,.695,.366,.022,2), M.gloss,{...pair,eps:.009});
  T.plinth(c,false,c.K.plateF);
  T.plinth(c,true,c.K.plateR);

  // The two round reflectors sit in a single wraparound clear housing.
  const housing = [[.385,.542],[.705,.551],[.762,.57],[.748,.676],[.713,.699],[.41,.7]];
  c.d('front',housing,M.lens,pair);
  c.d('front',[[.402,.554],[.703,.56],[.745,.577],[.725,.674],[.704,.687],[.424,.689]],
    M.satin,{...pair,eps:.008,shotPart:'head'});
  for (const [x,r] of [[.486,.054],[.633,.065]]) {
    c.near(()=>{
      for(const [scale,mat,eps] of [[1,M.gloss,.01],[.89,M.chrome,.012],[.64,M.mirror,.014]]) {
        c.d('front',ellipse(x,.622,r*scale,r*scale),mat,{...pair,eps,shotPart:'head'});
      }
    });
    c.put(c.head,'front',ellipse(x,.622,r*.56,r*.56,c.lod?8:14),null,{...pair,eps:.017,gate:1});
  }
  c.put(c.indicator,'front',ellipse(.716,.608,c.lod ? .031 : .017,.035,10),null,{eps:.019});
  c.put(c.indicator,'rear',rect(.503,.742,.757,.791),null,{eps:.013});
  c.d('front',ellipse(.716,.608,.016,.034,10),M.amber,{...pair,eps:.013,shotPart:'head'});

  // Three horizontal colours, a separate brake filament and a hatch pull.
  const rear = {...pair,shotPart:'tail'};
  c.d('rear',rrect(.489,.615,.775,.881,.047,3),M.ruby,rear);
  c.put(c.tail,'rear',rrect(.502,.804,.752,.868,.022,2),null,{...pair,gate:.8,eps:.008});
  c.d('rear',rect(.503,.742,.757,.791),M.amber,{...rear,eps:.009});
  c.d('rear',rect(.505,.697,.759,.735),M.white,{...rear,eps:.009});
  if (c.lod) return;
  c.put(c.brake,'rear',rrect(.505,.627,.755,.69,.02,2),null,{...pair,eps:.01});
  c.d('rear',rrect(-.097,.693,.097,.73,.011,2),M.dark);
  c.d('side',ellipse(-.934,.7,.038,.015,10),M.amber,pair);
  c.d('side',ellipse(1.465,.792,.064,.064,20),M.dark);
  c.put(c.paint,'side',ellipse(1.465,.792,.059,.059,20),null,{eps:.008});
  for (const s of [-1,1]) {
    c.d('top',[[s*.405,-1.993],[s*.413,-1.993],[s*.592,-.822],[s*.587,-.822]],M.dark,{eps:.003,h:.108});
    c.d('rear',rect(s*.47,.516,s*.475,.882),M.gloss);
  }
  // Rear wiper and the flexible roof aerial with its slanted rubber boot.
  c.d('top',[[-.038,1.843],[.49,1.81],[.492,1.83],[-.038,1.859]],M.rubber,{eps:.017});
  const roof = c.S.topAt(1.325,0);
  c.detail.add(new THREE.CylinderGeometry(.017,.032,.038,10).translate(0,roof+.01,1.325),M.dark);
  c.detail.add(new THREE.CylinderGeometry(.0025,.006,.326,7)
    .translate(0,.163,0).rotateX(.92).translate(0,roof+.022,1.325),M.rubber);
}
