const ns = 'http://www.w3.org/2000/svg';

export function svgElement(tag, attributes = {}) {
  const node = document.createElementNS(ns, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

const symbols = {
  select: 'M5 3l14 10-7 1-3 6-4-17z',
  'box-select': 'M4 8V4h4m3 0h2m3 0h4v4m0 3v2m0 3v4h-4m-3 0h-2m-3 0H4v-4m0-3v-2',
  'select-links': 'M4 7h16M4 17h16M8 4v6m8 4v6',
  'box-select-links': 'M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4m4 0 8-8',
  reservoir: 'M4 6v13h16V6M4 11h16M7 15h3m4 0h3',
  'top-up-tank': 'M7 4h10l2 3v11l-2 2H7l-2-2V7l2-3zM5 11h14M12 20v2',
  'pressurized-tank': 'M8 3h8a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM4 13h16M9 8h6m-3-2v4m0 11v2',
  'fire-sprinkler': 'M12 2v5M7 7h10l-2 4H9L7 7zm-2 9-2 3m9-4v5m7-4 2 3M8 14l-1 3m9-3 1 3',
  hydrant: 'M12 2v3M8 7a4 4 0 0 1 8 0H8zm-2 3h12M8 10v9h8v-9M6 20h12M6 12h2m8 0h2',
  junction: 'M12 3v5m0 8v5M3 12h5m8 0h5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  pipe: 'M3 9h18M3 15h18M6 7v10m12-10v10',
  pump: 'M3 12h3m12 0h3M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0zM10 9l5 3-5 3z',
  'submerged-pump': 'M3 17v3h18v-3M3 15h4m10 0h4M16 11a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM9 11h6m1 0h3V6',
  'vertical-pump': 'M3 17v3h18v-3M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 9V4h7m-7 13v3',
  'fixed-rate-pump': 'M3 12h3m12 0h3M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0zM9 12h6m-2-2 2 2-2 2',
  prv: 'M2 12h4m12 0h4M6 8l12 8V8L6 16zM12 12V4h6',
  bpv: 'M2 12h4m12 0h4M6 8l12 8V8L6 16zM12 12V4H6',
  fcv: 'M2 12h4m12 0h4M6 8l12 8V8L6 16zM12 12V4m-3 0h6',
  orifice: 'M3 8h18M3 16h18M12 6v4m0 4v4M9 12h6',
  flow: 'M4 12h15m-5-5 5 5-5 5',
  results: 'M4 18h16M6 15l4-5 3 3 5-7M15 6h3v3',
  change: 'M12 4l8 15H4z',
  'color-scale': 'M5 17v-3m5 3V9m5 8V6m5 11V3',
  close: 'M6 6l12 12M18 6 6 18',
  pan: 'M12 3v18M3 12h18M9 6l3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3',
  'zoom-out': 'M5 12h14',
  'zoom-in': 'M5 12h14M12 5v14',
  fit: 'M9 4H4v5m11-5h5v5m0 6v5h-5M4 15v5h5M8 8h8v8H8z',
  grid: 'M4 4h16v16H4zM4 12h16M12 4v16',
  align: 'M4 12h16M6 8v8m6-10v12m6-10v8',
  undo: 'M9 5l-5 5 5 5m-5-5h10a5 5 0 0 1 0 10',
  redo: 'M15 5l5 5-5 5m5-5H10a5 5 0 0 0 0 10',
  copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
  paste: 'M9 5H6v15h12V5h-3m-6-1h6v4H9zM9 12h6m-6 4h6',
  run: 'M8 5l11 7-11 7z',
  new: 'M12 5v14M5 12h14',
  open: 'M3 18V6h7l2 3h8m-17 9 3-7h15l-3 7H3z',
  save: 'M5 4h12l3 3v13H5zM8 4v6h8V4m-8 16v-7h8v7',
  examples: 'M5 5h14v14H5zM8 9h8m-8 3h8m-8 3h5',
  chevron: 'M6 9l6 6 6-6',
};

export function icon(name) {
  const svg = svgElement('svg', {
    viewBox: '0 0 24 24', class: 'ui-icon', 'aria-hidden': 'true',
    fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  });
  svg.append(svgElement('path', { d: symbols[name] }));
  return svg;
}
