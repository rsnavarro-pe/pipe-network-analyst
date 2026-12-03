export const feet = 0.3048;
export const pascalsPerPsi = 6894.757293168;

export const units = Object.freeze({
  us: Object.freeze({
    length: ['ft', 1 / feet],
    diameter: ['in', 1 / 0.0254],
    roughness: ['in', 1 / 0.0254],
    flow: ['US gpm', 60 / 0.003785411784],
    pressure: ['psi', 1 / pascalsPerPsi],
    velocity: ['ft/s', 1 / feet],
    massFlow: ['kg/s', 1],
    coefficient: ['', 1],
    power: ['hp', 1 / 745.6998715822702],
    percent: ['%', 100],
  }),
  si: Object.freeze({
    length: ['m', 1],
    diameter: ['mm', 1000],
    roughness: ['mm', 1000],
    flow: ['L/s', 1000],
    pressure: ['kPa', 0.001],
    velocity: ['m/s', 1],
    massFlow: ['kg/s', 1],
    coefficient: ['', 1],
    power: ['kW', 0.001],
    percent: ['%', 100],
  }),
});

// Fixed ranges keep the same value the same color across solves and display units.
export const hydraulicScales = Object.freeze({
  pressure: {
    title: 'Junction pressure',
    stops: [
      [20 * pascalsPerPsi, [177, 78, 45]],
      [35 * pascalsPerPsi, [188, 134, 18]],
      [50 * pascalsPerPsi, [11, 112, 151]],
    ],
  },
  velocity: {
    title: 'Pipe velocity',
    stops: [
      [0, [107, 123, 137]],
      [1.5 * feet, [54, 127, 134]],
      [7 * feet, [61, 86, 174]],
      [10 * feet, [131, 39, 91]],
    ],
  },
});

export const twoDecimalInputs = new Set(['flow', 'massFlow', 'pressure', 'length', 'velocity']);

export function formatDisplay(unitSystem, value, unit, digits = 2, signDisplay = 'negative') {
  const [, scale] = units[unitSystem][unit];
  return (value * scale).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay,
  });
}

export function formatInputReading(value, unit, scale) {
  if (!Number.isFinite(value)) return '';
  const shown = value * scale;
  if (twoDecimalInputs.has(unit) && (shown === 0 || Math.abs(shown) >= 0.005)) return shown.toFixed(2);
  return String(Number(shown.toPrecision(12)));
}

export function interpolateScaleColor(quantity, value) {
  const { stops } = hydraulicScales[quantity];
  const clamped = Math.max(stops[0][0], Math.min(value, stops.at(-1)[0]));
  const index = stops.findIndex(([limit], i) => i > 0 && clamped <= limit);
  const [start, low] = stops[index - 1];
  const [end, high] = stops[index];
  const fraction = (clamped - start) / (end - start);
  const channels = low.map((channel, i) => Math.round(channel + (high[i] - channel) * fraction));
  return `rgb(${channels.join(', ')})`;
}
