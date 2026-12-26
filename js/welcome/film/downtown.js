// Camera-only stops on the existing CityWorld grid. The square, the avenue
// and the gate all live in the same data tile as the player. Keep only the
// cells in the two sight lines, using the streamer's own LOD and work budget.
const doors = ['7,-5','8,-5'];
const avenue = ['11,-6','12,-6','13,-6'];

export function downtown(world) {
  const cells = new Map(), ticket = { cells };
  let photos;
  if (world.built && !world._streamHold) {
    for (const key of [...doors,...avenue,'10,-6','11,-5','12,-5','12,-7','13,-7','7,-4','7,-6','8,-4','6,-5','6,-6']) {
      const [cx,cz] = key.split(',').map(Number);
      cells.set(key,{cx,cz,ring:0,lod:'full'});
    }
    world._streamHold = ticket;
    try {
      photos = world.mats?.ortho?.holdTiles?.(cells,[{x:960,z:-525},{x:1406,z:-630}]);
    } catch { /* The active terrain cache can still supply its normal tier. */ }
  }
  function ready(name) {
    if (name==='palac' && !world.interiors?.palac?.k.root.parent) return false;
    return (name==='palac' ? doors : avenue).every(key=>
      world.built?.get(key)?.visible && world._detail.get(key)==='full');
  }
  function release() {
    if (world._streamHold !== ticket) return;
    delete world._streamHold;
    photos?.release();
  }
  return {ready,release};
}
