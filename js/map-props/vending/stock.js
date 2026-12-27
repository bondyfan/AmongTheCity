// Only advertised products get recognisable packaging. A station, for
// example, may have a ticket machine, a coffee machine and a bag dispenser.
export function stock(value) {
  const tags = String(value ?? '').toLowerCase().split(';').map(s => s.trim());
  const has = (...names) => names.some(s => tags.includes(s));
  if (has('excrement_bags', 'dog_waste_bags', 'poop_bags')) return 'bags';
  if (has('parking_tickets', 'parking_ticket', 'parking')) return 'parking';
  if (has('public_transport_tickets', 'train_tickets', 'bus_tickets', 'tickets')) return 'tickets';
  if (has('admission_tickets', 'ski_pass', 'ski_tickets', 'toll', 'fuel')) return 'kiosk';
  const drinks = has('drinks', 'cold_drinks', 'soft_drinks', 'bottled_water', 'beverages');
  const food = has('food', 'snacks', 'sweets', 'chocolate', 'sandwiches', 'crisps', 'ice_cream');
  if (food) return drinks ? 'mixed' : 'snacks';
  if (drinks) return 'drinks';
  if (has('coffee', 'hot_drinks', 'tea')) return 'hot';
  if (has('milk', 'raw_milk', 'water', 'drinking_water')) return 'refill';
  return 'other';
}

// Width and depth include canopy and projecting controls.
export function footprint(kind) {
  if (kind === 'parking') return [.44,.52];
  if (kind === 'bags') return [.34,.35];
  if (kind === 'tickets' || kind === 'kiosk' || kind === 'other') return [.63,.6];
  return [.97,.9];
}

const wrappers = [0xc64e38, 0x508550, 0xd99c39, 0x367aa2, 0x914662, 0x75392e];
const bottles = [0x5ca4b3, 0x51332a, 0xd58933, 0x578760, 0x5290a5];
const foil = 0xc3cbc5;

// Only the front arc is visible through the door. Give it three facets,
// a crimped rim or bottle neck and a contrasting printed band.
function drink({ quad, face }, u, b, ink, i, can) {
  const r = can ? .038 : .036, y = b + (can ? .135 : .152);
  const body = can ? ink : bottles[i % bottles.length];
  const strip = (l, r, back, front, color) =>
    quad([u+l,b,back], [u+r,b,front], [u+r,y,front], [u+l,y,back], color);
  strip(-r, -.022, .292, .317, body);
  strip(-.022, .022, .317, .317, body);
  strip(.022, r, .317, .292, body);
  face(u, b+.046, .331, .054, .055, can ? foil : ink);
  if (can) {
    face(u, y, .317, .061, .01, foil);
  } else {
    quad([u-r,y,.292], [u-.022,y,.317], [u-.01,y+.029,.302], [u-.015,y+.029,.29], body);
    quad([u-.022,y,.317], [u+.022,y,.317], [u+.01,y+.029,.302], [u-.01,y+.029,.302], body);
    quad([u+.022,y,.317], [u+r,y,.292], [u+.015,y+.029,.29], [u+.01,y+.029,.302], body);
    face(u, y+.029, .292, .034, .019, ink);
  }
}

function packet({ quad, face }, u, b, ink, tall) {
  const y = b + (tall ? .164 : .124);
  quad([u-.045,b,.27], [u+.045,b,.27], [u+.054,b+.06,.316], [u-.054,b+.06,.316], ink);
  quad([u-.054,b+.06,.316], [u+.054,b+.06,.316], [u+.047,y,.269], [u-.047,y,.269], ink);
  face(u, y, .269, .096, .013, foil);
  quad([u-.038,b+.064,.33], [u+.034,b+.081,.33], [u+.038,b+.109,.313], [u-.034,b+.092,.313], 0xe7d59f);
}

export function shelves(m, kind, rnd) {
  const { block, face, glass } = m;
  for (let row = 0; row < 4; row++) {
    const b = .606 + row * .255;
    const drinks = kind === 'drinks' || (kind === 'mixed' && row < 2);
    const n = drinks ? 6 : 5;
    block(-.11, b-.025, .27, .61, .025, .156, 0x56606a);
    const label = Math.floor(rnd(12+row) * wrappers.length);
    for (let col = 0; col < n; col++) {
      const u = -.11 + ((col+.5)/n-.5) * .598;
      const i = label + Math.floor(col/2);
      const ink = wrappers[i % wrappers.length];
      face(u, b-.022, .36, .042, .016, 0xc4b684);
      if (drinks) drink(m, u, b, ink, i, row % 2 === 1);
      else packet(m, u, b, ink, i % 2);
    }
  }
  glass(-.11, .566, .374, .62, 1.045);
}
