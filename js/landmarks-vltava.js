// Old Town side of the Vltava. A stone facing over the earth skirt, built
// with the adjacent landmarks, without changing the navigable polygon.
import { K, hash2 } from './landmarkskit.js';

// CZ -20_-2, main river's outer ring from the channel at the monastery
// round the bridgehead to Novotného lávka. The third coordinate is the
// observed stain line, not a water level override. The river-facing normal
// is (-dz,dx), including at the narrow returns beside the mills.
export const OLD_TOWN_BANK = [
  [-96177.7,-6223.1,186.9], [-96166.4,-6162.9,186.29], [-96162,-6152.8,186.31],
  [-96165.3,-6105.8,186.67], [-96176.2,-6108.9,186.57], [-96180.4,-6154.6,186.21],
  [-96184.6,-6155.1,186.18], [-96190,-6134,186.24], [-96189.7,-6110,186.48],
  [-96192,-6087.3,186.74], [-96189.3,-6084,186.81], [-96193.9,-6065,186.91],
  [-96193.6,-6053.9,187], [-96190.8,-6043.4,187.1], [-96182.9,-6051.5,187.16],
  [-96166.7,-6047.8,187.36], [-96169.7,-6032.6,187.37], [-96168.6,-6000.1,187.47],
  [-96174.6,-6001.5,187.46], [-96174.6,-6011.5,187.39], [-96231.3,-6013.5,187.01],
  [-96243.6,-6066.9,186.14], [-96249.7,-6060.1,186.14], [-96242,-6010.3,187.01],
  [-96240,-5959.1,187.5], [-96236.3,-5957.1,187.5], [-96229.9,-5959,187.48],
  [-96228.3,-5961.9,187.48], [-96229.2,-5966.2,187.48], [-96175.9,-5964.9,187.53],
];

const mix = (a,b,t) => a + (b-a)*t;
// At the tower the footways lift the rendered earth above the height
// grid. Follow the top edges of those triangles in chunk -802,-51. Each
// list covers one outline segment, sampled at equal stations along it.
const approach = {
  8:[186.92,187.31,187.78,188.49,190.53],
  9:[190.53,192.27],
  10:[192.27,192.2,192.21,190.85,190.85],
  11:[190.85,190.61,190.58],
  12:[190.58,189.98,186.69],
  13:[186.69,191.43,192.3],
  14:[192.3,192.3,192.38,192.31,192.3],
  15:[192.3,190.7,188.17],
};
const stones = [0x867b6b,0x756d62,0x968a77,0x776a5d,0x736e5e,0x9c8b73,0x71675b];
const damp = [0x595441,0x736854,0x605e4d,0x77705a,0x564f42];
const coping = [0xa29680,0x8c816f,0x998e7c,0x877967,0x9c8d79];
const leaves = [0x545e24,0x738037,0x8e913d,0x64752d,0x424e21];
const pick = (palette,t) => palette[Math.floor(palette.length*t)];

const runs = OLD_TOWN_BANK.slice(1).map(([x,z],i) => {
  const [ax,az] = OLD_TOWN_BANK[i], dx = x-ax, dz = z-az;
  const len = Math.hypot(dx,dz);
  return {len, nx:-dz/len, nz:dx/len};
});

// Shared mitres keep the top, batter and submerged toe continuous even
// when consecutive runs are owned by different chunks.
function corner(i) {
  const a = runs[i-1] ?? runs[i], b = runs[i] ?? a;
  const scale = 1/(1+a.nx*b.nx+a.nz*b.nz);
  return [(a.nx+b.nx)*scale,(a.nz+b.nz)*scale];
}

function tuft(kit,[x,y,z],seed,size) {
  for (let i=0; i<7; i++) {
    const theta = 2.4*i+seed, dx = Math.cos(theta), dz = Math.sin(theta);
    const r = size*(.16+.46*hash2(seed,i)), h = size*(.52+.64*hash2(seed,i,1));
    const w = size*(.06+.13*hash2(seed,i,2));
    const a = [x+dx*r-dz*w,y-.04,z+dz*r+dx*w];
    const b = [x+dx*r+dz*w,y-.04,z+dz*r-dx*w];
    const c = [x+dx*(r+.55*size),y+h,z+dz*(r+.55*size)];
    kit.set(pick(leaves,hash2(seed,i,3)));
    kit.tri(a,b,c,0,1,0);
    kit.tri(a,b,c,0,-1,0);
  }
}

