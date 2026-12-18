// One entry per installed continental package. Shared with the offline importer.
// Its directory, coordinate frame and grid stay separate from every neighbour.
export function countryPack(id, spec) {
  if (!/^[a-z]{2}(?:-[a-z0-9]+)*$/.test(id)) throw Error('Invalid pack id');
  const {origin, envelope:b, home, spawns} = spec;
  if (!b || !(b.latS<origin.lat && origin.lat<b.latN && b.lonW<origin.lon && origin.lon<b.lonE))
    throw Error('Origin outside pack');
  if (id!=='cz' && (!Number.isFinite(spawns?.[home]?.x) || !Number.isFinite(spawns?.[home]?.z)))
    throw Error('Missing start point');
  const dir = 'data/regions/'+id+'/';
  return {
    drive:'right', utcOffset:1, ortho:false, sun:{rise:5,set:21,peak:75,dip:40},
    hospitals:null, spawns:{}, offset:{x:0,z:0}, ...spec, id, tile:4800, czech:id==='cz',
    data:id==='cz'?'data/':dir, map:dir,
  };
}

export const COUNTRIES = {
  cz: countryPack('cz', {
    name:'Česko', to:'do Česka', at:'v Česku', ortho:true,
    origin:{lat:50.0317084, lon:15.7560881},
    envelope:{latS:48.48,latN:51.1,lonW:12,lonE:18.96},
  }),
};
