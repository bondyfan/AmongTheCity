import { PAINT, PLASTER, STONE, ZINC, PANEL, LAMP, BASE } from './masonry.js';

const sash = 0xfffcf0, trim = 0xe9d5b6, seal = 0x4a4640;

export function casement(batch, pane, ornate) {
  const {p, u, low, high, d} = pane;
  const x = u, w = 2*p.hx, h = high-low, y = low+h/2;
  const box = batch.box.bind(batch);
  const bead = d+.049;
  // Line the entire return to the glass. The existing opening is 27 cm
  // deep. Its top and inner corners receive less reflected light.
  for (const side of [-1,1]) {
    const jamb = x+side*(w+.15)/2;
    box(jamb,y,.097,.15,h,.088,trim,STONE);
    box(jamb-side*.062,y,.149,.023,h,.023,0xffefd7,STONE);
    box(jamb-side*.043,y,.144,.014,h,.011,0xb19b80);
    box(jamb+side*.06,y,.14,.023,h,.018,0xe3ccaa);
    const u = x+side*(w-.009)/2;
    const [a,b] = side < 0 ? [.14,d] : [d,.14];
    batch.face([u,low,a],[u,low,b],[u,high,b],[u,high,a],0xd3c0a5,PAINT,.71,.36);
    box(x+side*(w-.072)/2,y,bead,.073,h,.071,sash);
    box(x+side*(w-.156)/2,y,bead-.012,.016,h,.025,seal);
  }
  box(x,high-.014,(.13+d)/2,w,.033,.13-d,0xab9b82);
  box(x,high+.077,.11,w+.32,.154,.091,trim,STONE);
  box(x,high+.16,.109,w+.37,.023,.109,0xe2cbae);
  if (ornate) {
    box(x,high+.204,.149,w+.52,.075,.165,0xf5ebd5);
    box(x,high+.102,.153,.186,.23,.062,trim);
  } else if (low<1) {
    // Splayed keystone above the lintel.
    batch.face([x-.087,high+.014,.163],[x+.087,high+.014,.163],
      [x+.122,high+.303,.168],[x-.122,high+.303,.168],0xffefd8,STONE);
    box(x,high+.302,.13,.245,.023,.09,trim);
    box(x,high+.178,.171,.067,.088,.012,0x897763,ZINC);
    box(x,high+.187,.18,.038,.043,.017,0x594e41,ZINC);
  }
  for (const v of [low+.037,high-.037]) box(x,v,bead,w,.074,.071,sash);
  // Match destructible.js' four sections, including an independently
  // broken quarter. A completely dislodged pane takes its bars with it.
  if (!p.dead) {
    box(x,y,bead+.012,.052,h,.076,sash);
    box(x,low+h*.68,bead+.016,w,.068,.084,sash);
    box(x,low+h*.68-.04,bead+.038,w,.013,.04,seal);
    if (w>1.05) box(x+.067,low+h*.39,bead+.057,.018,.105,.023,0xbfa778,ZINC);
  }

  // Stone sill and folded zinc drip, with a graded occlusion under the lip.
  box(x,low-.067,.179,w+.35,.036,.088,0x786855,STONE);
  box(x,low-.101,.14,w+.32,.105,.162,0xe9d8bd,STONE);
  box(x,low-.155,.144,w+.28,.028,.108,0xc0ad94,STONE);
  box(x,low-.023,(d+.257)/2,w+.39,.049,.257-d,0x626568,ZINC);
  box(x,low-.047,.256,w+.4,.04,.024,0x383c3e,ZINC);
  for (const side of [-1,1]) {
    const u=x+side*(w+.356)/2;
    box(u,low+.008,.175,.028,.046,.16,0x686b6b,ZINC);
  }
}

export function townhouse(batch, pieces, panes, ground, ornate) {
  const {length:L,color,top,sH} = batch.edge;
  const band = (y,h,d,tint,kind) => batch.box(L/2,y,d/2,L,h,d,tint,kind);
  for (const {u,p,low,high} of pieces) {
    if (p.weak || p.kind!=='ext' || high<=ground+.001) continue;
    const window = panes.find(q=>Math.abs(u-q.u)<q.p.hx+p.hx+.01 &&
      Math.abs((low+high-q.low-q.high)*.5)<sH*.5);
    batch.panel(u-p.hx,u+p.hx,Math.max(ground,low),high,.081,color,PLASTER,1,1,window);
  }
  if (!ground) {
    // The stone base is laid only along the low solid pieces. Door openings
    // and ramps stay clear even if the entrance moves to another edge.
    for (const {u,p,low,high} of pieces) {
      if (p.weak || p.kind!=='ext' || low>.01 || high<.55) continue;
      const n = Math.ceil(p.hx*2/1.26), w=p.hx*2/n;
      for (let j=0; j<n; j++) {
        const c = u-p.hx+(j+.5)*w;
        batch.box(c,.298,.066,w-.011,.642,.129,0x998e81,BASE,.99+.074*Math.sin(c*11));
      }
    }
    // The pavement runs about 55–70 cm above the foundation here.
    // Step the dressed stone up between the sills, never across a pane.
    const windows = panes.filter(q=>q.low<sH).sort((a,b)=>a.u-b.u);
    for (let i=1;i<windows.length;i++) {
      const prev=windows[i-1], next=windows[i];
      const a=prev.u+prev.p.hx+.21, b=next.u-next.p.hx-.21;
      if (b-a<.51 || b-a>1.55) continue;
      const u=(a+b)*.5;
      const n = i%2 ? 1 : 2;
      for (let k=0;k<n;k++) {
        batch.box(a+(k+.5)*(b-a)/n,.699,.076,(b-a)/n-.009,.58,.142,
          k ? 0xafa392 : 0x9e9181,BASE);
      }
      batch.box(u,.995,.125,b-a+.048,.044,.094,0xc0ad94,STONE);
      if (i%2===0) continue;
      batch.box(u,.827,.15,.494,.249,.033,0x756d62,STONE);
      batch.panel(u-.214,u+.214,.731,.931,.169,0x1e1e1b,ZINC);
      for (let j=0;j<5;j++) batch.box(u,.744+j*.043,.177,.429,.016,.027,0x565654,ZINC);
      batch.box(u,.828,.188,.021,.219,.022,0x5d5c59,ZINC);
    }
    band(sH+.029,.18,.165,0xe6d4b8);
    band(sH+.145,.059,.19,0xf6e4c9);
    band(sH+.191,.036,.204,0x797570,ZINC);
    band(sH-.065,.031,.129,0x97836a,STONE);
  }
  for (const pane of panes) casement(batch,pane,ornate && pane.low<6);
  band(top-.57,.085,.189,trim);
  band(top-.475,.114,.231,0xe4cfb2);
  band(top-.384,.072,.296,trim);
  band(top-.634,.044,.153,0xac9576,STONE);
}

