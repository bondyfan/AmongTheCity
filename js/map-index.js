// Lookup cost during play depends on the local view, not country area.
// Include owners of rivers stretching outside their home tile. A long owner
// still passes the exact point-to-bounds distance test in geo.js.
export function nearbyTiles(tiles, tileBy, size) {
  const water = new Map(), large = [];
  for (const t of tiles) {
    if (t.wb?.length !== 4 || !t.wb.every(Number.isFinite)) continue;
    const [a,b,c,d] = t.wb.map(v => Math.floor(v/size));
    if ((c-a+1)*(d-b+1)>256) { large.push(t); continue; }
    for (let x=a; x<=c; x++) for (let z=b; z<=d; z++) {
      if (x===t.tx && z===t.tz) continue;
      const key=x+','+z;
      if (!water.has(key)) water.set(key,[]);
      water.get(key).push(t);
    }
  }
  return (x,z,r,includeWater=false) => {
    const a=Math.ceil((x-r)/size)-1, b=Math.ceil((z-r)/size)-1;
    const c=Math.floor((x+r)/size), d=Math.floor((z+r)/size);
    if ((c-a+1)*(d-b+1)>tiles.length) return tiles;
    const picked=new Set(includeWater ? large : []);
    for (let i=a;i<=c;i++) for (let j=b;j<=d;j++) {
      const key=i+','+j, owner=tileBy.get(key);
      if (owner) picked.add(owner);
      if (includeWater && water.has(key)) for (const t of water.get(key)) picked.add(t);
    }
    return [...picked].sort((a,b)=>a.slot-b.slot);
  };
}
