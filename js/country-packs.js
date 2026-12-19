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
  'us-cape': countryPack('us-cape', {
    name:'Space Coast, Florida', to:'na Floridu', at:'na Floridě',
    origin:{lat:28.60, lon:-80.61}, offset:{x:0,z:-192000},
    envelope:{latS:28.471,latN:28.729,lonW:-80.757,lonE:-80.463},
    home:'slc40', separateSave:true, utcOffset:-5,
    sun:{rise:6.5,set:18.5,peak:64,dip:56}, sea:{level:0},
    spawns:{
      slc40:{label:'Florida, SLC-40 · Falcon 9 a Crew Dragon', x:3189.22,z:-187688.47,heading:0},
      lc39a:{label:'Florida, LC-39A · Falcon Heavy (herní posádka)', x:555.15,z:-192819.89,heading:0},
      vab:{label:'Florida, Kennedy Space Center · VAB', x:-3814,z:-190247,heading:.73},
      saturn:{label:'Florida, Saturn Causeway · směr LC-39A', x:-2988.85,z:-190671.13,heading:-1.15732,pitch:.04},
      beach:{label:'Florida, Playalinda Beach · Atlantik', x:-1941,z:-197820,heading:-1.25,pitch:.04},
    },
    hospitals:[{name:'Space Coast',x:3189.22,z:-187688.47}],
  }),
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
