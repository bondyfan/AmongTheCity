import { regionId } from '../regions.js';
import { stations } from '../police-station/stations.js';
import { pointInPolygon } from '../geo.js';
import { clearCracks, sections } from '../window-damage.js';
import { boxDistance } from './world.js';

// Interior points from the regional tiles. Revival positions themselves
// are on pavement. The Pardubice pavilion and gate use their own models.
const hospitalSites={
  cz:[[-95693.3,-6732.8]], // Na Františku, Dušní entrance
  mahe:[[605,-98748],[7415,-86755]], // Victoria, Anse Royale
  'be-liege':[[2469.3,-146431.1]], // ISoSL Services Les Pléiades
};

// Generated stations include offices, homes and civic buildings. Use the
// release registry and the same footprint test as CityWorld.buildingAt.
// Matching a police POI indiscriminately would also protect unrelated shops.
const known=new WeakMap();
export function returnBuilding(f) {
  if(known.has(f))return known.get(f);
  if(!f.o?.length || f.t==='roof' || f.y>.5)return false;
  const area=regionId(),bb=f._bb;
  const inside=([x,z])=>
    (!bb || x>=bb.minX && x<=bb.maxX && z>=bb.minZ && z<=bb.maxZ) &&
    pointInPolygon(x,z,f.o) && !f.i?.some(ring=>pointInPolygon(x,z,ring));
  const match=!!(stations[area]?.some(inside) || hospitalSites[area]?.some(inside));
  known.set(f,match);
  return match;
}

// Project the existing blast log onto the streamed shell. No demolition,
// occupant evacuation, second network event or timer per window. Working
// door leaves are separate from the fixed panes in the shell.
export function protectWindows(m,windows,damage) {
  const panes=m.pieces.filter(b=>b.kind==='glass'&&b.leaf==='ext');
  if(!panes.length)return;
  const bb=m.bb;
  const near=h=>h.x+h.r>=bb.minX-2 && h.x-h.r<=bb.maxX+2 &&
    h.z+h.r>=bb.minZ-2 && h.z-h.r<=bb.maxZ+2;
  function refresh(hit) {
    if(hit && !near(hit))return;
    let dirty=false,restore=false;
    const blasts=[...damage.blasts.values()].filter(near);
    if(!hit && !blasts.length)return;
    for(const b of panes) {
      if(hit && boxDistance(b,hit)>hit.r)continue;
      const open=blasts.some(h=>boxDistance(b,h)<=h.r);
      if(open===!!b.blastOpen)continue;
      b.blastOpen=open;
      dirty=true;
      if(!open)restore=true;
      clearCracks(b);
      if(b.plain===false) {
        b.openMask=open?15:0;
        for(const s of sections(b))s.dead=open;
      } else if(!!b.dead!==open) {
        b.dead=open;
        if(!open)b.shotOut=false;
        m.alive+=open?-1:1;
        if(m.interiorBuilt && m._exteriorCounts)m._exteriorCounts[2]+=open?-1:1;
      }
    }
    if(!dirty)return;
    const hidden=m.roomsHidden;
    m.hasCracks=true;
    m._dirty=true;
    m.sync();
    if(hidden)m.showRooms(false);
    // A prior bullet has its own lifetime, independent of overlapping blasts.
    if(restore)windows.restore(m);
  }
  return damage.add({restore:refresh,blast:refresh});
}
