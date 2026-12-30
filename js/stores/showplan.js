// Floor coordinates in metres. Reserve enough space for *any* model on each
// stand, so a change of exhibit never moves a card, a chair or another car.
export function planGallery(room, limit, stock) {
  const { W, D, bd } = room;
  const side = bd > W / 2 ? -1 : 1;
  const deep = D >= 14;
  const count = W >= 24 && D >= 10 ? 5 : W >= 18 ? limit : 2;
  const columns = [0, side, -side, side * 2, -side * 2].filter(i => {
    const b = bd + 4.4 * i;
    return b >= 2.38 && b <= W - 2.38;
  }).slice(0, count);

  // The door remains on the centre line. The flanking pairs open towards
  // the entrance and alternate in depth under the 4.4 m lighting grid.
  function floor(n) {
    const fixtures = [], stands = [], taken = [];
    function add(t, a, b, len, yaw = 0) {
      fixtures.push({ t, a, b, len, along: 'b', single: true, yaw });
    }
    function reserve(a, b, front, back, half) {
      taken.push({ a0:a-front, a1:a+back, b0:b-half, b1:b+half });
    }
    function fits(a, b, front, back, half) {
      return a-front >= .06 && a+back <= D-.06 && b-half >= .06 && b+half <= W-.06 &&
        taken.every(r => a+back <= r.a0 || a-front >= r.a1 || b+half <= r.b0 || b-half >= r.b1);
    }
    function stand(a,b,turn,direction) {
      const depth = turn ? 2.64 : 2.45;
      const slot = stands.length;
      stands.push({ a, b, turn });
      reserve(a,b,depth+.46,depth+.54,turn ? 1.95 : 1.58);
      // The centre label sits on the short side. All labels face the gate.
      const cardB = b+direction*1.95;
      const cardA = Math.max(.96,a-1.91);
      add('stand',cardA,cardB,.4);
      fixtures.at(-1).slot = slot;
      reserve(cardA,cardB,1.05,.42,.48);
    }
    for (const i of columns.slice(0,n)) {
      const b = bd + 4.4*i;
      const turn = D >= 7.2 ? -Math.sign(i) * (Math.abs(i) === 2 ? .27 : .19) : 0;
      const a = Math.min(D-(turn ? 2.64 : 2.45)-.34, !i ? (deep ? 7.2 : D >= 9 ? 5.2 : 3.85)
        : Math.abs(i) === 2 ? 5.35 : 3.8);
      stand(a,b,turn,Math.sign(i)||-side);
    }
    reserve(0,bd,0,stands[0].a,2.52);

    // Pack the lounge first, then reception with the adviser behind it.
    // Probe from the centre out, with the last two positions flush to the
    // side walls for very shallow or irregular glazed shop fronts.
    function spot(target, min, front, back, half, centre, step) {
      const lo = half+.12, hi = W-lo;
      if (hi < lo) return;
      const start = Math.max(lo,Math.min(hi,centre));
      for (let a=Math.min(target,D-back-.1); a>=min; a-=.65) {
        for (let d=0; d<=Math.max(hi-start,start-lo)+step; d+=step) {
          for (const b of [Math.min(hi,start+side*d),Math.max(lo,start-side*d)]) {
            if (fits(a,b,front,back,half)) return {a,b};
          }
        }
      }
    }
    const big = deep && spot(15,9,2.96,.29,3.54,bd,.65);
    const lounge = big || spot(11.9,2.35,1.95,.24,1.62,bd,.38);
    if (!lounge) return;
    const {a,b} = lounge;
    if (big) {
      add('lounge',a,b,6.6);
      add('coffeeTable',a-1.95,b,1.66);
      reserve(a,b,2.88,.29,3.54);
      for (const sign of [-1,1]) {
        add('planter',a-.72,b+sign*2.84,.52);
      }
    } else {
      add('loungeCompact',a,b,3.1);
      reserve(a,b,1.92,.24,1.62);
    }
    // Closer to the customer than the rear wall of a converted workshop.
    const desk = spot(deep ? 9.5 : D,1.55,1.22,1.35,1.01,bd+side*5.4,.42);
    if (!desk) return;
    add('desk',desk.a,desk.b,1.3);
    reserve(desk.a,desk.b,1.22,1.35,1.01);
    const staff = { a:desk.a+.89, b:desk.b, role:'adviser' };

    // Finish samples and a consultation corner in each available wing.
    for (const sign of [-1,1]) {
      const wing = b+sign*7.1, wall = Math.min(D-.5,a-.35);
      if (fits(wall,wing,3.52,.38,2.55)) {
        add('samples',wall,wing,4.4);
        add('table4',wall-2.54,wing,1.2);
        for (const d of [-1,1]) add('chair',wall-2.54,wing+d*1.03,.4,-d*Math.PI/2);
        reserve(wall,wing,3.52,.38,2.55);
      }
    }
    // Continue the window displays along both wings, then use the space
    // behind the consultation islands. Leave two models for the forecourt.
    function extra(depth,i) {
      const column=bd+i*4.4, sign=Math.sign(i)||side;
      if (stands.length>=stock-2 || !fits(depth,column,3.54,3.35,1.96) ||
          !fits(depth-1.91,column+sign*1.95,1.05,.42,.48)) return;
      stand(depth,column,-sign*.22,sign);
    }
    for (const i of [3,-3,4,-4]) extra(Math.abs(i)===3 ? 5.9 : 4.2,i*side);
    for (const i of [3,-3,4,-4]) extra(14,i*side);
    for (const i of [1,-1,2,-2,0,3,-3,4,-4]) extra(21.3,i*side);
    // Keep the price sheet vertices in stand order, ahead of the logo.
    fixtures.sort((l,r)=>Number(r.t==='stand')-Number(l.t==='stand'));
    return { fixtures, stands, staff };
  }

  for (let n=columns.length; n>0; n--) {
    const plan = floor(n);
    if (plan) return plan;
  }
  // An unmapped, undersize site may have no safe sales floor.
  return { fixtures:[], stands:[] };
}
