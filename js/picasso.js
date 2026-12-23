// Grand C4 Picasso I, 2009, before the facelift. Axle centres at +/-1.364 m.
// Citroën UK 2009 brochure, p. 36: 4590 x 1830, 2728 wheelbase, 1710 with rails.
// The extra rear overhang and upright D-pillars belong to the seven-seat Grand.
import { ellipse, rect, rrect } from './carbody.js';

export const picasso = {
  len: 4.59, wid: 1.83, wheelR: .322, wheelW: .215, axle: 1.364,
  accel: 3.64, vmax: 50, grip: 7.15, mass: 1.53, driveRear: 0, cgH: .61,
  brand: 'citroen', badgeR: { size: .17, y: .905 }, plateF: .435, plateR: .705,
  hull: { sh: .89, bw: .92, yA: .33, yB: .79, sts: [
    [-2.359,.285,.641,.681], [-2.291,.213,.719,.84], [-2.09,.188,.817,.942],
    [-1.76,.165,.894,.981], [-1.36,.157,.946,.997], [-.75,.153,.972,1],
    [.48,.153,1.005,1], [1.32,.161,1.033,.994], [1.94,.198,1.045,.966],
    [2.171,.236,1.036,.91], [2.231,.301,.987,.838],
  ] },
  green: { baseW: .91, topW: .746, sts: [
    [-1.54,.928,.95], [-.355,.981,1.572], [.124,.992,1.64], [.24,1,1.649],
    [.94,1.02,1.65], [1.847,1.045,1.596], [2.18,1.036,1.06],
  ], segs: ['gp','pg','pp','pg','pg','gp'] },
};
export const picassoStyle = {
  wheel: 'multi', sweepF: .186, sweepR: .067, crease: .786,
  archGap: .042, crown: .03, ridge: .021, fender: .032,
};

// Small tailgate and steering wheel emblems. The nose uses full-width bars.
export function citroenBadge(g) {
  for (const y of [20, 61]) {
    g.beginPath();
    g.moveTo(6,y+33); g.lineTo(64,y); g.lineTo(122,y+33);
    g.lineTo(122,y+50); g.lineTo(64,y+23); g.lineTo(6,y+50);
    g.closePath();
    g.lineWidth = 4;
    g.strokeStyle = '#303842'; g.stroke();
    g.fillStyle = '#f1f5f8'; g.fill();
  }
}

function nose(c, T) {
  const { M } = T;
  const pair = { mirror:true, h:.044, hu:.04 };
  // Two chrome mouldings rise into chevrons in the middle of the black grille.
  c.d('front', [[-.465,.541],[.465,.541],[.439,.648],[-.439,.648]], M.gloss);
  for (const y of [.551,.613]) {
    const bar = [[0,y+.061],[.119,y],[.465,y+.009],[.465,y+.033],[.122,y+.026],[0,y+.096]];
    c.d('front', bar, M.chrome, { ...pair, eps:.012 });
  }
  c.d('front', [[-.44,.267],[.44,.267],[.538,.453],[.49,.491],[-.49,.491],[-.538,.453]], M.dark);
  T.plinth(c,false,c.K.plateF);
  c.near(() => {
    for (const y of [.302,.337,.372])
      c.d('front',rect(-y-.122,y,y+.122,y+.009), M.satin, {eps:.007});
    c.d('front', rrect(.551,.302,.738,.401,.045,3), M.dark, pair);
    c.d('front', ellipse(.652,.351,.042,.042), M.chrome, {...pair,eps:.008});
    c.d('front', ellipse(.652,.351,.033,.033), M.mirror, {...pair,eps:.012});
    c.d('top', [[.41,-2.262],[.419,-2.262],[.608,-1.554],[.599,-1.554]], M.dark, {...pair,h:.11});
  });
  // Long swept headlamps with two separate round reflector bowls per side.
  const lamp = { ...pair, shotPart:'head' };
  c.d('front', [[.409,.568],[.654,.558],[.767,.604],[.821,.803],[.585,.72],[.441,.67]], M.lens, lamp);
  c.d('front', [[.425,.58],[.652,.571],[.756,.612],[.808,.782],[.589,.708],[.452,.662]], M.satin, {...lamp,eps:.009});
  for (const [x,y,r] of [[.527,.629,.049],[.66,.649,.064]]) {
    c.near(() => {
      c.d('front',ellipse(x,y,r,r), M.gloss,{...lamp,eps:.012});
      c.d('front',ellipse(x,y,r*.89,r*.89), M.chrome,{...lamp,eps:.015});
      c.d('front',ellipse(x,y,r*.69,r*.69), M.mirror,{...lamp,eps:.017});
    });
    c.put(c.head,'front',ellipse(x,y,r*.58,r*.58,c.lod?8:14),null,{...pair,eps:.021,gate:1});
  }
  const blink = [[.731,.641],[.756,.646],[.792,.757],[.755,.732]];
  c.d('front',blink,M.amber,{...lamp,eps:.014});
  c.put(c.indicator,'front',blink,null,{eps:.022});
}

