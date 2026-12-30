import { MAP, ROUTE, greenFill, roadStyle, roadWidthM } from '../../mapstyle.js';
import { features } from './roads.js';

export function paint(g, city, view, player, points, editing) {
  const { w, h, x, z, scale } = view;
  const X = u => (u-x)*scale + w/2, Y = v => (v-z)*scale + h/2;
  const locations = points.map(p => [X(p.x),Y(p.z)]);
  const visible = kind => features(city, kind, view, w/2/scale, h/2/scale);
  const stroke = (color, width) => { g.lineWidth = width; g.strokeStyle = color; g.stroke(); };
  const path = pts => {
    g.beginPath();
    for (const [u,v] of pts) g.lineTo(X(u), Y(v));
  };
  g.fillStyle = MAP.land;
  g.fillRect(0,0,w,h);
  g.lineJoin = g.lineCap = 'round';
  const span = Math.max(w,h)/scale;
  if (span <= 6000) {
    for (const kind of ['green','water','buildings']) {
      if (kind === 'buildings' && span > 1200) continue;
      for (const f of visible(kind)) {
        if (!f.o?.length) continue;
        path(f.o);
        g.fillStyle = kind === 'water' ? MAP.water : kind === 'green' ? greenFill(f.t) : MAP.building;
        g.fill();
      }
    }
    const names = new Map(), occupied = [];
    for (const r of visible('roads')) {
      if (r.d !== 1 || r.p.length < 2) continue;
      const st = roadStyle(r.t);
      path(r.p);
      stroke(st.fill, Math.max(st.min * .8, roadWidthM(r)*scale));
      if (!r.n || span > 2500 || names.has(r.n)) continue;
      const [a,b] = r.p[Math.floor(r.p.length/2)];
      const u = X(a), v = Y(b);
      if (u > 48 && u < w-48 && v > 18 && v < h-20) names.set(r.n, [u,v,st.rank]);
    }
    g.textAlign = 'center';
    g.font = '600 12px system-ui';
    for (const [name, [u,v]] of [...names].sort((a,b) => b[1][2]-a[1][2])) {
      if (occupied.some(([a,b]) => Math.abs(a-u) < 126 && Math.abs(b-v) < 44)) continue;
      if (locations.some(([a,b]) => Math.abs(a-u) < 73 && Math.abs(b-v) < 24)) continue;
      occupied.push([u,v]);
      g.strokeStyle = MAP.casing;
      g.lineWidth = 3;
      g.strokeText(name,u,v,120);
      g.fillStyle = '#e0edff';
      g.fillText(name,u,v,120);
      if (occupied.length >= 16) break;
    }
  }
  const dot = (u,v,r,color) => {
    g.beginPath();
    g.arc(u,v,r,0,Math.PI*2);
    g.fillStyle = color;
    g.fill();
    stroke('#101824',2);
  };
  dot(X(player.x),Y(player.z),6,'#fff');
  if (locations.length > 1) {
    g.beginPath();
    for (const pos of locations) g.lineTo(...pos);
    stroke(ROUTE.casing,6);
    g.setLineDash([9,5]);
    stroke('#58b8ff',3.5);
    g.setLineDash([]);
    g.beginPath();
    for (let i = 1; i < locations.length; i++) {
      const [a,b] = locations[i-1], [c,d] = locations[i];
      const len = Math.hypot(c-a,d-b);
      if (len < 58) continue;
      const dx = (c-a)/len, dz = (d-b)/len;
      const u = a + .6*(c-a), v = b + .6*(d-b);
      g.moveTo(u-5*dx+5*dz,v-5*dz-5*dx);
      g.lineTo(u+3*dx,v+3*dz);
      g.lineTo(u-5*dx-5*dz,v-5*dz+5*dx);
    }
    stroke(ROUTE.casing,5);
    stroke(ROUTE.arrow,2.5);
  }
  g.font = 'bold 12px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  locations.forEach(([u,v], i) => {
    const end = i === points.length-1 && i > 0;
    const loop = end && Math.hypot(u-locations[0][0], v-locations[0][1]) < 22;
    dot(u, v, loop ? 16 : 12, end ? '#ffd486' : i ? '#cceaff' : '#70f5bd');
    g.fillStyle = '#102335';
    g.fillText(loop ? 'S/C' : end ? 'C' : i || 'S', u,v);
  });
  if (editing) {
    g.beginPath();
    for (const [dx,dz] of [[0,1],[0,-1],[1,0],[-1,0]]) {
      g.moveTo(w/2+dx*14,h/2+dz*14);
      g.lineTo(w/2+dx*21,h/2+dz*21);
    }
    stroke(MAP.casing,4);
    stroke('white',2);
  }
  const metres = [10,20,50,100,200,500,1000,2000,5000,10000].filter(n => n*scale <= w*.3).pop() || 10;
  g.fillStyle = '#101824e0';
  g.fillRect(6,h-30,Math.max(58,metres*scale+12),25);
  g.textAlign = 'left';
  g.fillStyle = '#fff';
  g.fillText(metres >= 1000 ? metres/1000 + ' km' : metres + ' m', 12,h-20);
  g.fillRect(12,h-11,metres*scale,2);
}
