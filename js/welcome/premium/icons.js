// Shared mark for the menu and the pricing dialog.
export const crest = `<svg aria-hidden="true" viewBox="0 0 42 24" fill="currentColor">
  <path d="M1 5h11l2.2 3H4zm5 5h9.5l2.1 3H9zm5 5h8l2 3h-7zM41 5H30l-2.2 3H38zm-5 5h-9.5l-2.1 3H33zm-5 5h-8l-2 3h7z"/>
  <path d="M21 1l6 7-6 10-6-10zm0 4-3 3 3 5 3-5z" fill-rule="evenodd"/>
</svg>`;

const paths = {
  trophy: 'M6 3h12v5a6 6 0 0 1-12 0zM6 5H2v1q0 5 5 5m11-6h4v1q0 5-5 5m-5 3v4m-5 3h10l-1-3H8z',
  story: 'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15M6 8l2 .4M6 12l2 .4',
  route: 'M8 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm0 0h10a3 3 0 0 0 0-6H6a3 3 0 1 1 0-6h4m4 3V2l7 2.5L14 7',
  tuning: 'M2 7h3m5 0h12M2 17h12m5 0h3M5 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Zm9 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Z',
  home: 'M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9',
  arrow: 'M20 12H4m7-7-7 7 7 7',
  more: 'm9 6 6 6-6 6',
};

export function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
