// Optional detail for the existing quantized walking sample. No geometry,
// shooter identifiers, health or new messages. Keep the ordinary rows usable
// by older peers and by clients that don't have this person's schedule yet.
const LIMIT = 32;

export function writeFright(frame, rows, peds, time) {
  let active;
  for (const p of peds.peds) {
    if (p.sch && p.state === 'walk' && p.fright?.until > time)
      (active ??= new Map()).set(p.sch.key, p);
  }
  if (!active) return;
  const list = [];
  for (let i = 0; i < rows.length && list.length < LIMIT; i++) {
    const [type, key, gen] = rows[i];
    const p = type === 1 && active.get(key);
    if (!p || p.sch.gen !== gen) continue;
    const f = p.fright;
    list.push([i, Math.round((time-f.start)*100),
      Math.ceil((f.until-time)*100), f.dir, f.lane, Math.round(f.left*100)]);
  }
  if (list.length) frame.fright = list;
}

export function readFright(ev, walkers) {
  if (!Array.isArray(ev.fright) || ev.fright.length > LIMIT) return;
  for (const a of ev.fright) {
    if (!Array.isArray(a) || a.length !== 6 || !a.every(Number.isSafeInteger)) continue;
    const [i, age, duration, dir, lane, cm] = a, row = ev.rows[i];
    if (row?.[0] !== 1 || age < -25 || duration < 1 || duration > 800 || age+duration > 800 ||
        dir < -1 || dir > 2 || Math.abs(lane) !== 1 || cm < 0 || cm > 1600 ||
        (cm && Math.abs(dir)!==1)) continue;
    const m = walkers.get(row[1]);
    if (m && m.gen === row[2]) m.fright = {
      start:ev.time-age/100, until:ev.time+duration/100, dir, lane, left:cm/100,
    };
  }
}
