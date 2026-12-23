// The two rings finish independently. Keep their roots in separate channels
// of one world-aligned texture, so publishing either ring never moves the
// other. A 320 m period contains the larger disc (302 m) and divides the
// ortho shader's 4800 m coordinate wrap. Each texel spans two metres.
import * as THREE from '../libs/three.module.js';

export const ROOT_SPAN=320;
const N=ROOT_SPAN/2;
const pixels=new Uint8Array(N*N*2);
const rows=new Uint8Array(N*N);
const density=new THREE.DataTexture(pixels,N,N,THREE.RGFormat);
density.wrapS=density.wrapT=THREE.RepeatWrapping;
density.magFilter=density.minFilter=THREE.LinearFilter;
density.needsUpdate=true;
const turf=new THREE.Vector3(), tuft=new THREE.Vector3();
export const grassBedUniforms={
  uRootCentre:{value:turf},
  uTuftCentre:{value:tuft},
  uRootDensity:{value:density},
};

// A single empty texel between sparse clumps exposed a square of black
// photo next to paths. Filter only the sparse evidence for dark ground
// with a 1-2-1 kernel, including across both edges of the repeating grid.
// The foreground channel still follows the exact dense planting.
function filterTufts() {
  for(let z=0;z<N;z++) for(let x=0;x<N;x++) {
    const k=2*(z*N+x)+1;
    const left=k+(x===0 ? 2*N-2 : -2);
    const right=k+(x===N-1 ? 2-2*N : 2);
    rows[z*N+x]=(pixels[left]+2*pixels[k]+pixels[right]+2)>>2;
  }
  for(let z=0;z<N;z++) {
    const prev=((z+N-1)%N)*N, next=((z+1)%N)*N;
    for(let x=0;x<N;x++) {
      const k=z*N+x;
      pixels[2*k+1]=(rows[prev+x]+2*rows[k]+rows[next+x]+2)>>2;
    }
  }
}

export function publishRoots(layer,cx,cz) {
  if (!layer) { turf.z=tuft.z=0; return; }
  const channel=layer.name==='tuft' ? 1 : 0;
  const centre=channel ? tuft : turf;
  // Sparse clumps are 1.58 m apart, dense ones just 34 cm.
  const weight=channel ? 255 : 15;
  const a=layer.mesh.instanceMatrix.array;
  for(let i=channel;i<pixels.length;i+=2) pixels[i]=0;
  for(let i=12;i<16*layer.full;i+=16) {
    const x=Math.floor(a[i]*.5), z=Math.floor(a[i+2]*.5);
    const u=x-N*Math.floor(x/N), v=z-N*Math.floor(z/N);
    const k=2*(u+v*N)+channel;
    pixels[k]=Math.min(255,pixels[k]+weight);
  }
  if (channel) filterTufts();
  centre.set(cx,cz,1);
  density.needsUpdate=true;
}
