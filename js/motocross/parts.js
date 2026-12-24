import { Sink } from '../bikeparts.js';
import { YZ } from './spec.js';

export const blue = YZ.paint, navy = 0x091944, cyan = 0x38bfff, white = 0xf3f6ff;
export const black = 0x171820, metal = 0xadb4bc, dark = 0x484951, gold = 0xd7a653;
export const P = (f, y, x = 0) => [x, y, -f];

export class Parts extends Sink {
  // Flat facets with a common normal. Coordinates are in the bike's
  // frame, +x to the rider's right, forward along -z.
  face(v, color) {
    const [a,b,c] = v;
    const u = b.map((q,i) => q-a[i]), w = c.map((q,i) => q-a[i]);
    const n = [u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
    const d = Math.hypot(...n);
    if (!d) return;
    const col = this._col(color);
    for (let i=2;i<v.length;i++) for (const p of [a,v[i-1],v[i]]) {
      this._v(...p,n[0]/d,n[1]/d,n[2]/d,col,0);
    }
  }

  cylinder(a,b,r,color,r2=r,sides=12) {
    this.tube(a,b,r,color,0,sides,r2);
    this.tube(a,a.map((v,i)=>v+(v-b[i])*.002),r,color,0,sides,0);
    this.tube(b,b.map((v,i)=>v+(v-a[i])*.002),r2,color,0,sides,0);
  }

  // Swept crease down the crown of the plastic. Rows give longitudinal
  // position, ridge height, half width, edge drop and skirt depth.
  shell(rows, color, edge=color, bottom=black) {
    let last;
    for (const [f,y,w,h,t] of rows) {
      const row = [P(f,y-h-t,-.76*w),P(f,y-h,-w),P(f,y,-w*.36),
        P(f,y,w*.36),P(f,y-h,w),P(f,y-h-t,.76*w)];
      if (last) {
        for (let i=0;i<6;i++) {
          const j=(i+1)%6;
          this.face([last[i],last[j],row[j],row[i]], i===5 ? bottom : i===0 || i===4 ? edge : color);
        }
      } else this.face([...row].reverse(), edge);
      last=row;
    }
    this.face(last, edge);
  }

  // Paired moulded panels with folded edges and angular racing graphics.
  panels(points, color, thickness = 0) {
    for (const side of [-1,1]) {
      const outer = points.map(([f,y,x])=>P(f,y,x*side));
      const inner = points.map(([f,y,x])=>P(f,y,(x-thickness)*side));
      if (side < 0) { outer.reverse(); inner.reverse(); }
      this.face(outer,color);
      if (!thickness) continue;
      for (let i=0;i<outer.length;i++) {
        const j=(i+1)%outer.length;
        this.face([outer[i],inner[i],inner[j],outer[j]],color);
      }
      this.face(inner.reverse(),color);
    }
  }

  // Race number 24, drawn into each number board.
  number(at, color) {
    for (const [x,y,w,h] of [[0,0,4,1.3],[2.7,1,1.3,2],[0,2.4,4,1.2],[0,3,1.3,2.4],
      [0,4.7,4,1.3],[5,0,1.3,3.8],[5.3,2.65,3.7,1.2],[7.7,0,1.3,6]]) {
      this.face([[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([u,v])=>at(u-v*.15,v)),color);
    }
  }
}

export function tyre(front) {
  const s = new Parts(), r = front ? YZ.wheelR : YZ.rearR, w = front ? YZ.frontHalf : YZ.rearHalf;
  const rim = front ? .267 : .241, tau = Math.PI * 2;
  const radial = (a,r,x) => [x,r*Math.cos(a),r*Math.sin(a)];
  const profile = [[-.65*w,rim-.019,blue],[-.65*w,rim+.008,black],[-.95*w,r-.051,0x1e1e21],
    [-.83*w,r-.028,black],[-.43*w,r-.018,black],[.43*w,r-.018,black],
    [.83*w,r-.028,0x1e1e21],[.95*w,r-.051,black],[.65*w,rim+.008,blue],[.65*w,rim-.019,navy]];
  for (let i=0;i<40;i++) {
    const a=tau*i/40,b=tau*(i+1)/40;
    for (let j=0;j<profile.length;j++) {
      const [x,y,c]=profile[j], [u,v]=profile[(j+1)%profile.length];
      s.face([radial(a,y,x),radial(a,v,u),radial(b,v,u),radial(b,y,x)],c);
    }
    // Offset the shoulder blocks half a pitch from the centre row.
    for (let j=-1;j<=1;j++) {
      const t=a+Math.abs(j)*.074, x=w*(j ? j*.81 : i%2 ? -.16 : .16);
      const h=r-(j ? .012 : 0), half=w*(j ? .29 : .45);
      const block = (y,dx,dt) => [radial(t-dt,y,x-dx),radial(t+dt,y,x-dx),
        radial(t+dt,y,x+dx),radial(t-dt,y,x+dx)];
      const root=block(h-.025,half,.046), cap=block(h,.9*half,.036);
      s.face(cap,0x29282a);
      for (let k=0;k<4;k++) {
        const l=(k+1)%4;
        s.face([root[k],root[l],cap[l],cap[k]],0x1c1c20);
      }
    }
  }
  s.cylinder([-.058,0,0],[.058,0,0],.039,dark);
  for (let i=0;i<36;i++) {
    const sign=i%2 ? 1 : -1;
    s.tube(radial(tau*i/36,.036,sign*.041),radial(tau*(i+(i%4<2?2:-2))/36,rim-.014,sign*.011),.0025,metal,0,4);
  }
  for (const sign of [-1,1]) {
    const x=sign*(front ? .058 : .076), disc=sign===(front ? -1 : 1);
    if (!disc && front) continue;
    const radius=disc ? (front ? .135 : .12) : .137;
    for (let i=0;i<30;i++) {
      const a=i*tau/30,b=(i+1)*tau/30;
      const lo=radius-.022, hi=radius+(i%2 ? .003 : 0);
      s.face([radial(a,lo,x),radial(b,lo,x),radial(b,hi,x),radial(a,hi,x)],disc?metal:gold);
      if (i%5===0) s.face([radial(a,.026,x),radial(a+.38,.026,x),
        radial(b+.15,lo,x),radial(a+.15,lo,x)],disc?dark:metal);
      if (disc) s.tube(radial(a,radius-.011,x),radial(a,radius-.011,x+sign*.001),.004,black,0,6,0);
    }
  }
  return s.build();
}
