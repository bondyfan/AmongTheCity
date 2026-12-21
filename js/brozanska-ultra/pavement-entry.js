// Where a house opens directly onto a raised pavement, the tiled floor
// ends inside the reveal. Bridge it to the walk with a stone threshold.
// The vertices used for support are also those of the rendered top.
export function pavementEntry(batch, edge, plan, world) {
  if (!edge || !plan.floors?.[0] || !world.heightAt) return;
  const { s, w } = edge.door;
  const y = plan.floors[0].y;
  const { x, z } = edge.at(s, 0);
  const walk = world.heightAt(x, z, y + .5, 0);
  if (!(walk > y && walk < y + .32)) return;
  const half = w / 2 - .022;
  const points = (d, h) => [-half, half].map(u => edge.at(s + u, h - plan.y0, d));
  const rows = [points(-1.06, y + .004), points(-.23, walk + .009), points(.04, walk + .009)];
  const triangles = [];
  for (let i=1; i<rows.length; ++i) {
    const [a,b] = rows[i-1], [d,c] = rows[i];
    batch.face(a,b,c,d,0x9b8973);
    triangles.push([a,b,c], [a,c,d]);
  }
  const vertices = triangles.map(t => t.map(p => p.toArray()));
  let bound, remove = [];
  return contacts => {
    if (contacts === bound) return;
    for (const drop of remove) drop();
    bound = contacts;
    remove = contacts ? vertices.map(t => contacts.triangle(...t)) : [];
  };
}
