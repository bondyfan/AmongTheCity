// One continuous sweep from the connector's dock through its grip, strain
// relief, the hanging loop and the gland in the side of the cabinet. A shared
// ring at each bend keeps daylight out of the joints, even from underneath.
const rubber = 0x20252d, graphite = 0x363e47, ivory = 0xe7e6dc;
const unit = (a,b,c) => {
  const len = Math.hypot(a,b,c);
  return [a/len,b/len,c/len];
};
const circle = Array.from({length:6}, (_,i) => [Math.cos(i*Math.PI/3),Math.sin(i*Math.PI/3)]);

export function lead(sink, point, col, side, half, front, socket, drop, accent) {
  const u = half-.085, v = front, a = half+.145;
  // Local right, height, forward, radius, colour of the segment ending here.
  const path = [
    [u,socket,v-.018,.081],
    [u,socket,v+.028,.075,graphite],
    [u,socket,v+.048,.06,accent],
    [u,socket,v+.079,.052,rubber],
    [u,socket-.01,v+.115,.055,ivory],
    [u,socket-.049,v+.145,.045,ivory],
    [u,socket-.153,v+.164,.033,graphite],
    [u,socket-.185,v+.166,.033,ivory],
    [u,socket-.24,v+.167,.021,rubber],
    [u-.007,drop+.22,v+.163,.018,rubber],
    [u-.003,drop+.11,v+.148,.018,rubber],
    [u+.015,drop+.046,v+.121,.018,rubber],
    [u+.055,drop+.008,v+.078,.018,rubber],
    [u+.112,drop,v+.02,.018,rubber],
    [a-.057,drop+.027,v-.046,.018,rubber],
    [a-.021,drop+.086,.052,.018,rubber],
    [a,drop+.22,.014,.018,rubber],
    [a+.006,socket+.084,.006,.018,rubber],
    [a-.005,socket+.16,.006,.018,rubber],
    [a-.031,socket+.203,.006,.018,rubber],
    [a-.077,socket+.222,.006,.022,rubber],
    [half+.04,socket+.224,.006,.04,graphite],
    [half-.018,socket+.224,.006,.043,rubber],
  ];
  let prev, incoming;
  for (let k = 0; k < path.length; k++) {
    const [x,y,z,r,hex] = path[k], next = path[k+1];
    const outgoing = next ? unit(side*(next[0]-x),next[1]-y,next[2]-z) : incoming;
    const [tx,ty,tz] = incoming ? unit(...incoming.map((v,i) => v+outgoing[i])) : outgoing;
    // The loop runs diagonally from the front to the side. Its transverse
    // reference (1,0,side) stays clear of both legs and the bottom arc.
    const [nx,ny,nz] = unit(ty*side,tz-tx*side,-ty);
    const bx = ty*nz-tz*ny, by = tz*nx-tx*nz, bz = tx*ny-ty*nx;
    const ring = circle.map(([c,s]) => point(side*x+r*(nx*c+bx*s),
      y+r*(ny*c+by*s), z+r*(nz*c+bz*s)));
    if (prev) {
      const rgb = col(hex);
      for (let i = 0, j = ring.length-1; i < ring.length; j = i++)
        sink.quad(...prev[j],...prev[i],...ring[i],...ring[j],...rgb);
    }
    prev = ring;
    incoming = outgoing;
  }
}
