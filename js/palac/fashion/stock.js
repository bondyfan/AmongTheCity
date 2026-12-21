// Group the small, non-colliding merchandise by 8 m sections of floor.
// Everything structural (including the display beds and loaded rails) is
// always present and uses the same collision model on both quality levels.
export function merchandise(g,x,z,display,draw,...args){
  const [u,v]=g.point([x,z,0]);
  const cells=g.k.boutiques??=new Map();
  const level=g.t.level;
  const key=[level,Math.floor(u/8),Math.floor(v/8),display].join('/');
  let cell=cells.get(key);
  if(!cell){
    const radius=display?(g.detail?23:19):(g.detail?10:7);
    cell={u,v,right:u,back:v,level,radius,items:[]};
    cells.set(key,cell);
  }
  cell.u=Math.min(cell.u,u);cell.right=Math.max(cell.right,u);
  cell.v=Math.min(cell.v,v);cell.back=Math.max(cell.back,v);
  // An adjacent zone can finish streaming after this cell's first flush.
  if(cell.group)release(cell);
  // The permanent shelf owns these close-up products. Rebuild only its
  // affected cells on damage or repair, without retaining disposed buffers.
  const owner=g.k.solids.fixture;
  if(owner)(owner.stockCells??=new Set()).add(cell);
  cell.items.push(()=>{if(!owner?.hidden)draw(g,x,z,...args);});
}

function release(cell){
  cell.group.removeFromParent();
  for(const mesh of cell.group.children)mesh.geometry.dispose();
  cell.group=null;
}

// Called after the zone flush. Draw the closest missing section first.
// Hysteresis keeps a turn at the entrance from rebuilding the same rack.
export function dressNearby(k,u,v,level){
  if(!k.boutiques)return;
  let nearest,dist=Infinity;
  for(const cell of k.boutiques.values()){
    const d=Math.max(cell.u-u,u-cell.right,cell.v-v,v-cell.back,Math.abs(level-cell.level)*16);
    if(cell.dirty){
      if(cell.group)release(cell);
      cell.dirty=false;
    }
    if(cell.group){
      cell.group.visible=d<=cell.radius+1;
      if(d>cell.radius+8)release(cell);
    }else if(d<=cell.radius&&d<dist){
      nearest=cell;
      dist=d;
    }
  }
  if(nearest){
    for(const draw of nearest.items)draw();
    nearest.group=k.flush('Sortiment · '+nearest.level);
  }
}
