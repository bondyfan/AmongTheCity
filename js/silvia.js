// S15 drift conversion. The short deck and the long doors share their
// stations with the cabin, window damage, door hinges and entry animation.
import { ellipse, rect } from './carbody.js';

export const silvia = {
  len: 4.45, wid: 1.86, wheelR: .318, wheelW: .252, axle: 1.2625,
  accel: 11.25, vmax: 76, grip: 8.65, mass: 1.26, cgH: .46, driveRear: 1,
  brand: 'nissan', badgeF: { size: .093, y: .57 }, badgeR: { size: .094, y: .771 },
  plateF: .435, plateR: .56,
  exhaust: [-.538,.244,2.3135],
  hull: { sh: .87, bw: .94, yA: .31, yB: .79, sts: [
    [-2.195,.153,.603,.776], [-2.135,.121,.647,.882], [-1.94,.106,.689,.937],
    [-1.67,.106,.725,.977], [-1.28,.115,.761,.997], [-.91,.108,.781,.969],
    [-.70,.107,.795,.934], [.21,.107,.832,.934], [.72,.107,.856,.957],
    [1.25,.11,.874,1], [1.64,.123,.886,.989], [2.04,.146,.891,.947],
    [2.195,.172,.882,.901], [2.255,.214,.846,.802],
  ] },
  green: { baseW: .844, topW: .655, sts: [
    [-.764,.791,.821], [-.014,.821,1.235], [.491,.844,1.278],
    [.585,.848,1.276], [.917,.862,1.238], [1.718,.886,.914],
  ], segs: ['gp','pg','pp','pg','gp'] },
};
export const silviaStyle = {
  wheel: 'six', sweepF: .162, sweepR: .074, archGap: .026, crease: .805,
  ridge: .026, crown: .018, fender: .061, beltIn: .945,
};

export function nissanBadge(g, disc, ring) {
  disc(59,'#111720');
  ring(51,11,'#ccd5de');
  ring(57,2,'#fafcff');
  const bar = g.createLinearGradient(0,44,0,84);
  bar.addColorStop(0,'#ffffff');
  bar.addColorStop(.52,'#adb9c4');
  bar.addColorStop(1,'#e1e9ed');
  g.fillStyle = bar;
  g.fillRect(1,44,126,40);
  g.fillStyle = '#14191f';
  g.font = 'bold 28px Arial';
  g.textAlign = 'center';
  g.fillText('NISSAN',64,74,116);
}

const ice = { c: [.43,.86,.92], r: .24, m: .26 };
const ink = { c: [.006,.026,.057], r: .29, m: .35 };
const coral = { c: [1,.132,.066], r: .32, m: .16 };
const pair = { mirror: true, h: .047, hu: .063 };

function nose(c, { M, plinth }) {
  // Raised outer corners, two circular reflectors behind a shared dark
  // bezel. Only the small corner triangle lights up with the indicator.
  const lamp = { ...pair, shotPart:'head' };
  const housing = [[.292,.567],[.391,.506],[.696,.524],[.789,.558],
    [.813,.623],[.786,.649],[.536,.612],[.323,.597]];
  c.d('front',housing,M.lens,lamp);
  c.d('front',[[.321,.563],[.398,.517],[.691,.533],[.779,.562],[.795,.631],[.513,.603]],
    ink,{...lamp,eps:.008});
  for (const [x,y,r] of [[.45,.56,.035],[.62,.575,.043]]) {
    c.near(()=>{
      for (const [scale,mat,eps] of [[1,M.chrome,.012],[.84,M.lens,.015],[.64,M.mirror,.017]]) {
        c.d('front',ellipse(x,y,r*scale,r*scale,12),mat,{...lamp,eps});
      }
    });
    c.put(c.head,'front',ellipse(x,y,r*.54,r*.54,c.lod?8:12),null,{...pair,eps:.019,gate:1});
  }
  c.put(c.head,'front',[[.365,.539],[.407,.517],[.692,.534],[.747,.554],[.686,.544],[.407,.526]],
    null,{...pair,eps:.012,gate:.38});
  const signal = [[.715,.549],[.773,.567],[.79,.616],[.744,.609]];
  c.d('front',signal,M.amber,{...lamp,eps:.014});
  c.put(c.indicator,'front',signal,null,{eps:.019});
  c.d('front',[[-.273,.6],[-.211,.531],[.211,.531],[.273,.6]],M.gloss);
  c.d('front',[[-.40,.176],[.40,.176],[.533,.36],[-.533,.36]],M.liner,{hu:.105});
  c.d('front',[[.536,.173],[.765,.193],[.791,.396],[.656,.37]],M.gloss,pair);
  c.d('front',rect(-.769,.147,.769,.17),M.dark,{eps:.013});
  plinth(c,false,c.K.plateF,.555,.13);
  if (c.lod) return;
  // Front-mount intercooler and short diagonal splitter vanes.
  c.d('front',rect(-.381,.197,.381,.334),M.dark,{eps:.009,hu:.11});
  for (let i=0;i<8;i++) {
    const y=.202+i*.017;
    c.d('front',rect(-.366,y,.366,y+.007),M.satin,{eps:.012,hu:.094});
  }
  c.d('front',rect(.364,.196,.39,.336),M.satin,{...pair,eps:.012});
  c.d('front',[[.601,.205],[.661,.21],[.769,.307],[.768,.323]],M.satin,{...pair,eps:.014});
  c.d('front',rect(.06,.552,.218,.56),M.satin,{...pair,eps:.009});
  c.d('top',[[.303,-2.116],[.31,-2.116],[.589,-.804],[.584,-.804]],M.dark,{...pair,h:.15});
  // Staggered louvres cut into the bonnet on both sides of the spine.
  for (let i=0;i<4;i++) {
    const z=-1.52+i*.092, x=.31+i*.014;
    c.d('top',[[.114,z],[x,z+.034],[x-.009,z+.075],[.122,z+.052]],ink,pair);
    c.d('top',[[.117,z],[x,z+.034],[x,z+.045],[.117,z+.012]],M.liner,{...pair,eps:.008});
  }
}

