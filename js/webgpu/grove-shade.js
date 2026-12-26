// Beyond the moving close canopy, one texel covers four metres. Each
// streamed tile has an apron for overlapping crowns. Wrap in world space
// so travelling a chunk never shifts a shadow, including at negative X/Z.
const SIZE = 256, STEP = 4, PAD = 5, RANGE = 3;
const offsets = [];
for (let z = -RANGE; z <= RANGE; z++) for (let x = -RANGE; x <= RANGE; x++) {
  offsets.push({ x, z, d: x*x + z*z });
}
offsets.sort((a,b) => a.d - b.d);

function raster(trunks, tile) {
  const { x, z, edge, key } = tile;
  const pixels = new Uint8ClampedArray(edge * edge * 3);
  trunks.visitCrowns(key, (cx, cz, radius, height) => {
    const u = cx / STEP - x - .5, v = cz / STEP - z - .5;
    const r = Math.min(PAD, Math.max(1.4, (radius + 3.4) * .36));
    const leaf = Math.min(r, radius / STEP + .58);
    const x1 = Math.min(edge-1, Math.floor(u+r)), z1 = Math.min(edge-1, Math.floor(v+r));
    for (let j = Math.max(0, Math.ceil(v-r)); j <= z1; j++) {
      for (let i = Math.max(0, Math.ceil(u-r)); i <= x1; i++) {
        const d = (i-u)**2 + (j-v)**2;
        if (d >= r*r) continue;
        const k = (j*edge + i)*3;
        pixels[k] += 165 * (1 - d/(r*r))**2;
        if (d < leaf*leaf) {
          pixels[k+1] += 255 * (1 - d/(leaf*leaf));
          pixels[k+2] = Math.max(pixels[k+2], height * 8);
        }
      }
    }
  });
  return pixels;
}

export class GroveShade {
  tiles = [];
  data = new Uint8ClampedArray(SIZE * SIZE * 4);

  update(world, eye, settings, textures) {
    const trunks = settings.trees !== false && world?.trunks;
    let dirty = false;
    if (!trunks?.visitCrowns) {
      if (!this.tiles.length) return;
      this.tiles = [];
      dirty = true;
    } else {
      const x = Math.floor(eye.x / trunks.chunk), z = Math.floor(eye.z / trunks.chunk);
      if (!this.tiles.length || x !== this.x || z !== this.z) {
        const old = new Map(this.tiles.map(t => [t.key,t]));
        const span = trunks.chunk / STEP;
        this.tiles = offsets.map(o => {
          const i = x + o.x, j = z + o.z, key = i + ',' + j;
          const tile = old.get(key);
          old.delete(key);
          return tile || { key, x: i*span-PAD, z: j*span-PAD, edge: span+PAD*2 };
        });
        dirty = old.size > 0;
        this.x = x;
        this.z = z;
      }
      // Only decode newly streamed records. Removals are immediate, even
      // when a teleport puts more work in the queue than fits this frame.
      let budget = 3;
      for (const tile of this.tiles) {
        const rec = trunks.recs.get(tile.key);
        if (rec === tile.rec) continue;
        if (tile.rec) {
          tile.rec = tile.pixels = undefined;
          dirty = true;
        }
        if (!rec || budget === 0) continue;
        budget--;
        tile.rec = rec;
        tile.pixels = raster(trunks, tile);
        dirty = true;
      }
    }
    if (!dirty) return;
    const data = this.data;
    data.fill(0);
    for (const {x,z,edge,pixels} of this.tiles) {
      if (!pixels) continue;
      for (let j = 0; j < edge; j++) {
        const row = ((j + z) & (SIZE-1)) * SIZE;
        for (let i = 0; i < edge; i++) {
          const src = (j*edge+i)*3;
          if (!pixels[src] && !pixels[src+1]) continue;
          const dst = (row + ((i + x) & (SIZE-1)))*4;
          data[dst] += pixels[src];
          data[dst+1] += pixels[src+1];
          data[dst+2] = Math.max(data[dst+2],pixels[src+2]);
        }
      }
    }
    textures.device.queue.writeTexture({texture:textures.normals,origin:[0,0,textures.groveLayer]},
      data,{bytesPerRow:SIZE*4},[SIZE,SIZE]);
  }
}
