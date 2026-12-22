// Lamp outlines in metres. The three sections run from the grille or tailgate
// to the corner. A fourth, on the wing, wraps the lens onto the side panel.
// Each row holds inner x, lower and upper edges, a shoulder x and edges,
// outer x and edges, then setback and edges on the side.
const fronts = {
  octavia: [.447,.598,.712, .611,.608,.732, .752,.646,.752, .33,.705,.766],
  fabia: [.39,.512,.637, .566,.532,.655, .715,.575,.667, .28,.621,.672],
  bmw: [.36,.516,.63, .563,.51,.646, .735,.551,.658, .32,.594,.675],
  mercedes: [.422,.511,.616, .574,.507,.649, .745,.529,.675, .32,.595,.701],
  tesla: [.447,.562,.598, .59,.545,.63, .735,.562,.672, .41,.638,.698],
  roadster: [.488,.352,.39, .659,.358,.407, .79,.376,.421, .355,.423,.45],
};
const rears = {
  octavia: [.295,.893,.963, .575,.842,.984, .717,.84,1.008, .425,.928,1.006],
  octaviaCombi: [.329,.865,.93, .564,.783,.965, .724,.802,.98, .417,.916,.984],
  fabia: [.341,.699,.765, .559,.633,.797, .707,.61,.812, .327,.754,.843],
  bmw: [.297,.724,.803, .565,.65,.814, .735,.645,.846, .444,.717,.853],
  mercedes: [.21,.737,.793, .544,.69,.832, .73,.663,.851, .396,.764,.862],
  tesla: [.361,.924,.974, .54,.858,.988, .739,.814,1.013, .483,.941,1.018],
};

const mix = (a,b,t) => a+(b-a)*t;
const lower = { c: [.26,.007,.012], r: .19, m: .32 };
const jewel = { c: [.095,.14,.18], r: .09, m: .58 };
const silver = { c: [.52,.61,.66], r: .16, m: .84 };

export function passengerLamp(c, M, rear) {
  const { S, kind } = c;
  const path = rear ? rears[kind] : fronts[kind === 'octaviaCombi' ? 'octavia' : kind];
  if (!path || c.lod) return false;
  const dir = rear ? 1 : -1;
  const end = rear ? S.z1 : S.z0;
  // Sample an edge at the same places for the bezel, the light guide
  // and the brake insert. This keeps them registered around the corner.
  function point(t, f, lift) {
    const i = t < 1 ? 0 : t < 2 ? 3 : 6;
    const k = t - i/3;
    const lo = mix(path[i+1], path[i+4], k), hi = mix(path[i+2], path[i+5], k);
    const y = mix(lo,hi,f);
    const side = Math.max(0, t-2);
    let x = t > 2 ? path[6] : mix(path[i],path[i+3],k);
    let z = S.endZ(x,y,-dir) ?? end;
    if (side > 0) {
      z = mix(z, end - dir*path[9], side);
      x = Math.max(x,S.halfAt(z,y));
    }
    const corner = Math.max(0, Math.min(1, (t-1.18)*1.1));
    // At the crease the chord between the two edges can run inside
    // the wing. Clear the widest point of that section on the return.
    if (side > 0) x = Math.max(x, S.halfAt(z, mix(lo,hi,.55)));
    if (t >= 1.9 && t <= 2.32) x += .007 * (1 - Math.abs(t-2.11)/.21);
    return [x + lift*corner, y, z + dir*lift*(1-corner*.32)];
  }
  function strip(soup, mat, a,b,lo,hi,lift,gate=0) {
    const stops = [a, ...[.5,1,1.5,1.78,1.9,2,2.06,2.14,2.32,2.56,2.78].filter(v=>v>a && v<b), b];
    for (const sign of soup === c.indicator ? [1] : [-1,1]) {
      let prev;
      for(const t of stops) {
        const vertex = (f) => {
          const [x,y,z] = point(t, typeof f === 'function' ? f(t) : f, lift);
          return soup.v(sign*x,y,z,null,mat,gate);
        };
        const pair = [vertex(lo),vertex(hi)];
        if(prev) soup.quad(prev[0],pair[0],pair[1],prev[1],sign*Math.max(0,t-1.35),0,dir);
        prev = pair;
      }
    }
  }
  // Same warped lens as the running lights, including the return on the wing.
  // Build just the right side. The other side mirrors this shared geometry.
  strip(c.indicator,null,1.04,2.77,rear ? .49 : .32,rear ? .69 : .67,.0255);
  const start = c.detail.p.length / 3;
  strip(c.detail,M.gloss,0,3,0,1,.016);
  strip(c.detail,rear ? lower : jewel,.045,2.96,.069,.937,.019);
  if (rear) {
    if (kind === 'bmw') {
      // Lower guide turns up at the quarter panel and runs over the arch.
      const bend = t => Math.max(0, Math.min(1, (t - 1.5) * 2));
      strip(c.tail,null,.13,2.92,t => .09 + .54*bend(t),t => .265 + .64*bend(t),.024,.64);
    } else if (kind === 'mercedes') {
      strip(c.tail,null,.09,2.89,.72,.89,.023,.64);
      strip(c.tail,null,.61,2.54,.12,t => .15 + .086*t,.023,.64);
    } else {
      const ev = kind === 'tesla';
      strip(c.tail,null,.095,2.88,.716,.92,.023,.64);
      strip(c.tail,null,ev ? 1.58 : 1.77,1.95,.115,.723,.024,.64);
      strip(c.tail,null,ev ? 1.05 : .76,1.8,.105,.25,.023,.64);
    }
    strip(c.detail,silver,.24,1.35,.49,.59,.023);
    strip(c.brake,null,.38,1.64,.265,.465,.023);
  } else {
    const top = kind === 'tesla' || kind === 'mercedes' || kind === 'roadster';
    if (kind === 'bmw') {
      for (const start of [.12,.99]) {
        strip(c.head,null,start,start+.64,.72,.90,.023);
        strip(c.head,null,start+.55,start+.67,.23,.74,.024);
      }
    } else {
      strip(c.head,null,.08,2.84,top ? .72 : .104,top ? .91 : .249,.023);
      if (!top) strip(c.head,null,1.78,2.05,.23,.49,.024);
    }
    for (const x of [.46,1.32]) {
      strip(c.detail,silver,x-.195,x+.195,.3,.695,.023);
      strip(c.head,null,x-.145,x+.145,.355,.645,.025,1);
    }
  }
  // Include the complete wraparound lens, even between the luminous strips.
  c.shotParts.push([start, c.detail.p.length / 3, rear ? 'tail' : 'head']);
  return true;
}