function tail(c, { M, plinth, cylZ, box }) {
  const lamp = { ...pair, shotPart:'tail' };
  c.d('rear',[[.229,.794],[.288,.688],[.679,.685],[.813,.725],[.811,.847],[.57,.832]],
    M.lens,lamp);
  c.d('rear',[[.247,.79],[.298,.701],[.673,.697],[.804,.731],[.801,.837],[.569,.82]],
    M.ruby,{...lamp,eps:.008});
  c.put(c.tail,'rear',[[.263,.783],[.294,.746],[.71,.754],[.795,.793],[.796,.825],[.568,.813]],
    null,{...pair,gate:.75,eps:.013});
  c.put(c.brake,'rear',[[.414,.705],[.676,.706],[.763,.733],[.407,.738]],null,{...pair,eps:.014});
  const signal = [[.662,.753],[.79,.755],[.79,.787],[.666,.779]];
  c.put(c.indicator,'rear',signal,null,{eps:.018});
  c.d('rear',signal,M.amber,{...lamp,eps:.016});
  c.d('rear',rect(.315,.713,.404,.737),M.white,{...lamp,eps:.014});
  plinth(c,true,c.K.plateR);
  c.d('rear',[[-.697,.195],[.697,.195],[.615,.339],[-.615,.339]],M.dark);
  // One large tip, a stainless rim and a black bore.
  const [x,y,z]=c.K.exhaust;
  c.detail.add(cylZ(.078,.19,x,y,z-.0995,16),M.satin);
  c.detail.add(cylZ(.067,.009,x,y,z-.0045,16),M.liner);
  if (c.lod) return;
  c.d('rear',rect(.612,.412,.764,.438),M.ruby,pair);
  c.d('rear',rect(-.541,.664,.541,.67),M.dark,{hu:.119});
  c.d('rear',rect(.495,.471,.501,.663),M.dark,pair);
  for (const x of [-.339,-.113,.113,.339]) {
    c.detail.add(box(.019,.12,.246,x,.196,2.16,0,-.19),M.liner);
  }
  c.d('top',rect(.465,1.736,.471,2.185),M.dark,{...pair,h:.127});
}

