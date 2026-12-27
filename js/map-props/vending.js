import { stock, footprint } from './vending/stock.js';
import { site } from './vending/site.js';
import { cabinet, model } from './vending/cabinet.js';
import { bags, meter, terminal } from './vending/terminals.js';

const colors = {
  parking: [0x445663, 0x607079, 0x2d4556],
  bags: [0x38694c, 0x315d51, 0x44784e],
  tickets: [0xd79926, 0xe7ac34, 0xce592f],
  kiosk: [0x346080, 0x3c7b76, 0x9b4934],
  other: [0x62757b, 0x586776, 0x637466],
  hot: [0x743c30, 0x8e5734, 0x6d3834],
  refill: [0x347179, 0x377797, 0x467c8c],
  drinks: [0xa33732, 0x265b8a, 0x277875],
  mixed: [0x256675, 0x99432e, 0x3b644c],
  snacks: [0xc3772b, 0x853943, 0x375681],
};

export function draw(sink, x, y, z, h, col, deco, rnd, plaza, f, cell, terrain) {
  const meta = f?.meta;
  if (/^(yes|1|true|area|room|corridor)$/i.test(meta?.indoor) ||
      /^(indoor|underground|rooftop|roof)$/i.test(meta?.location)) return;
  const kind = stock(meta?.vending);
  const [w,d] = footprint(kind);
  const base = site(x,y,z,h,w,d,f,cell,terrain);
  if (!base) return;
  const m = model(sink,base,col,deco);
  const color = colors[kind][Math.min(2,Math.floor(rnd(2)*3))];
  const bottom = base.foot - base.y;
  if (kind === 'bags') {
    m.block(0,bottom,-.048,.114,.05-bottom,.114,0x535f62);
    return bags(m,color);
  }
  m.block(0,bottom,0,w-.086,.09-bottom,d-.164,0x303b43);
  if (kind === 'parking') return meter(m,color,!plaza && rnd(3)>.32);
  if (kind === 'tickets' || kind === 'kiosk' || kind === 'other') return terminal(m,kind,color);
  cabinet(m,kind,color,rnd);
}