// Low, trailing clumps in the damper joints. Each leaf folds over a
// raised midrib so the sun catches one half and the other stays dark.
function creeper(kit,[x,y,z],seed,size,nx,nz) {
  for (let j=0;j<8;j++) {
    const side = Math.cos(2.4*j)*size, drop = size*(.24+hash2(seed,j));
    const span = size*(.16+.32*hash2(seed,j,3));
    const P = (s,h,d) => [x+s*nz+d*nx,y+h,z-s*nx+d*nz];
    const d = size*(.26+.26*hash2(seed,j,4));
    const root = P(side*.37,.03,-.034), tip = P(side,-drop,d);
    const rib = P(side*.69,-drop*.42,d+.044);
    kit.set(pick(leaves,hash2(seed,j,2)));
    for (const sign of [-1,1]) {
      const leaf = P(side*.69+sign*span,-drop*.47,d*.64);
      kit.tri(root,rib,leaf,nx,.3,nz);
      kit.tri(leaf,rib,tip,nx,.3,nz);
    }
  }
}

function facing(kit,ctx,i) {
  const [x0,z0,y0] = OLD_TOWN_BANK[i], [x1,z1,y1] = OLD_TOWN_BANK[i+1];
  const {len,nx,nz} = runs[i];
  const [ax,az] = corner(i), [bx,bz] = corner(i+1);
  const lawn = i >= 20 && i <= 23;
  const dressed = i===22 || i===23;
  const x = t => mix(x0,x1,t), z = t => mix(z0,z1,t);
  const position = (t,y,d) => [x(t)+d*mix(ax,bx,t),y,z(t)+d*mix(az,bz,t)];
  const water = t => mix(y0,y1,t);
  const samples = Math.ceil(len/30); // same end points as the terrain skirt
  const profile = approach[i];
  const land = t => Math.max(ctx.terrain.heightAt(x(t),z(t)),water(t)+.09);
  const crown = t => {
    const k = Math.min(samples-1,Math.floor(t*samples));
    const chord = mix(land(k/samples),land((k+1)/samples),t*samples-k);
    let rim = Math.max(chord,land(t));
    if (profile) {
      const u = t*(profile.length-1), j = Math.min(profile.length-2,Math.floor(u));
      rim = Math.max(rim,mix(profile[j],profile[j+1],u-j));
    }
    return rim+.135;
  };
  const count = profile ? (profile.length-1)*2 : Math.ceil(len/(dressed ? 1.24 : 3.2));
  const station = j => (j + (!profile && j && j<count ? (hash2(i,j)-.5)*.54 : 0))/count;
  for (let j=0; j<count; j++) {
    const a = station(j), b = station(j+1), mid = (a+b)/2;
    if (ctx.chunkOf(x(mid),z(mid)) !== ctx.key) continue;
    const seed = i*100+j;
    const section = t => {
      const top = crown(t), joint = top-.17;
      const line = Math.min(joint-.05,water(t)+.27+.11*hash2(x(t)*10,z(t)*10,5));
      const P = (h,d) => position(t,h,d);
      return [P(183.7,.24),P(line,.19),P(joint,.082),P(joint,.16),
        P(top-.04,.16),P(top,.115),P(top,-.43),P(land(t)-.95,-.43)];
    };
    const A = section(a), B = section(b);
    const strip = (k,dx,dy,dz) => kit.quad(A[k],B[k],B[k+1],A[k+1],dx,dy,dz);
    kit.set(dressed ? 0x504936 : 0x635c48,K.stone);
    strip(0,nx,0,nz);
    kit.set(dressed ? 0x726651 : 0x807464,K.stone);
    strip(1,nx,0,nz);
    strip(2,0,-1,0);
    kit.set(pick(coping,hash2(seed,3)),K.stone);
    strip(3,nx,0,nz);
    strip(4,0,1,0);
    strip(5,0,1,0);
    strip(6,-nx,0,-nz);
    if ((lawn || (i>=5 && i<=9)) && hash2(seed,4)<.6) {
      const size = .22+.26*hash2(seed,8);
      const y = mix(A[5][1],B[5][1],.5);
      tuft(kit,position(mid,y-.12,-.55),seed,size);
      tuft(kit,position(mix(a,b,.77),y-.09,-.46),seed+88,size*.77);
      if (hash2(seed,7)<.36) creeper(kit,position(mid,y-.04,.15),seed,size*1.35,nx,nz);
    }
  }
  // The garden wall can be approached within arm's reach by boat. Give
  // individual stones worn arrises and recessed mortar. The continuous
  // core above closes the joints down past both versions of the riverbed.
  if (!dressed) return;
  for (let row=0; row<6; row++) {
    const n = Math.round(len/(.63+.29*hash2(i,row)));
    const cut = j => (j===0 || j===n ? j : j+(hash2(i+row,j,7)-.5)*.62)/n;
    for (let j=0;j<n;j++) {
      const a = cut(j), b = cut(j+1), mid = (a+b)/2;
      if (ctx.chunkOf(x(mid),z(mid)) !== ctx.key) continue;
      const seed = i*1000+row*100+j, step = .36;
      const seam = (t,k) => k ? .04*Math.sin(t*len*2.7+k*7.3) : 0;
      const left = crown(a)-.176-step*row, right = crown(b)-.176-step*row;
      const above = (left+right)*.5-water(mid);
      if (above<-.08) continue;
      const face = .123+.112*Math.min(1,(row+.6)*step/Math.max(.4,above+row*step))
        +.045*hash2(seed,1);
      const end = (t,h,sign) => {
        const q = t+sign*(.01+.048*hash2(seed,sign,2))/len;
        const r = t+sign*(.01+.048*hash2(seed,sign,3))/len;
        const h0 = h-step+.008+seam(t,row+1), h1 = h-.004+seam(t,row);
        const d = face+.025*hash2(seed,sign,4);
        return [position(t,h0,d-.048),position(t,h1,d-.062),
          position(q,h1-.012-.032*hash2(seed,sign,6),d),
          position(r,h0+.011+.034*hash2(seed,sign,7),d+.023)];
      };
      const A = end(a,left,1), B = end(b,right,-1);
      kit.set(pick(above<.26+hash2(seed,9)*.3 ? damp : stones,hash2(seed,3)));
      // Shallow, off-centre facets break up the reflections on split stone.
      const peak = position(mix(a,b,.2+.6*hash2(seed,10)),
        (left+right)*.5-step*(.27+.46*hash2(seed,11)),face+.038+.023*hash2(seed,12));
      if (above>.32 && hash2(seed,15)>.45) {
        kit.tri(A[2],B[2],peak,nx,0,nz);
        kit.tri(B[2],B[3],peak,nx,0,nz);
        kit.tri(B[3],A[3],peak,nx,0,nz);
        kit.tri(A[3],A[2],peak,nx,0,nz);
      } else kit.quad(A[2],B[2],B[3],A[3],nx,0,nz);
      kit.quad(A[1],B[1],B[2],A[2],0,1,0);
      kit.quad(A[0],B[0],B[3],A[3],0,-1,0);
      kit.quad(...A,-nz,0,nx);
      kit.quad(...B,nz,0,-nx);
      if (above>.32 && hash2(seed,4)<.11) {
        tuft(kit,position(a,left-.04,face-.017),seed,.12+.17*hash2(seed,5));
        if (hash2(seed,13)<.52) creeper(kit,A[2],seed,.23+.19*hash2(seed,14),nx,nz);
      }
    }
  }
}

function buildBank(kit,ctx) {
  if (!ctx.terrain) return;
  kit.ao = false;
  for (let i=0;i<runs.length;i++) facing(kit,ctx,i);
}

export const VLTAVA_BANK = {
  id:'staromestske-nabrezi', region:'praha',
  box:[-96252,-6225,-96160,-5955], build:buildBank,
};
