import { BRASS, WATER, DECK, TILE, half, ivory, black } from './studio.js';

// The club is at the narrow end. The opposite end has a shallow projecting
// stair bay. Trace a single spline for the water, mosaic reveal and collisions.
function outline(T) {
  const shape=new T.Shape();
  shape.moveTo(20.31,1.15);
  shape.bezierCurveTo(20.28,-.85,21.06,-1.611,22.394,-1.611);
  shape.bezierCurveTo(24.07,-1.611,24.51,-.137,24.66,1.87);
  shape.bezierCurveTo(24.75,3.98,25.64,4.59,25.64,5.742);
  shape.bezierCurveTo(25.64,6.99,24.794,7.618,23.496,7.815);
  shape.lineTo(23.496,8.094);
  shape.bezierCurveTo(23.496,9.069,21.364,9.069,21.364,8.094);
  shape.lineTo(21.364,7.825);
  shape.bezierCurveTo(20.266,7.62,19.574,6.92,19.574,5.422);
  shape.bezierCurveTo(19.574,4.118,20.31,3.055,20.31,1.15);
  return shape;
}

function coping(k,path) {
  const rim=path.getPoints(12);
  for(let i=1;i<rim.length;i++) {
    const a=rim[i-1],b=rim[i],d=b.distanceTo(a),ang=Math.atan2(a.y-b.y,b.x-a.x);
    const x=(a.x+b.x)*.5,z=(a.y+b.y)*.5;
    k.box(x,.044,z,d+.009,.098,.057,0xadc2c6,TILE,0,ang);
    k.box(x,.093,z,d+.015,.026,.117,ivory,0,0,ang);
    k.rod(a.x,.107,a.y,b.x,.107,b.y,.041,0xe9ece9,0);
  }
  // Rasterise the actual boundary only, not a blocking rectangle around it.
  for(let z=-1.61;z<8.83;z+=.29) {
    const hits=[];
    for(let i=1;i<rim.length;i++) {
      const a=rim[i-1],b=rim[i],v=z+.145;
      if((a.y>v)!==(b.y>v))hits.push(a.x+(v-a.y)*(b.x-a.x)/(b.y-a.y));
    }
    if(hits.length===2)k.block((hits[0]+hits[1])/2,z+.145,Math.abs(hits[1]-hits[0]),.29,.87);
  }
}

// A pair of bent tubular ladder rails on the limestone side.
function ladder(k) {
  for(const z of [.155,.804]) {
    const pts=[[24.969,.51],[24.969,.987],[24.948,1.066],[24.889,1.124],[24.787,1.139],
      [24.184,.973],[23.962,.848],[23.921,.699],[23.921,.039]];
    for(let i=1;i<pts.length;i++)k.rod(...pts[i-1],z,...pts[i],z,.039,0xf2eee6,BRASS);
  }
  for(const y of [.113,.367])k.box(23.925,y,.478,.121,.043,.661,0xb5b6b3,BRASS);
}

export function basin(k) {
  const {T,box,block,cyl,add}=k,path=outline(T);
  const deck=new T.Shape();
  deck.moveTo(16.3,-2.39);
  deck.lineTo(28.1,-2.39);deck.lineTo(28.1,10.55);deck.lineTo(16.3,10.55);
  deck.closePath();
  deck.holes.push(path);
  for(const [shape,y,c,s] of [[deck,.085,0x936a58,DECK],[path,.02,0x7dbac8,WATER]]) {
    const geo=new T.ShapeGeometry(shape,12);
    geo.rotateX(half);
    const indices=geo.index.array;
    for(let i=0;i<indices.length;i+=3) {
      const first=indices[i];indices[i]=indices[i+2];indices[i+2]=first;
    }
    geo.computeVertexNormals();
    add(geo,0,y,0,1,1,1,c,s);
    geo.dispose();
  }
  coping(k,path);
  // Shallow steps follow the lip and share the moving water shading.
  for(let i=0;i<3;i++) {
    const d=1.56-i*.278;
    box(22.43,.023+.007*i,8.188-.161*i,d,.006,.44,0xd1e8e1,WATER);
  }
  k.ball(22.957,.188,8.145,.376,.376,.376,0xd6e8df);
  k.ball(22.957,.359,8.145,.14,.044,.14,0xe4b437);
  for(const x of [19.811,24.826])k.light(x,4.75,.69,.316,.738);
  // Raised circular platform beside the club. The mast extends through
  // the opening to the ceiling.
  for(const [y,h,r,c,f] of [[.28,.56,2.669,0xb19369,TILE],[.558,.078,2.711,0x524231,BRASS],
    [.608,.061,2.73,0x926b59,DECK]])cyl(25.17,y,-1.151,r,h,r,c,f);
  block(25.17,-1.151,2.47,2.537,.673);
  cyl(25.17,3.332,-1.151,.053,5.407,.053,0xe4c999,BRASS);
  cyl(25.17,.659,-1.151,.201,.039,.201,black);
  ladder(k);
  return k.flush('Bazén s mozaikovým lemem a vstupními schůdky');
}
