import { unpackBytes } from '../mapcodec.js';

const types = {
  city:'Město', town:'Město', village:'Obec', suburb:'Čtvrť', quarter:'Čtvrť',
  neighbourhood:'Lokalita', hamlet:'Osada', isolated_dwelling:'Samota', street:'Ulice',
  cemetery:'Hřbitov', butcher:'Řeznictví', fuel:'Čerpací stanice', station:'Nádraží',
  hospital:'Nemocnice', police:'Policie', fire_station:'Hasiči', barber:'Kadeřnictví',
  arena:'Aréna', club:'Hudební klub', showroom:'Autosalon', clothing:'Oblečení',
};
const synonyms = {fuel:'pumpa benzinka', barber:'holičství barber', station:'vlak'};
export const fold = text => text.toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();

// Keep display spelling and game coordinates intact. Word prefixes allow
// both "Hradec Kralove Goč" and "Gocarova, Hradec" without an address parser.
export class SearchData {
  rows = [];
  cities = new Map();
  add(name,town,x,z,kind) {
    if (!name || !Number.isFinite(x) || !Number.isFinite(z)) return;
    if (kind === 'city') this.cities.set(name,{x,z});
    const key = fold(name), area = town ? fold(town) : '';
    const tags = types[kind] && !['city','town','village','street'].includes(kind)
      ? ' '+fold(types[kind]+' '+(synonyms[kind] ?? '')) : '';
    this.rows.push({name,town,x,z,kind,key,area,words:' '+key+tags,locality:area && ' '+area});
  }

  find(text,x,z,limit=8) {
    const query = fold(text);
    if (!query) return [];
    const words = query.split(' ').map(w => ' '+w);
    const found = [];
    rows: for (const row of this.rows) {
      let named = false;
      for (const word of words) {
        if (row.words.includes(word)) named = true;
        else if (!row.locality || !row.locality.includes(word)) continue rows;
      }
      if (!named) continue; // "Praha" alone should not list every street in Prague.
      const {key,area,name,town,kind} = row;
      const exact = query === key || (area && (query === key+' '+area || query === area+' '+key));
      const prefix = key.startsWith(query) || (area && ((key+' '+area).startsWith(query) ||
        (area+' '+key).startsWith(query)));
      const metres = Math.hypot(row.x-x,row.z-z);
      // When looking in another city, rank its centre ahead of the suburbs
      // on the player's side. Otherwise prefer the current map neighbourhood.
      const centre = this.cities.get(town);
      const remote = centre && Math.hypot(x-centre.x,z-centre.z)>10000 &&
        (query.startsWith(area+' ') || query.endsWith(' '+area));
      const distance = remote ? Math.hypot(row.x-centre.x,row.z-centre.z) : metres;
      const rank = (exact ? 0 : prefix ? 5 : 10) +
        (kind === 'city' ? 0 : kind === 'town' ? 1 : metres<8000 ? 2 : centre ? 3 : 4);
      const score = rank * 1e6 + distance;
      if (found.length === limit && score >= found[limit-1].score) continue;
      const result = {name,town,kind,x:row.x,z:row.z,type:types[kind] ?? 'Místo',score};
      let i=found.length;
      while (i && found[i-1].score>score) i--;
      found.splice(i,0,result);
      if (found.length>limit) found.pop();
    }
    return found;
  }
}

// Each source can finish independently. Repeat only the latest query,
// so an unavailable street file cannot suppress town or business results.
export function searchSession(publish) {
  const data = new SearchData();
  let latest, pending = 3, missing = false;
  function results() {
    if (!latest) return;
    const {id,text,x,z} = latest;
    publish({id,hits:data.find(text,x,z),pending,missing});
  }
  return async message => {
    if (message.text !== undefined) {
      latest = message;
      results();
      return;
    }
    try {
      if (message.url) {
        const response = await fetch(message.url);
        if (!response.ok) throw Error('HTTP '+response.status);
        const bytes = await unpackBytes(response);
        const {rows} = JSON.parse(new TextDecoder().decode(bytes));
        for (const [name,town,x,z] of rows) data.add(name,town,x,z,'street');
      } else {
        for (const row of message.rows) data.add(...row);
        if (message.failed) missing = true;
      }
    } catch {
      missing = true;
    }
    pending--;
    results();
  };
}
