import { CHUNK } from '../../config.js';

// Camera-only stops on the existing CityWorld grid. The square, the avenue
// and the gate all live in the same data tile as the player. Keep only the
// cells in the sight lines, using the streamer's own LOD and work budget.
const doors = ['7,-5','8,-5'];
const avenue = ['11,-6','12,-6','13,-6'];
const junction = ['1,-2','2,-2','2,-3','3,-2','3,-3'];

// From the kitchen the camera crosses x=360 and looks north-east for
// 185 m, outside the mobile ring centred on the walker at the station.
// Borrow these blocks only until the cut, without pinning downtown.
const courtyard = ['3,-3','2,-3','3,-4','4,-3','4,-4','2,-4','3,-5','4,-5'];
function addBlocks(cells, keys) {
  for (const key of keys) {
    const [cx,cz] = key.split(',').map(Number);
    cells.set(key,{cx,cz,ring:0,lod:'full'});
  }
}
export function holdCourtyard(world) {
  if (!world.built || world._streamHold) return;
  const cells = new Map();
  addBlocks(cells,courtyard);
  const borrowed = courtyard.filter(key => !junction.includes(key) && !world.built.has(key));
  let ticket = {cells};
  world._streamHold = ticket;
  return {
    // If the decoder isn't ready, the window flight is our remaining
    // pre-roll for the next live shot. Keep the courtyard underneath it.
    prepareDoors() {
      if (world._streamHold !== ticket || ticket.cells.has(doors[0])) return;
      const next = new Map(cells);
      addBlocks(next,doors);
      world._streamHold = ticket = {cells:next};
    },
    release() {
      if (world._streamHold !== ticket) return;
      delete world._streamHold;
      // The streamer's two spare rings would retain the whole film set.
      // Give back only our additions still outside the player's window.
      const x = Math.floor(world.edgeX/CHUNK), z = Math.floor(world.edgeZ/CHUNK);
      const outside = borrowed.filter(key => {
        const {cx,cz} = cells.get(key);
        return Math.max(Math.abs(cx-x),Math.abs(cz-z))*CHUNK > world.edgeR;
      });
      if (outside.length) world._requeueCells?.(outside);
    },
  };
}

export function downtown(world, extended = false, staged = false) {
  const cells = new Map();
  let ticket = { cells }, photos, remaining;
  if (world.built && !world._streamHold) {
    addBlocks(cells,[...doors,...avenue,'10,-6','11,-5','12,-5','12,-7','13,-7','7,-4','7,-6','8,-4','6,-5','6,-6']);
    world._streamHold = ticket;
    try {
      photos = world.mats?.ortho?.holdTiles?.(cells,[{x:960,z:-525},{x:1406,z:-630}]);
    } catch { /* The active terrain cache can still supply its normal tier. */ }
    // Keep the player's ordinary photo tier around the junction.
    if (extended) addBlocks(cells,junction);
    if (staged) {
      // Start at the doors. Keep the same photo tiers and full geometry
      // but request the other sight lines over separate video frames.
      remaining = [...cells.keys()].slice(doors.length);
      ticket = {cells:new Map(doors.map(key=>[key,cells.get(key)]))};
      world._streamHold = ticket;
    }
  }
  function advance(progress) {
    if (!remaining || world._streamHold !== ticket) return;
    const count = Math.floor(Math.min(1,progress) * remaining.length);
    if (count + doors.length <= ticket.cells.size) return;
    const next = new Map(ticket.cells);
    for (let i=next.size-doors.length; i<count; i++) next.set(remaining[i],cells.get(remaining[i]));
    ticket = {cells:next};
    world._streamHold = ticket;
    if (count === remaining.length) remaining = null;
  }
  function ready(name) {
    if (name==='palac' && !world.interiors?.palac?.k.root.parent) return false;
    return (name==='palac' ? doors : avenue).every(key=>
      world.built?.get(key)?.visible && world._detail.get(key)==='full');
  }
  function releaseCentre() {
    remaining = null;
    if (!extended) return release();
    // The streamer recognises a changed route by ticket identity.
    if (world._streamHold === ticket) {
      ticket = {cells:new Map(junction.map(key => [key, cells.get(key)]))};
      world._streamHold = ticket;
    }
    photos?.release();
    photos = null;
  }
  function release() {
    if (world._streamHold === ticket) delete world._streamHold;
    photos?.release();
    photos = null;
  }
  return {ready,advance,releaseCentre,release};
}
