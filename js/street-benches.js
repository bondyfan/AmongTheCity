import { frame } from './street-details/kit.js';

// All seats use the mapped centre and front (sin h, cos h). Keep this one
// datum for shelter seats, loose objects and the pedestrian's hip target.
export const SEAT_H=.45;
const iron=0x304541, steel=0x939fa1, charcoal=0x354046;
const models={
  iron:    {width:1.82, boards:5, thick:.034, wood:0x98502f, back:4, bottom:.53, pitch:.098, rake:.18},
  park:    {width:1.90, boards:4, thick:.048, wood:0xb1743f, back:3, bottom:.54, pitch:.133, rake:.24},
  transit: {width:1.98, boards:4, thick:.039, wood:0xca9057, back:2, bottom:.62, pitch:.104, rake:.12},
  estate:  {width:1.80, boards:3, thick:.053, wood:0x925439, back:2, bottom:.57, pitch:.139, rake:.14},
  village: {width:1.96, boards:2, thick:.069, wood:0x977044, back:1, bottom:.625,pitch:.208, rake:.17},
  street:  {width:1.76, boards:4, thick:.043, wood:0xaa7049, back:2, bottom:.55, pitch:.126, rake:.16},
  divided: {width:1.82, boards:4, thick:.038, wood:0x906843, back:3, bottom:.55, pitch:.112, rake:.16},
};

export function benchWidth(f) {
  return Math.min((models[f?._bench] ?? models.street).width, f?._benchWidth ?? Infinity);
}

export function seatOffset(f) {
  if (f._bench==='divided') return .555; // Praha hl. n., outside the two low dividers
  return benchWidth(f)<1.50 ? 0 : .38;
}

// On some squares the mapped end of a seat overlaps a mapped tree pit.
// Trim just that end, keeping the anchor, heading and opposite end fixed.
// The crowd and mesh worker both read this same usable span.
export function fitBench(f,cell,h) {
  if (!f._bench || f._bench==='divided') return f;
  const [x,z]=f.p[0], dx=Math.sin(h), dz=Math.cos(h);
  const half=benchWidth(f)/2;
  let left=-half, right=half;
  for (const t of cell.trees ?? []) {
    const [a,b]=t.p[0], u=(a-x)*dz-(b-z)*dx, v=(a-x)*dx+(b-z)*dz;
    if (v<-.71 || v>.66) continue;
    const r=Math.max(.46,Math.min(.78,(t.p[0][5]||0)/(2*Math.PI)+.1));
    if (u<0) left=Math.max(left,u+r);
    else right=Math.min(right,u-r);
  }
  if (left===-half && right===half) return f;
  if (right-left<.76) return null;
  return {...f,_benchWidth:right-left,_benchShift:(right+left)/2};
}

// A four-corner section in (depth,height), extruded along the slats.
// The boards and their uprights have the same rake, including the end grain.
function section({face},u,w,outline,c,end=c) {
  const left=outline.map(([v,y])=>[u-w/2,y,v]);
  const right=outline.map(([v,y])=>[u+w/2,y,v]);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    face(left[i],right[i],right[j],left[j],c);
  }
  face(...left,end);
  face(...right.reverse(),end);
}

function tint(c,k) {
  const channel=shift=>Math.round(((c>>shift)&255)*k);
  return channel(16)<<16 | channel(8)<<8 | channel(0);
}

