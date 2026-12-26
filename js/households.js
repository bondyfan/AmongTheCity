// Fixed vocabulary shared by the streaming mesh, the street pass and the shell.
// Four openings per atlas run. A pair shares a textile, the two blinds can move
// separately. The Section is the nearest actual address to the run centre.
import { BAYS, rnd } from './typologycells.js';

export function frontSeed(f, use, family) {
  if (f.sealed || !['panel','house','block','tenement','nova','functional','brick'].includes(family)
    || !['house','flats','shop','hotel','restaurant'].includes(use)) return 0;
  // Mix both halves: tile ids can exceed a uint32.
  const id = f._id ?? 0;
  return (Math.imul(id, 0x85ebca6b) ^ Math.imul(Math.floor(id / 4294967296),0x1b873593)) || 1;
}

// Do not change the balcony layout. The outer two long edges are the only
// places where the shell actually builds projecting slabs.
export function balconyEdges(ring, roles) {
  const edges = [];
  for (let i=0; i<ring.length; i++) {
    if (roles[i] !== 0 && roles[i] !== 1) continue;
    const a=ring[i], b=ring[(i+1)%ring.length], L=Math.hypot(b[0]-a[0], b[1]-a[1]);
    if (L>=9) edges.push({i,L});
  }
  return edges.sort((a,b)=>b.L-a.L).slice(0,2);
}

export function sectionOf(ring, edge, cols, run, entries) {
  if (!entries || entries.length<2) return 0;
  const a=ring[edge], b=ring[(edge+1)%ring.length], start=run*BAYS;
  const t=(start+Math.min(BAYS,cols-start)*.5)/cols;
  const x=a[0]+(b[0]-a[0])*t, z=a[1]+(b[1]-a[1])*t;
  let best=Infinity, found=0;
  for(let i=0;i<entries.length;i++) {
    const d=(entries[i].x-x)**2+(entries[i].z-z)**2;
    if(d<best){best=d;found=i}
  }
  return found;
}

export const paintIndex = (seed,section) => ((seed>>>0) + section * 2) % 5;

// Matching joinery for one house. The run's group of 24 also identifies
// the finish at a distance, independently of the four plaster atlas cells.
export const joinery = [
  {sash:0x75462c, oak:0x69391e, metal:0x454947, sill:0xc9beab, shutter:0x875338},
  {sash:0x43594e, oak:0x365043, metal:0x434842, sill:0xe1d6c1, shutter:0x526d61},
  {sash:0xdacea9, oak:0x714431, metal:0x5b5950, sill:0xb8b3a5},
  {sash:0x394147, oak:0x3e4547, metal:0x30383c, sill:0x858e91},
  {sash:0xe2e1d7, oak:0x476166, metal:0x595c5c, sill:0xb4bbb9},
];

export function homeRun(seed,edge,storey,run,section) {
  if (!seed) return 0;
  const m=seed ^ Math.imul(edge+1, 0x27d4eb2d) ^ Math.imul(storey+1,0x45d9f3b)
    ^ Math.imul(run+1,0x9e3779b1) ^ Math.imul(section,0x165667b1);
  // 120 rows by four bays. Refits are grouped by entrance.
  return 1+24*paintIndex(seed,section)+Math.floor(rnd(m,781)*24);
}

export function codeFor(plan,edge,storey,bay,cols) {
  const run=Math.floor(bay/BAYS);
  return homeRun(plan.rows.seed,edge,storey,run,
    sectionOf(plan.ring,edge,cols,run,plan.block?.entrances));
}

// Store a signed row in the unused precision within a nearest-sampled texel.
// The 16-bit codec round trip is exact. Old centres (127/128) remain neutral.
// Negative selects loggias on slabs or domestic joinery on house cells.
export function withRun(lv,code,dressed) {
  if (!code) return lv;
  return (Math.floor(lv*256)*256 + 128 + (dressed ? -1 : 1)*(code+4))/65535;
}

const enamel = [0x9db5b8,0xd1c2a8,0xbbc5af,0xa7b5c6,0xc69d88];
const coastal = [0x76a9a0,0xd9dbc4,0xabcbbc,0x97b5b9,0xcbb591];
const banks=new Map();
export function householdBank(island=false) {
  if (banks.has(island)) return banks.get(island);
  const bytes=new Uint8Array(121*BAYS*4);
  const spec=[];
  for(let code=1;code<=120;code++) for(let b=0;b<BAYS;b++) {
    const pair=code*2+(b>>1), i=code*BAYS+b;
    const tint=Math.floor(rnd(pair,341)*4);
    const r=rnd(pair,452)*.66+rnd(i,317)*.34;
    const blind=Math.round(Math.max(0,Math.min(14,(r-(island ? .12:.29))*21)));
    const cover=rnd(i,93);
    const glazed=!island && cover<.235;
    const flowers=cover>(island ? .65:.72);
    const change=rnd(i,522);
    const paint=Math.floor((code-1)/24);
    const rail=change<.26 ? (island?0xf9f3df:0xe0ded3)
      : change>.86 ? (island?0x568b83:0x738a90) : (island?coastal:enamel)[paint];
    const value=blind+16*tint+(flowers?64:0)+(glazed?128:0);
    spec[i]={rail,blind,tint,glazed,flowers,value};
    bytes.set([rail>>16,(rail>>8)&255,rail&255,value],i*4);
  }
  const bank={bytes,spec};
  banks.set(island,bank);
  return bank;
}
export function homeAt(rows,code,bay) {
  return householdBank(rows.region==='mahe').spec[code*BAYS+(bay%BAYS)];
}
