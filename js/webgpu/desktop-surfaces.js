// First-use variants observed at the station and on the way back to
// the street. Use the same keys as batch() and the renderer's bounded
// preparation queue. No models, textures or extra frames are created.
export function prepareDesktopSurfaces(world, jobs, garment, venue) {
  const warm = (cull, write, mode, cut=false, kind=-1, tree=false) => {
    jobs.push(() => world.pipeline(cull,write,true,mode,cut,false,kind,tree,true));
  };
  warm('back',true,0,true);
  warm('back',true,0,true,garment);
  warm('back',true,1);
  warm('none',true,0,true,-1,true);
  warm('none',true,0,true,13,true);
  warm('none',true,0,true,12,true);
  warm('none',true,0,false,1);
  warm('none',true,0,false,2);
  warm('none',false,2);
  warm('back',true,0,false,venue);
  warm('none',true,0,false,venue);
  warm('none',false,1,false,venue);
}