export function bench(sink,x,y,z,h,col,deco,rnd,plaza,f) {
  const style=f?._bench ?? 'street';
  const m=models[style] ?? models.street, w=benchWidth(f);
  const shift=f?._benchShift ?? 0;
  const k=frame(sink,col,x+shift*Math.cos(h),y,z-shift*Math.sin(h),h), {block,line}=k;
  const {boards,thick,back,bottom,pitch,rake}=m;
  const base=SEAT_H-thick, top=bottom+back*pitch-.02;
  const wear=.92+.13*rnd(317);
  const wood=i=>tint(m.wood,wear*(.945+.11*rnd(318+i)));
  const rear=a=>-.225-(a-SEAT_H)*rake;
  const rise=(u,width,depth,paint)=>{
    const a=base-.05,b=top-.022;
    section(k,u,width,[[rear(a)-depth,a],[rear(a),a],[rear(b),b],[rear(b)-depth,b]],paint);
  };
  const step=.458/boards;
  for(let i=0;i<boards;i++) block(0,base,-.214+(i+.5)*step,w,thick,step-.012,wood(i));
  for(let i=0;i<back;i++) {
    const a=bottom+i*pitch, b=a+pitch-.016;
    section(k,0,w,[[rear(a),a],[rear(a)+thick,a],[rear(b)+thick,b],[rear(b),b]],wood(6+i),tint(m.wood,.77));
  }

  for(const s of [-1,1]) {
    const u=s*(w/2-.055), inset=s*w*.33;
    switch(style) {
      case 'iron': {
        // Splayed cast legs, a pierced diamond and a swept arm with a brass tip.
        block(u,base-.054,0,.066,.054,.51,iron);
        for(const v of [-1,1]) {
          line([u,-.043,v*.217],[u,base-.02,v*.105],.058,iron);
          block(u,-.036,v*.208,.088,.087,.104,iron);
          line([u,.093,0],[u,.216,v*.158],.028,iron);
          line([u,.216,v*.158],[u,base-.042,0],.028,iron);
        }
        rise(u,.055,.05,iron);
        line([u,SEAT_H,.15],[u,.593,.209],.047,iron);
        line([u,.593,.209],[u,.66,.15],.046,iron);
        block(u,.57,.209,.049,.048,.045,iron);
        block(u,.64,-.062,.07,.045,.434,iron);
        block(u,.643,.15,.074,.042,.042,0xb89a61);
        break;
      }
      case 'park':
        // Heavy timber side trestles and wide arm caps.
        block(u,base-.076,.003,.084,.076,.495,0x684528);
        section(k,u,.08,[[-.293,-.055],[-.21,-.055],[-.143,base],[-.22,base]],wood(11));
        section(k,u,.08,[[.146,-.055],[.231,-.055],[.16,base],[.078,base]],wood(11));
        rise(u,.076,.081,wood(12));
        block(u,SEAT_H,.149,.061,.192,.062,wood(12));
        block(u,.641,-.038,.106,.049,.52,wood(13));
        break;
      case 'transit':
        // Brushed cantilever with a recessed shoe and a contrasting edge.
        block(inset,-.052,0,.15,.105,.425,charcoal);
        section(k,inset,.116,[[-.08,.044],[.055,.044],[-.054,base],[-.176,base]],steel);
        block(inset,base-.053,-.01,.115,.053,.492,charcoal);
        rise(inset,.076,.059,steel);
        break;
      case 'estate':
        // Precast trapezoidal cheeks with a dark narrow plinth.
        block(inset,-.063,0,.162,.13,.384,0x756f64);
        section(k,inset,.188,[[-.259,.054],[.256,.054],[.2,base],[-.254,base]],0xb5b0a5,0xa39f96);
        rise(inset,.05,.05,0x45473c);
        break;
      case 'village':
        block(inset,-.066,0,.139,base+.066,.307,0x63442e);
        block(inset,base-.095,0,.128,.095,.485,wood(11));
        rise(inset,.095,.084,0x66442c);
        line([inset,.13,0],[inset*.53,base-.031,0],.068,wood(12));
        break;
      default:
        block(inset,-.046,.188,.062,base+.046,.058,charcoal);
        block(inset,-.046,-.205,.062,base+.046,.058,charcoal);
        block(inset,base-.05,-.015,.064,.05,.488,charcoal);
        rise(inset,.052,.061,charcoal);
        if(style==='divided') block(s*.29,SEAT_H,0,.053,.058,.47,charcoal);
    }
  }
  if(style==='transit') {
    block(0,base-.059,0,w-.048,.055,.107,steel);
    block(0,top-.003,rear(top)+.019,w,.032,.052,0x30616a);
  }
  if(style==='village') block(0,.125,0,w*.77,.089,.092,0x795133);
}