// The lip tapers at the top of the front wing to clear the bonnet crease.
function flares(c, M) {
  const { S, paint } = c;
  const sections = [[0,-.013],[0,.016],[.012,.022],[.044,.012],[.074,-.005]];
  for (const z0 of S.arches) for (const sign of [-1,1]) {
    let last;
    const steps = 18;
    for (let i=-1;i<=steps+1;i++) {
      const t=Math.PI*Math.min(1,Math.max(0,i/steps));
      const taper=z0<0 ? 1-.39*Math.pow(Math.sin(t),6) : 1;
      const row=sections.map(([extra,offset])=>{
        const r=S.R+extra*taper, z=z0-r*Math.cos(t);
        const y=i<0 || i>steps ? S.fLo(z)+.017 : S.wheelR+r*Math.sin(t);
        return paint.v(sign*(S.halfAt(z,y)+offset),y,z);
      });
      if (last) for (let j=1;j<row.length;j++) {
        // The return faces the tyre. Wind the skin outwards even at
        // the steep shoulder, where its vertical component changes sign.
        const inner=j===1;
        paint.quad(last[j-1],last[j],row[j],row[j-1],inner?0:sign,
          inner?-Math.sin(t):0,inner?Math.cos(t):0);
      }
      last=row;
      if (i%3===0) {
        const r=S.R+.039*taper, z=z0-r*Math.cos(t), y=S.wheelR+r*Math.sin(t);
        c.d('side',ellipse(z,y,.006,.006,8),M.satin,{eps:.019,flip:sign<0});
      }
    }
  }
}

function kit(c, { M, box }) {
  // A low swept wing with two inclined supports, dark undersurface and
  // a trailing lip. Keep the two main silhouettes on the distance model.
  c.paint.add(box(1.686,.038,.203,0,1.12,2.088,0,-.115));
  for (const sign of [-1,1]) {
    const x=sign*.536;
    c.detail.add(box(.034,.252,.093,x,1.006,2.046,0,.32),M.dark);
    if (!c.lod) {
      c.detail.add(box(.074,.035,.157,x,.91,2.019),M.gloss);
      c.detail.add(box(.015,.103,.25,sign*.84,1.123,2.092,0,-.115),ink);
      c.detail.add(box(.018,.012,.09,sign*.84,1.145,2.142,0,-.115),ice);
      c.detail.add(box(.132,.033,1.807,sign*.842,.124,0),M.dark);
      // Lower arms are visible through the front openings at full lock.
      for (const dz of [-1,1]) {
        c.detail.add(box(.344,.043,.046,sign*.505,.232,-c.K.axle+.059*dz,sign*dz*.39),M.dark);
      }
    }
  }
  if (c.lod) return;
  c.detail.add(box(1.671,.015,.19,0,1.096,2.087,0,-.115),ink);
  c.detail.add(box(1.656,.024,.014,0,1.152,2.182),M.dark);
  c.detail.add(box(1.592,.032,.277,0,.127,-2.163),M.dark);
  flares(c,M);
  c.d('side',ellipse(-.824,.644,.043,.012,10),M.amber,pair);
  c.d('side',ellipse(1.716,.707,.077,.071,16),M.dark);
  c.put(c.paint,'side',ellipse(1.716,.707,.071,.065,16),null,{eps:.009});
  c.d('side',[[-.804,.149],[.843,.149],[.811,.324],[.33,.203],[-.806,.181]],ink,{...pair,eps:.015});
  // Two ice-blue ribbons pick up the rake of the C-pillar. Keep both
  // clear of the arch opening and the single door handle.
  const stripe = (points,mat,eps) => c.d('side',points,mat,{...pair,h:.036,hu:.108,eps});
  stripe([[-.796,.244],[.589,.28],[.854,.442],[.901,.56],[.32,.337]],ink,.007);
  stripe([[-.78,.265],[.327,.318],[.873,.545],[.747,.517],[.309,.353]],ice,.012);
  stripe([[-.68,.22],[.492,.248],[.656,.329],[.478,.268]],ice,.011);
  stripe([[.585,.33],[.667,.364],[.82,.496],[.742,.463]],coral,.016);
  stripe([[.69,.55],[.737,.546],[1.022,.758],[.951,.742]],ice,.009);
  stripe([[.832,.594],[.866,.591],[1.113,.767],[1.048,.754]],ink,.01);
  stripe([[1.146,.773],[1.452,.797],[1.608,.825],[1.266,.81]],ice,.008);
  c.d('side',[[-.888,.393],[-.863,.276],[-.795,.432],[-.799,.55]],M.gloss,pair);
}

export function dressSilvia(c, T) {
  const gh = T.greenhouse(c,{ sideBack:.52,sideEnd:.076,backTop:.083,backEnd:.06,screenTop:.94 });
  const doorEnd=(gh.zB0+gh.zB1)/2;
  T.flanks(c,gh,{ lines:[gh.zs0-.1,doorEnd],handles:[doorEnd-.2],mirrorS:.84,mirrorY:.062 });
  T.wipers(c,gh);
  nose(c,T);
  tail(c,T);
  kit(c,T);
}
