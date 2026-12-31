// One line drawing per benefit, all in the same 24-unit grid.
const paths = {
  feedback: 'M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-6 4v-4a3 3 0 0 1-2-3V7a3 3 0 0 1 3-3ZM8 12l4-4 4 4m-4-4v7',
  world: 'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M7 12a5 5 0 1 1 10 0 5 5 0 1 1-10 0',
  travel: 'M5 21c-3-7 11-2 9-7M3 19l2 2 2-2M14 15S8 9 8 7a6 6 0 1 1 12 0c0 2-6 8-6 8Zm-2-8a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  rail: 'M5 6q0-3 3-3h8q3 0 3 3v9q0 3-3 3H8q-3 0-3-3zM5 11h14M5 6h14m-7 0v5M8 14h1m6 0h1m-8 4-3 4m11-4 3 4M7 21h10',
  transit: 'M4 17V6q0-3 3-3h10q3 0 3 3v11q0 2-2 2H6q-2 0-2-2zM4 7h16M4 13h16M7 16h1m8 0h1M6 19v2m12-2v2M2 9v2m20-2v2',
  ventures: 'M12 3v9h7L12 3ZM9 6l-5 6h5zM2 15h20l-4 5H6z',
  fleet: 'M3 17v-6l3-6h12l3 6v6H3ZM4 10h16M6 14h2m8 0h2M5 17v3m14-3v3M2 9h2m16 0h2',
  garages: 'M3 21V8l9-5 9 5v13h-4V10H7v11H3Zm4-8h10M7 16h10M7 19h10',
  tuning: 'M14 5h5v5L9 20H4v-5zM11 8l5 5m-9 0 4 4M4 4v5M2 6.5h4M19 16v5m-2.5-2.5h5',
  delivery: 'M3 14 10 9V4a2 2 0 0 1 4 0v5l7 5v2l-7-2v4l2 2v1l-4-1-4 1v-1l2-2v-4l-7 2Z',
  practice: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  tools: 'M14 4a6 6 0 0 0-4 7l-7 7a2 2 0 0 0 3 3l7-7a6 6 0 0 0 7-7l-4 4-3-3 4-5z',
  homes: 'M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9',
  decor: 'M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M6 14v-2a2 2 0 0 0-4 0v6h20v-6a2 2 0 0 0-4 0v2H6Zm-1 4v2m14-2v2M12 5v9',
  visits: 'M3 11 12 4l9 7M5 9v11h5M12 16h10m-4-4 4 4-4 4',
  pets: 'M10 12q2-3 4 0l4 5q2 5-6 3-8 2-6-3zM7 6a2 3 0 1 0 4 0 2 3 0 1 0-4 0m6 0a2 3 0 1 0 4 0 2 3 0 1 0-4 0M2 11a1.6 2 0 1 0 3.2 0 1.6 2 0 1 0-3.2 0m17 0a1.6 2 0 1 0 3.2 0 1.6 2 0 1 0-3.2 0',
  creator: 'M8 8a4 4 0 1 1 8 0 4 4 0 1 1-8 0M4 21q0-6 8-6t8 6',
  style: 'M8 4q4 6 8 0l6 3-2 5-3-1v10H7V11l-3 1-2-5Z',
  personal: 'M5 5q0-3 3-3h8q3 0 3 3v14q0 3-3 3H8q-3 0-3-3zM10 5h4m-3 14h2',
  studio: 'M2 8h5l2-3h6l2 3h5v12H2zM8 14a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  rooms: 'M5 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0M2 20q0-6 6-6t6 6m1-15a3 3 0 0 1 0 6m1 3q5 0 5 6',
  routes: 'M4 22V4m0 0q4-3 8 0t8 0v10q-4 3-8 0t-8 0',
  challenges: 'M6 3h12v5a6 6 0 0 1-12 0zM6 5H2v1q0 5 5 5m11-6h4v1q0 5-5 5m-5 3v4m-5 3h10l-1-3H8Z',
  clubs: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z M9 11l2 2 4-4',
  jobs: 'M3 7h18v13H3zM9 7V4h6v3M3 12h18m-10 0v2h2v-2',
};

export function emblem(id) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[id]}"/></svg>`;
}
