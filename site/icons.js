// Stroke icons for the settlement controls and work sites.
const paths = {
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  guide: 'M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18Zm-2.7-12a2.8 2.8 0 1 1 4.1 2.5c-1 .5-1.4 1-1.4 2.2m0 3h.01',
  reset: 'M3 4v6h6M3 10a9 9 0 1 1 1.4 7',
  fly: 'M12 4l9 16-9-5-9 5zM12 4v11',
  talk: 'M20.5 11c0 4.4-3.8 8-8.5 8a10 10 0 0 1-3.4-.6L3 20l1.5-5A7.5 7.5 0 0 1 3.4 11c0-4.4 3.9-8 8.6-8s8.5 3.6 8.5 8ZM8 11h.1m3.9 0h.1m3.9 0h.1',
  walk: 'M12 3a7 7 0 0 0-7 7v4a7 7 0 0 0 14 0v-4a7 7 0 0 0-7-7ZM12 7v3',
  look: 'M3 12h18m-9-9v18M6 9l-3 3 3 3m12-6 3 3-3 3M9 6l3-3 3 3m-6 12 3 3 3-3',
  homes: 'M2 19h20M3 16a9 9 0 0 1 18 0ZM9 16v-2a3 3 0 0 1 6 0v2M12 7V3m0 0h5l-1 2h-4M4 16v3m16-3v3',
  food: 'M12 21v-8C12 8 16 5 22 5c0 6-4 9-10 9M12 17C6 17 2 14 2 8c6 0 10 4 10 9M6 21h12',
  power: 'M14 2 4 14h7l-1 8 10-12h-7z',
  ice: 'M12 2v20M3.35 7l17.3 10m0-10L3.35 17M9 4l3 2 3-2m-6 16 3-2 3 2M4 10l3-1-.3-3M17 18l-.2-3 3.2-1M4 14l3 1-.3 3M17 6l-.2 3 3.2 1',
  fuel: 'M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13ZM9 15c0 1.6 1 3 3 3',
  science: 'M12 7 8 21m4-14 4 14M10 16h4m-2-9h.01M8 4q-3 3 0 6m8-6q3 3 0 6M5 2q-5 5 0 10M19 2q5 5 0 10',
  plan: 'M5 4h11v4M5 4v16h14v-6M10 16l.8-3.9L19 4l3 3-8.2 8.2z',
};
export const icon = key => ({ raw: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>` });
