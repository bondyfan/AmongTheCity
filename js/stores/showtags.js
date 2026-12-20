// The map's shop trade is stronger evidence than a company name. Several
// workshops and commercial vehicle dealers were themselves tagged shop=car.
export const SHOW_NAME = 'Autosalon';
const WORKSHOP = /autoservis|\bservis\b|\bservice\b/i;
const OTHER = /car[ _-]?wash|opravna|půjčovn|rent[ _-]?a[ _-]?car|rental|myčk|pneu|autosklo|autoškol|autodíl|náhradní díl|vrakovišt|výkup vozidel|veteran club|truck|^MAN$|^IVECO$|transport technik|karavan|camping|obytných voz|zemědělsk|traktor|nákladní|přívěs|motorcycle|motobazar|motocykl|dodávk/i;
export function sellsCars(f, trade = f?.u) {
  if (!f || trade !== 'car') return false;
  return !OTHER.test(f.n) && (!WORKSHOP.test(f.n) || /prodej a servis/i.test(f.n));
}

/** A stable integer for one store: its footprint's first corner, to the decimetre. */
export function storeKey(f) {
  const p = f.o[0];
  let h = (Math.round(p[0] * 10) * 73856093) ^ (Math.round(p[1] * 10) * 19349663);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
