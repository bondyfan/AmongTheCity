import { LIMIT } from '../../server-city/races/course.js';
import { poseAt } from './timing.js';

const DELAY=180; // Two packets at 12 Hz. Never predict motion beyond the latest pose.

// Temporary display samples only. No path from this queue into record() or a PB.
export function liveStream(name) {
  const car={live:true,personal:false,name};
  const rows=[];
  let previous, cursor;
  function push(row) {
    if (!Array.isArray(row) || row.length!==5 || !row.every(Number.isSafeInteger)) return;
    const [ms,x,z,y,h]=row;
    if (ms<0 || ms>LIMIT || Math.abs(x)>120000 || Math.abs(z)>120000 ||
        y<0 || y>8000 || Math.abs(h)>3142 || ms<=cursor) return;
    const next=rows.findIndex(r=>r[0]>=ms);
    if (next<0) rows.push(row);
    else if (rows[next][0]!==ms) rows.splice(next,0,row);
    if (rows.length>72) rows.shift(); // Cover up to 5 s of clock drift at 12 Hz.
  }
  function at(ms) {
    if (!rows.length) return null;
    const newest=rows.at(-1)[0];
    if (rows[0][0]>ms) return null;
    const dt=ms-previous;
    // Run on the physics timeline. A late packet may fill a hole ahead of
    // the cursor, but cannot rewind the car or move it a second in a frame.
    if (cursor==null || dt>1800 || cursor<rows[0][0]) cursor=Math.max(rows[0][0],Math.min(ms,newest)-DELAY);
    else {
      const rate=Math.max(.8,Math.min(1.25,1+(newest-cursor-DELAY)/550));
      cursor=Math.min(ms,newest,cursor+Math.max(0,dt)*rate);
    }
    previous=ms;
    while (rows.length>2 && rows[1][0]<=cursor) rows.shift();
    car.pose=rows.length===1 ? {x:rows[0][1]/10,z:rows[0][2]/10,y:rows[0][3]/10,heading:rows[0][4]/1000}
      : poseAt(rows,cursor);
    car.ms=Math.floor(cursor);
    return car;
  }
  return {push,at,get latest(){return rows.at(-1)?.[0];}};
}
