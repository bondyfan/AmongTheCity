// Fixed positions within a category, independent of module load order.
// Only these paths are rendered as SVG. App titles are always plain text.
const categories = [
  ['Osobní', [
    ['personal', '#804bb2', 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0M19 3v4m-2-2h4'],
    ['studio', '#3575a4', 'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'],
    ['pets', '#bf623b', 'M7 17q5-11 10 0c3 7-4 3-5 3s-8 4-5-3ZM4 9a1.6 2 0 1 1 0 4 1.6 2 0 1 1 0-4Zm16 0a1.6 2 0 1 1 0 4 1.6 2 0 1 1 0-4ZM9 3a1.6 2.4 0 1 1 0 5 1.6 2.4 0 1 1 0-5Zm6 0a1.6 2.4 0 1 1 0 5 1.6 2.4 0 1 1 0-5Z'],
    ['style', '#b53878', 'M8 3a4 4 0 0 0 8 0l6 4-3 5-2-1v10H7V11l-2 1-3-5z'],
    ['creator', '#6076b5', 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9v1m6-1v1m-6 5q3 3 6 0'],
  ]],
  ['Město a doprava', [
    ['homes', '#127b75', 'M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9'],
    ['travel', '#2167ba', 'M3 11 21 3l-8 18-2-8z'],
    ['transit', '#168359', 'M5 5q0-2 7-2t7 2v13H5zM5 11h14M8 15h1m6 0h1M7 18v3m10-3v3'],
    ['rail', '#c24359', 'M5 6q0-3 7-3t7 3v11H5zM5 10h14m-7-7v7m-4 4h1m6 0h1M8 17l-4 5m12-5 4 5M6 20h12'],
    ['decor', '#a16b3f', 'M5 11V5h14v6M3 11h4v3h10v-3h4v7H3zM6 18v3m12-3v3'],
    ['ventures', '#826035', 'M3 10h18v10H3zM2 10l3-6h14l3 6M7 10v10m4-10v5h6v-5'],
  ]],
  ['Garáž a dílna', [
    ['security', '#235081', 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2'],
    ['fleet', '#b54834', 'M3 10h18v8H3zM5 10l2-5h10l2 5M5 18v2m14-2v2M6 14h2m8 0h2'],
    ['garages', '#505da9', 'M3 21V8l9-5 9 5v13M7 21V10h10v11M7 14h10M7 18h10'],
    ['delivery', '#167994', 'M9 10V5l10 5 2 8H8l-1-4M2 10h10M4 13h6M10 18v3m9-3v3m-3-7h2'],
    ['tuning', '#7246af', 'M2 7h3m5 0h12M2 17h12m5 0h3M5 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0ZM14 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Z'],
    ['practice', '#a36a18', 'M21 9a6 6 0 1 1-12 0 6 6 0 1 1 12 0ZM11 13l-8 8m2-2 2 2m1-5 2 2m5-9h.1'],
    ['tools', '#4d667a', 'M14 4a5 5 0 0 0-3 7L3 19l2 2 8-8a5 5 0 0 0 7-4l-3 1-4-4z'],
  ]],
  ['Společně', [
    ['visits', '#ae544c', 'M5 21V3h14v18M3 21h18m-6-9h.1M9 7h6'],
    ['rooms', '#4875b9', 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3q-8 9 0 18 8-9 0-18Z'],
    ['clubs', '#8d4a9d', 'M10 17V5l10-2v12M10 9l10-2M10 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0ZM20 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Z'],
    ['jobs', '#956636', 'M3 7h18v13H3zM9 7V4h6v3m-12 5h18m-9 0v3'],
    ['routes', '#2a7f75', 'M5 21V3q4 3 8 1t7 1v10q-3-3-7-1t-8-1'],
    ['challenges', '#ac661b', 'M6 3h12v5a6 6 0 0 1-12 0zM6 5H2v1q0 5 5 5m11-6h4v1q0 5-5 5m-5 3v4m-5 3h10l-1-3H8z'],
  ]],
  ['Další aplikace', []],
];

const tiles = new Map();
for (const [label, entries] of categories) {
  for (const [id, color, path] of entries) tiles.set(id, { label, color, path, order: tiles.size });
}

export function appTile(id) {
  return tiles.get(id) ?? { label: 'Další aplikace', color: '#496486', order: tiles.size };
}

export const groupNames = categories.map(([label]) => label);
