import * as THREE from 'three';

// A small, filtered tile for the camera-facing surfaces. UVs follow the
// bind pose, including when a hand changes shape during a reload.
export function surfaceTile(knit = false) {
  const size = 128, bytes = new Uint8ClampedArray(size * size * 4);
  let seed = 913;
  const noise = () => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - .5;
  };
  for (let y=0, i=0; y<size; y++) for (let x=0; x<size; x++) {
    const u = x*Math.PI/64, v = y*Math.PI/64;
    const pore = noise(), warm = noise();
    const grain = knit
      ? 207 + 46*pore + 20*Math.cos(32*u + Math.sin(16*v)) + 11*Math.cos(32*v)
      : 227 + 39*pore - 14*(pore < -.41) + 6*Math.sin(3*u+v)*Math.cos(5*v-2*u);
    bytes[i++] = grain;
    bytes[i++] = grain - 8*warm;
    bytes[i++] = grain - 11*warm;
    bytes[i++] = 255;
  }
  const tile = new THREE.DataTexture(new Uint8Array(bytes.buffer),size,size);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.magFilter = THREE.LinearFilter;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}

// Millimetres along the wrist-to-elbow axis. Fold the mouth of the cuff
// back into the opening, with a cast shadow beneath the rolled edge.
const sleeve = [
  [-3,0,.21],[-3,20,.26],[-4,27,.38],[-6,31,.46],[-7,33,.74],
  [-7,35,.94],[-6,36,1],[-4,36,.86],[-3,35,.58],[-2,35,.84],
  [0,35,.96],[28,38,.96],[30,38,.81],[32,38,.48],[34,39,.63],
  [39,43,.81],[42,47,.98],[47,50,1],[53,50,.96],[59,48,.85],
  [64,46,.74],[67,45,.62],[71,47,.79],[78,51,1],[86,53,.96],
  [95,52,.87],[104,51,.88],[116,53,.96],[145,55,1],[180,57,.95],
  [220,54,.9],[251,57,1],[275,54,.92],[301,38,.88],[315,0,.8],
];
const bare = [
  [-21,0,.64],[-15,15,.71],[-8,23,.83],[0,26,.94],[8,26,.96],
  [15,27,.93],[24,28,.97],[37,29,.97],[52,31,.99],[76,34,.97],
  [104,38,1],[132,42,.95],[176,45,1],[202,44,.96],[223,41,.93],
  [251,38,.9],[274,32,.8],[289,0,.7],
];

export function forearmGeometry(short) {
  const profile = short ? bare : sleeve;
  const position = [], color = [], uv = [], index = [];
  const count = short ? 48 : 112;
  for (const [j,[z,r,tone]] of profile.entries()) {
    const rib = !short && j>=4 && j<=14;
    const drape = !short && j>=15;
    for (let i=0; i<count; i++) {
      const a = i * Math.PI*2/count;
      const seam = Math.cos(a+.48);
      const wave = Math.sin(3*a+.038*z) + .53*Math.cos(5*a-.047*z);
      const tension = Math.sin(2*a+.12*z+.7*Math.sin(3*a));
      const bunched = Math.exp(-(((z-72)/42)**2));
      const ribbing = rib ? (i%2 ? 1 : -1) : 0;
      const crease = drape ? wave*1.6 + tension*2.7*bunched : 0;
      const muscle = short ? 1.2*Math.cos(3*a+.013*z) + .7*Math.cos(a*6-.021*z) : 0;
      const radius = r && r + crease + .34*ribbing + muscle;
      const depth = z + (drape ? 6*wave+4*bunched*tension : r ? 2*seam+1.6*wave : 0);
      position.push(.001*Math.cos(a)*radius*(short ? .86 : .96), .001*Math.sin(a)*radius, .001*depth);
      const seamShade = !short && i===5 ? .68 : 1;
      const value = tone*seamShade*(rib ? .86+.12*ribbing : .97+.034*crease);
      color.push(value,value,value);
      uv.push(8*i/count,depth/31);
      if (j) {
        const s=(j-1)*count, p=s+i, q=s+(i+1)%count;
        index.push(p,q,p+count,q,q+count,p+count);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}
