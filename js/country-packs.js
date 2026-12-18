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
  'be-liege': countryPack('be-liege', {
    name:'Liège (Belgie)', to:'do Lutychu', at:'v Lutychu',
    // Keep CZ and Mahé's fixed scenery well outside the valley. The outer
    // edges of the sixteen whole tiles are the limits of the extract.
    origin:{lat:50.626, lon:5.535}, offset:{x:0,z:-144000},
    envelope:{latS:50.54,latN:50.712,lonW:5.4,lonE:5.67},
    home:'guillemins', separateSave:true, seasonal:true,
    // The usual 700 m suburb label would cover the centre of Ans and
    // Place Nicolaï. This is a label limit, not a municipal boundary.
    placeRadiusLimits:{Glain:350},
    hospitals:[{name:'ISoSL Les Pléiades',x:2508,z:-146413}],
    spawns:{
      guillemins:{label:'Liège, Gare des Guillemins', x:2374,z:-143941,heading:2.31},
      palais:{label:'Liège, place Saint-Lambert', x:2741,z:-146119,heading:0},
      quai:{label:'Liège, quai de Rome', x:3077,z:-143341,heading:-.46},
      fragnee:{label:'Liège, pont de Fragnée', x:3046,z:-143398,heading:-1.258},
    },
  }),
  cz: countryPack('cz', {
    name:'Česko', to:'do Česka', at:'v Česku', ortho:true,
    origin:{lat:50.0317084, lon:15.7560881},
    envelope:{latS:48.48,latN:51.1,lonW:12,lonE:18.96},
  }),
};