function tail(c, T) {
  const { M } = T;
  const lamp = {mirror:true, shotPart:'tail', h:.04, hu:.035};
  // Tall rear lights taper inwards with the glasshouse. Each layer follows
  // the same pair of edges, from the waist up to the roof.
  function lens(lo,hi,inset=0) {
    const x = y => .641 - .132*(y-1);
    const w = y => .125 - .077*(y-1);
    return [[x(lo)+inset,lo],[x(lo)+w(lo)-inset,lo],[x(hi)+w(hi)-inset,hi],[x(hi)+inset,hi]];
  }
  c.d('rear',lens(.805,1.511),M.ruby,lamp);
  c.put(c.tail,'rear',lens(.846,1.49,.016),null,{...lamp,eps:.012,gate:.8});
  c.d('rear',lens(.944,1.012,.012),M.white,{...lamp,eps:.017});
  c.put(c.indicator,'rear',lens(.946,1.008,.012),null,{eps:.023});
  T.plinth(c,true,c.K.plateR);
  c.near(() => {
    c.put(c.brake,'rear',lens(1.043,1.47,.019),null,{...lamp,eps:.019});
    for (const y of [.9,1.149,1.266,1.381])
      c.d('rear',lens(y,y+.009,.017),M.ruby,{...lamp,eps:.022});
    c.d('rear',rrect(-.672,.373,.672,.437,.025,2),M.dark);
    c.d('rear',rrect(.527,.388,.648,.42,.012,2),M.ruby,{mirror:true,eps:.009});
    c.d('rear',rect(-.347,.795,.347,.815),M.chrome);
    c.d('rear',rect(-.107,.772,.107,.795),M.dark);
    c.d('rear',rect(.589,.504,.595,.989),M.dark,{mirror:true});
    c.d('top',[[-.068,2.127],[.51,2.094],[.51,2.111],[-.068,2.145]],M.rubber,{eps:.022});
  });
}

export function dressPicasso(c,T) {
  const { M } = T;
  const gh = T.greenhouse(c,{screenTop:1.04,cPillar:1.147,sideMax:1.927,
    backTop:.053,backEnd:.023,backIn:.161,beltChrome:true});
  T.flanks(c,gh,{lines:[-.899,.182,1.147],handles:[-.033,.951],
    mirrorZ:-.871,mirrorY:.068,mirrorS:1.02,sill:.049});
  T.wipers(c,gh);
  // Fixed triangular quarterlights ahead of the front door mirrors.
  c.d('side',[[-.937,.974],[-.892,.974],[-.504,1.448],[-.556,1.419]],M.gloss,{mirror:true,eps:.015});
  c.near(() => {
    c.d('side',rrect(-.957,.39,.935,.453,.028,2),M.rubber,{mirror:true,eps:.008,hu:.22});
    c.d('side',rect(-.901,.436,.884,.447),M.satin,{mirror:true,eps:.011,hu:.22});
    c.d('side',ellipse(1.631,.836,.077,.077,18),M.dark);
    c.put(c.paint,'side',ellipse(1.631,.836,.071,.071,18),null,{eps:.009});
    // Glazed roof and the silver rails above the two rear rows.
    c.g('top',rrect(-.535,-.181,.535,1.517,.085,3),{h:.145,hu:.22});
    c.d('top',rect(-.542,.688,.542,.731),M.gloss,{eps:.013});
    for (const sign of [-1,1]) {
      const x = .616*sign;
      for (const z of [-.094,.775,1.649])
        c.detail.add(T.box(.052,.045,.147,x,c.S.topAt(z,x)+.013,z),M.dark);
      // The rails follow the roof crown and have side faces above the mounts.
      const railY = z => c.S.topAt(z,x)+.037;
      for (let i=0;i<12;i++) {
        const a = -.153+i*.159, b = a+.159, dy = railY(b)-railY(a);
        c.detail.add(T.box(.036,.024,Math.hypot(.159,dy)+.003,x,(railY(a)+railY(b))/2,
          (a+b)/2,0,-Math.atan2(dy,.159)),M.satin);
      }
    }
  });
  nose(c,T);
  tail(c,T);
}
