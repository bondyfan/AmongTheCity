import { INTERIOR } from '../../config.js';
import { rng } from '../../seeded.js';
import { along, LEAVES, MORTAR, NICHE, tint, TIMBER, UP, ZINC } from './geometry.js';

const zinc = 0x767a78, ivory = 0xf3efe4, shadow = 0x595449;
function tools(batch, e) {
  function box(s,y,d,w,h,b,c,finish) {
    batch.bar(e.at(s-w*.5,y,d),e.at(s+w*.5,y,d),h,b,c,finish);
  }
  return {box, ...e};
}

function plinth(batch, e, groundAt, plan, plaster, seed) {
  const {len,at,door,pipes} = e;
  const ranges = door ? [[0,door.s-door.w*.5],[door.s+door.w*.5,len]] : [[0,len]];
  const plinth = seed!=null ? [0xb2a193,0x968c82,0xb7aa93,0x89857e][seed%4]
    : plan.id===141563563 ? 0xd4b898 : plan.id===141563488 ? 0xd5ad87 : 0x9c9081;
  for (const [a,b] of ranges) {
    if (b-a<.02) continue;
    const steps = Math.ceil((b-a)/.43);
    const points = [];
    let top = .65;
    for (let j=0;j<=steps;j++) {
      const s = a+(b-a)*j/steps;
      const ground = groundAt(at(s,0,.104));
      const damp = pipes.reduce((k,x)=>Math.max(k,Math.max(0,1-Math.abs(x-s)*1.48)),0);
      points.push({s,ground,damp});
      top = Math.max(top,Math.min(.95,ground+.23));
    }
    const rim = (p,y,d) => at(p.s,y,d);
    for (let j=0;j<steps;j++) {
      const [p,q] = [points[j],points[j+1]];
      const x = p.ground-.38, y = q.ground-.38;
      batch.face(rim(p,x,.037),rim(q,y,.037),rim(q,top,.037),rim(p,top,.037),plinth,MORTAR,
        [-.38,p.damp,-.38,q.damp,top-q.ground,q.damp,top-p.ground,p.damp]);
    }
    for (const p of [points[0],points.at(-1)]) {
      const low = p.ground-.38;
      batch.face(rim(p,low,.037),rim(p,low,-.035),rim(p,top,-.035),rim(p,top,.037),plinth);
    }
    batch.bar(at(a,top-.009,.021),at(b,top-.009,.021),.027,.058,tint(plinth,.76));
    batch.bar(at(a,top+.011,.019),at(b,top+.011,.019),.014,.042,tint(plaster,.84));
  }
}

function geraniums(batch, e, s, y, width, seed) {
  const {box,at,u,n} = e;
  const rand = rng(seed);
  const c = seed%3 ? 0x9d5436 : 0x794130;
  const w = Math.min(1.13,width*.78);
  const flowers = seed%2 ? [0xde245f,0xff5d92,0xffc7cf] : [0xdc2434,0xff6047,0xf12444];
  for (const sign of [-1,1]) {
    const x = s+sign*w*.328;
    box(x,y-.102,.149,.032,.032,.358,shadow,ZINC);
    batch.bar(at(x,y-.33,.021),at(x,y-.105,.269),.027,.027,shadow,ZINC);
  }
  box(s,y-.01,.211,w,.16,.201,c);
  box(s,y+.065,.211,w+.036,.038,.224,tint(c,1.3));
  box(s,y+.087,.211,w-.035,.008,.179,0x423629);
  for (let j=0;j<12;j++) {
    const x = s+w*((j+.5)/12-.5);
    const h = y+.11+rand()*.115;
    const a = at(x,y+.082,.198), center = at(x,h,.25+rand()*.082);
    const leaf = tint(j%3===0 ? 0x70a23c : 0x427337,.67+.61*rand());
    for (let k=0;k<8;k++) {
      const p = along(center,u,(rand()-.5)*.24).addScaledVector(n,rand()*.165-.05);
      p.y += .075-rand()**2*.235;
      const left = along(p,u,-.048), right = along(p,u,.048);
      right.y += .036;
      batch.face(a,left,along(p,n,.068).addScaledVector(UP,-.037),right,leaf,LEAVES);
    }
    if (j%3===0) {
      // A few trailing heads spilling over the front of the pot.
      const down = at(x+.052,y-.096-rand()*.13,.387);
      batch.pipe(center,down,.006,leaf,4,false,LEAVES);
      for (const dir of [-1,1]) {
        const node = down.clone().lerp(center,rand()*.6);
        const outer = along(node,u,.065*dir);
        batch.face(node,along(outer,UP,.022),along(outer,n,.042),along(outer,UP,-.027),leaf,LEAVES);
      }
    }
    const flower = along(center,UP,.03+rand()*.113);
    flower.x += rand()*.07-.035;
    batch.pipe(center,flower,.006,leaf,4,false,LEAVES);
    const bloom = flowers[Math.floor(rand()*flowers.length)];
    for (let k=0;k<6;k++) {
      const angle = k*1.047+seed%5;
      const p = along(flower,u,.046*Math.cos(angle)).addScaledVector(UP,.046*Math.sin(angle));
      const left = along(p,u,-.023*Math.sin(angle)).addScaledVector(UP,.023*Math.cos(angle));
      const right = p.clone().multiplyScalar(2).sub(left);
      batch.face(flower,left,along(p,n,.034),right,tint(bloom,.81+rand()*.67),LEAVES);
    }
    const bud = along(flower,n,.013);
    batch.face(along(bud,u,-.013),along(bud,UP,.014),along(bud,u,.013),along(bud,UP,-.011),0xffca63,LEAVES);
  }
}

