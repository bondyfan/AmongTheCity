// The district survey assigns one seed to adjoining sections of a slab.
// Keep the mapped wall colour and the household's enamel. Only the new
// insulation, entrance returns and rail fittings use this smaller palette.
import { WIN_W } from './typologycells.js';

// Mineral render, deeper reveal and sun-bleached infill.
const finishes = [
  [0xc58460, 0x865644, 0xe7caaa],
  [0x819cae, 0x435f73, 0xc3d2d7],
  [0xc4a36a, 0x876b4c, 0xe7dcbf],
  [0xa99687, 0x645751, 0xded3c4],
  [0x789784, 0x435f59, 0xc7d6c6],
  [0x78979c, 0x405e66, 0xc3d4d3],
];
const finish = seed => finishes[(seed >>> 8) % finishes.length];

// Take the width from the actual door bay, including the case where
// the door straddles two bays. Keep the existing posts, intercom, address
// plate, canopy and the full height of the opening clear on a slope.
function portal(L,h,pitch,door,form,tone,shadow,put) {
  const c=L*door.t, r=door.w/2;
  for (const side of [-1,1]) {
    const edge=c+side*r;
    const next=side>0 ? Math.ceil(edge/pitch)*pitch : Math.floor(edge/pitch)*pitch;
    const room=Math.min(side>0 ? L-edge : edge,Math.abs(next-edge)+pitch*.18)-.06;
    const width=Math.min(room,form===0 ? .8 : form===1 ? 1.08 : .68);
    if (width<.32) continue;
    put(edge+side*(width/2+.02),h/2,width-.04,h-.028,.036,tone);
    const strip=form===1 ? .115 : .063;
    if (width-strip>=.7) {
      put(edge+side*(width-strip/2),h/2,strip,h-.032,.12,shadow);
    }
  }
}

function gable(L,h,levels,fi,seed,form,tone,shadow,light,put) {
  const flip=seed & 1;
  const bottom=fi ? .008 : .61;
  const stripe=(from,to,col,depth)=>{
    const u=L*(from+to)/2;
    put(flip ? L-u : u,(h+bottom)/2,L*(to-from),h-bottom-.016,depth,col);
  };
  if (form===0) {
    stripe(.09,.38,tone,.074);
    stripe(.38,.47,light,.055);
    stripe(.495,.518,shadow,.089);
  } else if (form===1) {
    // Two coats meet along a step at the upper third of the gable.
    const upper=fi>=Math.ceil(levels*2/3);
    stripe(.06,upper ? .49 : .24,light,.055);
    stripe(upper ? .49 : .24,.76,tone,.074);
    stripe(.78,.84,shadow,.089);
  } else {
    stripe(.18,.31,tone,.074);
    stripe(.345,.655,light,.055);
    stripe(.69,.82,tone,.074);
  }
}

// Shared between the merged street mesh and the destructible shell.
// The biggest window in a substituted atlas row has a 64% opening and
// may reach 84% of the storey. Keep even those panes clear.
export function slabCourses(style,L,h,levels,fi,role,doors,put) {
  const {seed}=style, form=seed%3;
  const [tone,shadow,light]=finish(seed);
  const n=Math.max(1,Math.round(L/WIN_W)), pitch=L/n;
  if (!fi && role!==1) {
    for (const door of doors) portal(L,h,pitch,door,form,tone,shadow,put);
  }
  if (role===2) {
    if (fi || !doors.length) gable(L,h,levels,fi,seed,form,tone,shadow,light,put);
    return;
  }
  if (!fi) return;
  const last=fi===levels-1;
  // On five-address blocks the long course alone takes up to 20 of
  // 36 attachment slots. Give all five staircases priority on floor one.
  if (last || (fi===1 && form!==1 && role!==1 && doors.length<=3)) {
    const height=last ? .13*h : .085*h;
    put(L/2,last ? h-.04-height/2 : .055+height/2,L-.04,height,.064,
      last && form===2 ? shadow : tone);
  }
  if (!doors.length || n<3) return;
  // A set of entrance doors belongs to a single edge. Snap each staircase
  // to a window or a pair of windows, with uprights in the solid joints.
  const pier=pitch*(form===1 ? .32 : .245);
  for (const door of doors) {
    const t=door.t*n, joint=Math.round(t);
    const pair=Math.abs(t-joint)<.23;
    const left=pair ? joint-1 : Math.floor(t), right=left+(pair ? 2 : 1);
    if (left<1 || right>=n) continue;
    const x=(left+right)*pitch/2, w=(right-left)*pitch-pier;
    for (const j of [left,right]) put(j*pitch,h/2,pier,h-.022,.085,tone);
    put(x,h*.092,w-.01,h*.172,.081,form===0 ? shadow : tone);
    if (!last && form!==2) put(x,h*.93,w-.01,h*.13,.081,form===1 ? light : tone);
  }
}

// Near-only folded sills and aprons, after pragueBays excludes doors,
// storefronts and the occupied loggia modules.
export function slabBay(style,x,i,fi,pitch,width,sill,put) {
  const {seed}=style, form=seed%3;
  if ((i+(seed>>>4))%4>=2 || sill<.52) return;
  const [tone,shadow,light]=finish(seed);
  const w=Math.min(pitch-.24,width+.14);
  if (fi && form!==1) put(x,sill-.233,w-.09,.294,.046,form===0 ? light : tone);
  put(x,sill-.069,w,.096,.178,form===1 ? shadow : 0xe4e3db);
}

// Mounted on the existing weak infill, in railFittings' local frame.
// A hit takes the inserts away with it. No extra slab, rail or collider.
export function slabRail(style,home,k,cheap,put) {
  const {seed}=style, form=seed%3;
  const [tone,shadow,light]=finish(seed);
  const side=(k+seed)&1 ? 1 : -1;
  const split=!cheap && home.tint===2 && !home.flowers && !home.glazed;
  if (form===0) {
    put(0,.224,.051,2.18,.158,.039,shadow);
    if (!cheap && !split) put(0,.58,.057,.044,.739,.04,0xdedfd9);
  } else if (form===1) {
    put(side*.834,.53,.051,.486,.771,.039,tone);
    if (!cheap && !split) put(side*.574,.53,.057,.048,.8,.041,shadow);
  } else {
    put(0,.524,.051,2.18,.084,.039,light);
    if (!cheap) put(0,.44,.052,2.18,.034,.04,shadow);
  }
  // Short opaque privacy returns on selected open stacks. Stay inside
  // the existing side cheek and leave enclosed loggias to their glazing.
  if (!cheap && !home.glazed && (k+seed)%3===0) {
    put(side*1.133,1.442,-.642,.065,.855,1.21,light);
  }
}