// Granular exposed aggregate spandrels, aluminium glazing and a soffit with
// recessed lighting. Only the upper storeys of the two modern buildings.
export function office(batch, panes, bronze) {
  const {length:L,color,top,sH} = batch.edge;
  const aluminium = bronze ? 0x544238 : 0x36393a;
  const box = batch.box.bind(batch);
  const pitch = panes[0].p.hx*2+.18;
  for (const {p,u,low,high,d} of panes) {
    const h = high-low, center = (high+low)/2;
    const floor = Math.floor(center/sH);
    // Horizontal joints run between floors. They stop above the shop soffit.
    const bottom = floor===1 ? sH+.02 : high-sH;
    const start = u-pitch/2;
    const tint = .94+.085*Math.cos(u*2.7+floor);
    box(u,(low+bottom)/2,.072,pitch-.019,low-bottom-.033,.172,color,PANEL,tint);
    box(u,low-.023,.128,pitch-.009,.045,.089,aluminium,ZINC);
    box(u,bottom+.013,.129,pitch-.01,.036,.095,0x363330,ZINC);
    box(u,low-.053,.14,pitch-.01,.014,.073,0x938e82,ZINC);
    batch.panel(start-.011,start+.011,bottom,low,.146,0x373636,ZINC);
    for (const k of [.093,pitch-.093]) {
      batch.panel(start+k-.017,start+k+.017,low-.161,low-.127,.159,0x4f5050,ZINC);
    }
    box(u,high+.023,.098,pitch-.01,.047,.076,aluminium,ZINC);
    box(start+.063,center,.051,.124,h+.01,.193,aluminium,ZINC);
    box(start+.111,center,.15,.021,h,.017,0x757577,ZINC);
    box(u+p.hx+.058,center,.06,.113,h,.146,aluminium,ZINC);
    box(u,high-.033,d+.035,p.hx*2,.067,.041,aluminium,ZINC);
    box(u,low+.038,d+.035,p.hx*2,.076,.041,aluminium,ZINC);
    // The soffit and the mullion return into the reveal, leaving the
    // opening free. Ceiling fittings stand back from the panes.
    box(u,high-.037,(d+.14)/2,pitch-.023,.057,.14-d,0x323336,ZINC);
    if (!p.dead && Math.sin(u*19+floor) > -.68) {
      const y = sH*(floor+1)-.46;
      box(u,y,-1.76,.94,.062,.76,0x8e8d84,PANEL);
      box(u,y-.052,-1.76,.88,.042,.7,0xfff6e5,LAMP);
    }
  }
  const cap=top+.57;
  const head=Math.max(...panes.map(p=>p.high));
  const n=Math.ceil(L/3);
  for (let i=0;i<n;i++) {
    box((i+.5)*L/n,(cap+head)/2,.12,L/n-.019,cap-head-.02,.241,color,PANEL);
    batch.panel(i*L/n-.014,i*L/n+.014,head,cap,.22,0x303334,ZINC);
    box((i+.5)*L/n,cap+.023,-.027,L/n-.008,.082,.611,0x57595a,ZINC);
  }
}

// Short solid facet on the chamfer between the two runs of ribbon windows.
export function corner(batch, plan) {
  const {length:L,color,top,sH} = batch.edge;
  const [sill,head] = plan.rows.mid.band;
  for (let j=1;j<plan.storeys;j++) {
    const y=sH*j;
    const low=j===1 ? y : y-(1-head)*sH;
    batch.box(L/2,(low+y+sH*sill)/2,.087,L+.019,y+sH*sill-low-.025,.15,color,PANEL);
    batch.box(L/2,y+sH*(sill+head)*.5,.075,L-.009,(head-sill)*sH,.156,0x686b6b,PANEL);
    batch.box(L/2,y+sH*sill,.159,L+.006,.04,.034,0x333333,ZINC);
  }
  const cap=top+.57, base=(plan.storeys-1+head)*sH;
  batch.box(L/2,(cap+base)/2,.123,L+.013,cap-base,.24,color,PANEL);
  batch.box(L/2,cap+.023,-.027,L+.03,.082,.611,0x57595a,ZINC);
}