function sash(batch, e, pane, style, seed, showFlowers) {
  const {s,y,depth,p} = pane, {hx,hy} = p;
  const {box} = e, W = hx*2, H = hy*2;
  const sill = y-hy, lintel = y+hy;
  const wood = style.sash ?? ivory, surround = style.trim;
  // The breakable pane has its dividing bars at .5 and .68, with an
  // independent strike mask for each of the four lights.
  const d = -depth+.035;
  for (const sign of [-1,1]) {
    box(s+sign*(hx-.039),y,d,.078,H,.084,wood);
    box(s,y+sign*(hy-.035),d,W,.07,.084,wood);
    box(s+sign*(hx-.082),y,d+.012,.014,H-.144,.028,shadow);
    if (surround) box(s+sign*(hx+.038),y,.012,.077,H+.065,.046,surround);
  }
  if (!p.dead) {
    box(s,y,d,.076,H-.116,.085,wood);
    box(s,y+.36*hy,d-.005,W-.12,.056,.067,wood);
    box(s-.018,y-.03,d+.049,.014,.134,.021,zinc,ZINC);
  }
  if (surround) box(s,lintel+.053,.018,W+.176,.106,.08,surround);
  box(s,sill-.045,.009,W+.194,.085,.397,style.sill ?? 0xd2cfc3);
  box(s,sill-.016,.005,W+.203,.023,.421,style.sill ? tint(style.sill,1.15) : 0xe6e5df,ZINC);
  box(s,sill-.053,.209,W+.201,.047,.021,style.sill ? style.metal : 0xb6b8b5,ZINC);
  if (showFlowers) geraniums(batch,e,s,sill+.105,W,seed);
}

function portal(batch, e, plan, style) {
  const {box,door:{s,w},at} = e;
  const h = INTERIOR.groundLift + INTERIOR.entryH + (plan.entryRise ?? 0);
  const oak = style.oak ?? 0x70462f;
  const metal = style.metal ?? 0x4c5352;
  for (const sign of [-1,1]) {
    const x = s+sign*(w*.5+.108);
    box(x,h/2,.055,.202,h,.124,oak,TIMBER);
    box(x+sign*.087,h/2,.125,.027,h,.034,0xb99872,TIMBER);
    box(x,.377,.08,.207,.754,.167,0x82766c);
    box(x,h/2,-.12,.215,h,.24,oak,TIMBER);
    batch.bar(at(x,h-.41,.12),at(x,h+.027,.756),.039,.044,metal,ZINC);
    box(x,h+.047,.446,.059,.055,.881,metal,ZINC);
    if (sign===1) {
      box(x,1.45,.144,.139,.232,.054,0xa39c89,ZINC);
      box(x,1.493,.177,.088,.068,.018,0x474739);
      box(x,1.396,.178,.044,.036,.027,0xe9e6d1);
    }
  }
  box(s,h+.066,.018,w+.46,.132,.268,oak,TIMBER);
  box(s,h+.121,.446,w+.612,.095,.949,metal,ZINC);
  box(s,h+.103,.921,w+.643,.085,.047,0x83827a,ZINC);
  for (let i=-2;i<=2;i++) box(s+i*.45,h+.173,.44,.026,.022,.909,zinc,ZINC);
  // One existing threshold. All new rails sit outside the clear opening.
  box(s,.034,.317,w+.141,.408,.638,0x938776);
  box(s,.249,.322,w+.17,.026,.644,0xbcb19e);
  box(s,.268,-.055,w,.054,.13,0x8e8071,ZINC);
}

export function dressFront(batch, edges, plan, style, groundAt) {
  const cap = plan.top-plan.y0;
  const green = plan.id===141563563, yellow = plan.id===141563488;
  for (const edge of edges) {
    const e = tools(batch,edge);
    const {box, i, len, door} = e;
    plinth(batch,e,groundAt,plan,style.wall,style.seed);
    const frieze = yellow ? 5.69 : cap-.442;
    const band = yellow ? 0xf3ead5 : tint(style.wall,1.027);
    box(len*.5,frieze,.016,len+.011,yellow ? .236 : .097,.071,band);
    box(len*.5,frieze-.069-(yellow ? .069 : 0),.026,len,.026,.092,tint(band,.67));
    if (door) portal(batch,e,plan,style);
    for (const [k,pane] of e.panes.entries()) {
      const seed = (style.seed ?? plan.id)+101*i+37*k;
      const show = style.seed!=null ? !pane.p.dead && pane.y<5 && seed%8===1 :
        green ? i===0 && pane.s<len*.5 : !yellow && (plan.id===141563524 ?
        i===0 || i===4 && k%2===1 : seed%5===1);
      sash(batch,e,pane,style,seed,show);
    }
    if (green && i===0 && e.panes.length===2) {
      // The middle bay was filled in. The old sill and thin recess remain.
      const {y,p} = e.panes[0], s = len*.5;
      batch.face(e.at(s-.6,y-p.hy,.009),e.at(s+.6,y-p.hy,.009),
        e.at(s+.6,y+p.hy,.009),e.at(s-.6,y+p.hy,.009),style.wall,NICHE,[0,0,1,0,1,1,0,1]);
      for (const side of [-1,1]) box(s+side*.61,y,.028,.064,p.hy*2,.087,style.wall);
      box(s,y+p.hy,.038,1.286,.062,.105,style.wall);
      box(s,y-p.hy,.062,1.31,.074,.164,0xb3a99b);
    }
  }
}
