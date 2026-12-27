const UP = [0,1,0], RIGHT = [1,0,0];

function roof({ beam, box, plank, frame, stain }, a, b, gable, col, rnd) {
  const felt = col(rnd(7) < .57 ? 0x45473c : 0x514841);
  const edge = b+.24, w = 2*a+.52;
  const pitch = gable ? .33 : .17;
  const height = v => gable ? 2.08-Math.abs(v)*pitch : 1.82+v*pitch;
  const panels = gable ? [[-edge,.012], [-.012,edge]] : [[-edge,edge]];
  for (const [v0,v1] of panels) {
    const strip = (u, lift, width, thick, rgb) =>
      beam([u,height(v0)+lift,v0], [u,height(v1)+lift,v1], width,thick,UP,rgb);
    for (const s of [-1,1]) {
      strip(s*a,-.048,.088,.112,frame);
      strip(s*(w/2-.042),-.021,.042,.083,plank(41,.7));
    }
    strip(0,.039,w,.08,felt);
    for (let i=-2; i<=2; i++) strip(i*w/5,.087,.033,.026,stain);
  }
  if (gable) {
    box(0,2.1,0, w+.04,.07,.155, stain);
    for (const s of [-1,1]) {
      // Stagger the short upper boards under the two sloping rafters.
      box(s*(a+.05),1.73,0, .044,.105,2*b+.06, plank(42));
      box(s*(a+.05),1.836,0, .044,.088,.9, plank(43));
      box(s*(a+.05),1.926,0, .044,.086,.36, plank(44));
    }
  }
}

export function hide(kit, a, b, access, style, col, rnd) {
  const { box, beam, plank, frame, stain } = kit;
  const covered = style >= 2, closed = style === 3;
  const side = Math.sign(access);
  const upright = v => closed ? 1.79 : covered ? 1.76+v*.17 : .955;
  for (const s of [-1,1]) {
    for (const v of [-b,b]) box(s*a,0,v, .092,upright(v),.092, frame);
    // At elbow height the cap is wide enough to rest binoculars on.
    box(s*a,.945,0, .149,.056,2*b-.074, plank(33));
  }
  box(0,.94,b, 2*a+.2,.07,.205, plank(34,1.08));

  // The ladder ends in an open rear bay. Leave the entire bay free, with
  // a grab post on either side and the seat in the opposite half.
  const jamb = side*(a-.7), seat = -.35*side, width = 2*a-.7;
  box(jamb,0,-b, .076,covered ? upright(-b) : .995,.085, frame);
  for (const s of [-1,1]) {
    box(seat+s*(width/2-.098),0,-b+.308, .067,.429,.355, frame);
    box(seat,.421,-b+.307+s*.092, width-.06,.057,.168, plank(35+s));
  }
  if (!closed) {
    for (const [i,y] of [.36,.76,.93].entries())
      box(seat,y,-b-.055, width,.125,.043, plank(37+i));
  }

  // The light seat has open rails. The others have a boarded windbreak,
  // with small gaps and uneven ends, and a real open sight line above it.
  const rows = [2,4,5,6][style];
  for (let i=0; i<rows; i++) {
    const y = style === 0 ? .235+.39*i : .935-(i+1)*.153;
    const thick = style === 0 ? .105 : .141;
    const fade = covered ? .85+.045*i : 1;
    box(0,y,b+.056, 2*a+.14+.033*rnd(63+i),thick,.042, plank(50+i,fade));
    for (const s of [-1,1])
      box(s*(a+.054),y,0, .042,thick,2*b+.049, plank(60+i+s,fade));
  }

  if (!covered) return;
  if (closed) {
    // The rear planks form a dark backdrop behind the viewing slot.
    for (let i=0; i<5; i++)
      box(seat+width*(i-2)/5,.006,-b-.056, width/5-.011,1.716,.04, plank(70+i,.78));
    box(0,1.623,-b, 2*a,.105,.08, frame);
    for (let i=0; i<3; i++) {
      const y = 1.343+i*.132;
      box(0,y,b+.056, 2*a+.16,.122,.046, plank(76+i,.84-i*.09));
      for (const s of [-1,1]) box(s*(a+.056),y,0, .045,.122,2*b+.04, plank(81+i,.84-i*.09));
    }
    // Hinged shutter propped out above the front opening.
    beam([0,1.409,b+.095], [0,1.326,b+.389], 2*a-.11,.044, UP, plank(84,.84));
    for (const s of [-1,1]) {
      const u = s*(a-.092);
      beam([u,1.02,b+.06], [u,1.329,b+.338], .034,.038,RIGHT,frame);
      box(s*(a-.18),1.412,b+.095, .118,.102,.034, stain);
    }
  } else {
    for (const s of [-1,1]) {
      box(0,upright(s*b)-.105,s*b, 2*a+.18,.107,.079, frame);
      beam([s*a,1.28,b], [s*a,1.789,b-.387], .083,.077,RIGHT,plank(79,.8));
    }
  }
  roof(kit,a,b,closed,col,rnd);
}
