import { cabinetSite } from './cabinet/site.js';
import { cabinetMesh } from './cabinet/mesh.js';

// Width and depth include the projecting drip edge. The heights include
// the exposed part of the buried plinth.
const TYPES = {
  pillar:  { w:.48, d:.32, h:1.04, base:.29, paint:[0xd8d5c9,0xcacbc1,0xc4c5bd] },
  power:   { w:.92, d:.39, h:1.23, base:.18, paint:[0xbbbdb3,0xc9cbc5,0xa8aca6] },
  telecom: { w:1.12,d:.46, h:1.49, base:.14, paint:[0xc3c8c6,0xb5bcb9,0x87938c] },
  control: { w:.62, d:.41, h:1.41, base:.13, paint:[0x647669,0x798684,0x999e92] },
  gas:     { w:.65, d:.37, h:.96,  base:.16, paint:[0xc8bd98,0xe1d7bc,0xcfcfc6] },
  utility: { w:.69, d:.39, h:1.13, base:.16, paint:[0xacada7,0xa0aaa6,0x939b8b] },
};

function kind(meta, rnd, plaza) {
  const tag = String(meta.street_cabinet ?? '').toLowerCase();
  const network = String(meta.operator ?? '').toLowerCase();
  if (/telecom|cable|broadband|internet|fibre|fiber|tv/.test(tag)) return 'telecom';
  if (/lighting|traffic|signal|control|monitor|transport/.test(tag)) return 'control';
  if (/gas/.test(tag)) return 'gas';
  if (/power|electric|energy|^sub$/.test(tag)) return rnd(0)<.42 ? 'pillar' : 'power';
  if (tag || /pošta/.test(network)) return 'utility';
  if (/cetin|o2|t-mobile|vodafone/.test(network)) return 'telecom';
  if (/plyn|rwe/.test(network)) return 'gas';
  if (/čez|eg\.d|^pre\b|energetika/.test(network)) return rnd(0)<.27 ? 'pillar' : 'power';
  const n = rnd(0);
  return n < (plaza ? .16 : .36) ? 'pillar' : n < .58 ? 'power' : n < .82 ? 'telecom' : 'control';
}

function metres(raw, fallback, min, max) {
  const match = /^(\d+(?:[.,]\d+)?)\s*m?$/i.exec(String(raw).trim());
  const m = match && Number(match[1].replace(',','.'));
  return m > 0 ? Math.min(max,Math.max(min,m)) : fallback;
}

export function draw(sink,x,y,z,h,col,deco,rnd,plaza,f,cell,terrain) {
  const meta = f?.meta ?? {};
  // The same OSM tag also occurs on entire traction substations.
  if (meta.building && !/^(no|false|0)$/i.test(meta.building)) return;
  if (/^(yes|true|1|room|area|corridor)$/i.test(meta.indoor) ||
      /^(indoor|underground|underwater|roof|rooftop)$/i.test(meta.location)) return;

  const type = kind(meta,rnd,plaza);
  const spec = TYPES[type];
  const pole = meta.location==='pole' || meta.support==='pole';
  let w = pole ? .44 : metres(meta.width,spec.w,.38,1.52);
  const height = pole ? 1.65 : metres(meta.height,spec.h,.78,1.9);
  const d = pole ? .31 : spec.d;
  let site = cabinetSite(x,y,z,h,w,d,f,cell,terrain);
  // Where no width was surveyed, a narrow single door can fit a tight row.
  if (!site && !meta.width && w>.56) {
    w=.5;
    site=cabinetSite(x,y,z,h,w,d,f,cell,terrain);
  }
  if (!site) return;
  const polymer = /plastic|fibreglass|fiberglass|grp/i.test(meta.material);
  const paint = polymer ? 0xd4d3c7 : /stainless|aluminium/i.test(meta.material)
    ? 0xa5adad : spec.paint[Math.min(2,Math.floor(rnd(1)*3))];
  const base = pole ? .9 : Math.min(spec.base,height*.26);
  cabinetMesh(sink,site,h,col,rnd,{type,w,d,height,base,paint,polymer,pole});
  if (!pole && height>=.96) return {...site,w,height};
}
