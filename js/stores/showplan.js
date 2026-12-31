// Floor coordinates in metres. A bay must take the longest and widest car,
// including the price card and a walkable passage on the other side.
const PITCH = 3.7, DEPTH = 6.45, WING = 3.55;
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));

export function planGallery(room,stock) {
  const { W,D,bd } = room;
  const left = bd > W/2;
  let best;
  // Try the consultation area behind the cars and in the wider side wing.
  // Maximise capacity, then minimise the difference between row/column gaps.
  function consider(zone,w,d,bonus) {
    if (w<PITCH || d<5.4) return;
    const cols = Math.floor(w/PITCH);
    const maxRows = Math.min(stock,Math.max(1,Math.floor(d/DEPTH)));
    for (let rows=1;rows<=maxRows;rows++) {
      const n = Math.min(rows*cols,stock);
      const gapRatio = (d/rows)/(w*rows/n);
      const score = n + bonus - Math.min(.5,Math.abs(Math.log(gapRatio/1.26))*.35);
      if (!best || score>best.score) best={zone,w,d,n,rows,score};
    }
  }
  if (W>=10.8) consider('salon',W,D-4.1,.18);
  if (W>=6.15) consider('back',W,D-2.85,.04);
  if (D>=5.4) consider('side',W-WING,D,0);
  // Very narrow mapped sites still need an exhibit even without a lounge.
  if (!best) consider('bare',W,D,0);
  const fixtures=[], stands=[];
  if (!best) return {fixtures,stands};
  const {zone,w,d,n,rows} = best;
  const offset = zone==='side' && left ? WING : 0;
  function add(t,a,b,len,yaw=0) {
    const f={t,a,b,len,along:'b',single:true,yaw};
    fixtures.push(f);
    return f;
  }

  for (let row=0; row<rows; row++) {
    // Split remainders across the floor, then centre each row independently.
    const count=Math.ceil(n*(row+1)/rows)-Math.ceil(n*row/rows);
    const step=w/count, depth=d/rows;
    // In a two-row hall, keep the same clear walk at either end as in a
    // denser gallery. Otherwise nearly half the showroom becomes a border.
    const inset=rows===2 ? Math.min(depth/2,Math.max(3.75,depth*.34)) : depth/2;
    const a=rows===1 ? depth/2+Math.min(.56,Math.max(0,depth/2-2.65))
      : inset+row*(d-2*inset)/(rows-1);
    const edge=count===2 ? Math.min(step/2,Math.max(2.4,step*.39)) : step/2;
    const cols=Array.from({length:count},(_,i)=>offset+edge+i*(w-2*edge)/(count-1 || 1));
    const first=cols.reduce((a,b)=>Math.abs(a-bd)<Math.abs(b-bd) ? a : b);
    // Keep an unobstructed nose-out car on the gate axis wherever it fits.
    if (!row) {
      const ix=cols.indexOf(first);
      const min=offset+ix*PITCH+PITCH/2, max=offset+w-(count-ix-.5)*PITCH;
      cols[ix]=clamp(bd,Math.max(min,first-step*.33),Math.min(max,first+step*.33));
      for (let i=ix-1;i>=0;i--) cols[i]=Math.min(cols[i],cols[i+1]-PITCH);
      for (let i=ix+1;i<count;i++) cols[i]=Math.max(cols[i],cols[i-1]+PITCH);
      cols.sort((a,b)=>Math.abs(a-bd)-Math.abs(b-bd));
    }
    const turnable = step>=5.1 && depth>=7.4 && row!==0;
    for (const b of cols) {
      const slot=stands.length;
      const turn=turnable ? -Math.sign(b-bd)*.19 : 0;
      stands.push({a,b,turn});
      // A consistent side avoids facing pairs of signs blocking one aisle.
      const dir = row%2 ? -1 : 1;
      const shift=turnable ? 2 : 1.65;
      add('stand',a-1.86,b+dir*shift,.4).slot=slot;
    }
  }
  if (zone==='bare') return {fixtures,stands};
  const side=zone==='side', big=zone==='salon';
  const wing=left ? WING/2 : W-WING/2;
  const deskB=side ? wing : left ? 1.46 : W-1.46;
  const deskA=side ? Math.min(2.1,D-3.74) : D-1.49;
  const loungeB=side ? wing : W/2+(left ? 1.2 : -1.2);
  const loungeA=D-.39;
  add('desk',deskA,deskB,1.3);
  add(big ? 'lounge':'loungeCompact',loungeA,loungeB,big ? 6.6:3.1);
  if (big) {
    add('coffeeTable',loungeA-1.95,loungeB,1.66);
    for (const sign of [-1,1]) {
      add('planter',loungeA-.72,loungeB+sign*2.84,.52);
      const b=loungeB+sign*7.1;
      if (b<2.6 || b>W-2.6 || Math.abs(b-deskB)<3.8) continue;
      add('samples',D-.53,b,4.4);
      add('table4',D-3.07,b,1.2);
      for (const dir of [-1,1]) add('chair',D-3.07,b+dir*1.03,.4,-dir*Math.PI/2);
    }
  }
  return {fixtures,stands,staff:{a:deskA+.89,b:deskB,role:'adviser'}};
}
