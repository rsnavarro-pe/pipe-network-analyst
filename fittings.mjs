export function expansionLossK(beta) {
  return (1 - beta ** 2) ** 2;
}

export function contractionLossK(beta) {
  return 0.5 * (1 - beta ** 2);
}

export const fittingCatalog = Object.freeze([
  // Constant-K entries (Crane TP-410 / White / Munson / Pipe Flow Calculator)
  Object.freeze({ id: 'elbow-90-std', name: '90° short-radius / std elbow', method: 'constant', k: 0.9, source: 'Crane TP-410 / White' }),
  Object.freeze({ id: 'elbow-90-med', name: '90° medium-radius elbow', method: 'constant', k: 0.8, source: 'Pipe Flow Calculator' }),
  Object.freeze({ id: 'elbow-90-long', name: '90° long-radius elbow', method: 'constant', k: 0.6, source: 'Crane TP-410 / White' }),
  Object.freeze({ id: 'elbow-45-std', name: '45° elbow (standard)', method: 'constant', k: 0.4, source: 'Crane TP-410 / White' }),
  Object.freeze({ id: 'return-bend-180', name: '180° return bend', method: 'constant', k: 1.5, source: 'White / Munson' }),
  Object.freeze({ id: 'return-bend-180-closed', name: '180° closed return bend', method: 'constant', k: 2.2, source: 'Pipe Flow Calculator' }),
  Object.freeze({ id: 'tee-through-run', name: 'Standard tee, straight through run', method: 'constant', k: 0.6, source: 'Pipe Flow Calculator' }),
  Object.freeze({ id: 'tee-through-branch', name: 'Standard tee, through branch', method: 'constant', k: 1.8, source: 'Pipe Flow Calculator' }),
  Object.freeze({ id: 'threaded-union', name: 'Threaded union', method: 'constant', k: 0.08, source: 'Pipe Flow Calculator' }),
  Object.freeze({ id: 'angle-valve-open', name: 'Angle valve, fully open', method: 'constant', k: 5.0, source: 'Pipe Flow Calculator' }),
  Object.freeze({ id: 'butterfly-valve-open', name: 'Butterfly valve, fully open', method: 'constant', k: 0.6, source: 'Pipe Flow Calculator' }),
  Object.freeze({ id: 'gate-valve-open', name: 'Gate valve (fully open)', method: 'constant', k: 0.15, source: 'Crane TP-410 / White' }),
  Object.freeze({ id: 'gate-valve-half', name: 'Gate valve (half open)', method: 'constant', k: 5.6, source: 'Pipe Flow Calculator' }),
  Object.freeze({ id: 'globe-valve-open', name: 'Globe valve (fully open)', method: 'constant', k: 10.0, source: 'Crane TP-410 / White' }),
  Object.freeze({ id: 'ball-valve-open', name: 'Ball valve (fully open)', method: 'constant', k: 0.05, source: 'Crane TP-410 / Munson' }),
  Object.freeze({ id: 'swing-check-valve', name: 'Swing check valve (open)', method: 'constant', k: 2.0, source: 'Crane TP-410 / White' }),
  Object.freeze({ id: 'pipe-entrance-sharp', name: 'Square-edged entrance', method: 'constant', k: 0.5, source: 'Crane TP-410 / White' }),
  Object.freeze({ id: 'pipe-exit', name: 'Pipe exit into reservoir', method: 'constant', k: 1.0, source: 'Crane TP-410 / White' }),
  // Sudden expansions & contractions (smaller-pipe velocity basis)
  Object.freeze({ id: 'sudden-expansion-050', name: 'Sudden expansion (β = 0.50)', method: 'constant', k: expansionLossK(0.5), source: 'Borda–Carnot' }),
  Object.freeze({ id: 'sudden-expansion-075', name: 'Sudden expansion (β = 0.75)', method: 'constant', k: expansionLossK(0.75), source: 'Borda–Carnot' }),
  Object.freeze({ id: 'sudden-contraction-050', name: 'Sudden contraction (β = 0.50)', method: 'constant', k: contractionLossK(0.5), source: 'Crane / White' }),
  Object.freeze({ id: 'sudden-contraction-075', name: 'Sudden contraction (β = 0.75)', method: 'constant', k: contractionLossK(0.75), source: 'Crane / White' }),
  // Hooper 2K method: K = K1/Re + Kinf * (1 + 1/D_in)
  Object.freeze({ id: 'hooper-elbow-90-std', name: '90° elbow std (Hooper 2K)', method: 'hooper-2k', k1: 800, kInf: 0.25, source: 'Hooper 1981' }),
  Object.freeze({ id: 'hooper-elbow-90-long', name: '90° elbow long (Hooper 2K)', method: 'hooper-2k', k1: 800, kInf: 0.20, source: 'Hooper 1981' }),
  Object.freeze({ id: 'hooper-tee-run', name: 'Tee, through-run (Hooper 2K)', method: 'hooper-2k', k1: 150, kInf: 0.05, source: 'Hooper 1981' }),
  Object.freeze({ id: 'hooper-tee-branch', name: 'Tee, branch flow (Hooper 2K)', method: 'hooper-2k', k1: 500, kInf: 0.70, source: 'Hooper 1981' }),
  Object.freeze({ id: 'hooper-gate-valve', name: 'Gate valve open (Hooper 2K)', method: 'hooper-2k', k1: 300, kInf: 0.10, source: 'Hooper 1981' }),
  Object.freeze({ id: 'hooper-globe-valve', name: 'Globe valve open (Hooper 2K)', method: 'hooper-2k', k1: 1500, kInf: 4.0, source: 'Hooper 1981' }),
  // Darby 3K method: K = K1/Re + Kinf * (1 + Kd / D_in^0.3)
  Object.freeze({ id: 'darby-elbow-90-std', name: '90° elbow std (Darby 3K)', method: 'darby-3k', k1: 800, kInf: 0.14, kd: 4.0, source: 'Darby 2001' }),
  Object.freeze({ id: 'darby-tee-branch', name: 'Tee, branch flow (Darby 3K)', method: 'darby-3k', k1: 800, kInf: 0.28, kd: 4.0, source: 'Darby 2001' }),
]);

export const fittingById = new Map(fittingCatalog.map((entry) => [entry.id, entry]));

export function fittingLossK(entry, { reynolds = 0, diameterM = 0.1 } = {}) {
  if (!entry) return 0;
  if (entry.method === 'hooper-2k') {
    const dIn = Math.max((Number.isFinite(diameterM) && diameterM > 0 ? diameterM : 0.1) / 0.0254, 0.05);
    const reTerm = Number.isFinite(reynolds) && reynolds > 0 ? entry.k1 / reynolds : 0;
    return reTerm + entry.kInf * (1 + 1 / dIn);
  }
  if (entry.method === 'darby-3k') {
    const dIn = Math.max((Number.isFinite(diameterM) && diameterM > 0 ? diameterM : 0.1) / 0.0254, 0.05);
    const reTerm = Number.isFinite(reynolds) && reynolds > 0 ? entry.k1 / reynolds : 0;
    return reTerm + entry.kInf * (1 + entry.kd / dIn ** 0.3);
  }
  return entry.k;
}

export function validatePipeFittings(fittings, pipeId) {
  if (fittings === undefined) return;
  if (!Array.isArray(fittings)) {
    throw new Error(`${pipeId} fittings must be an array`);
  }
  const seen = new Set();
  for (const entry of fittings) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`${pipeId} fitting entry must be an object`);
    }
    const unsupported = Object.keys(entry).find((key) => key !== 'type' && key !== 'count');
    if (unsupported !== undefined) {
      throw new Error(`Unsupported ${pipeId} fitting field: ${unsupported}`);
    }
    if (typeof entry.type !== 'string' || !fittingById.has(entry.type)) {
      throw new Error(`${pipeId} has unsupported fitting type: ${entry.type}`);
    }
    if (seen.has(entry.type)) {
      throw new Error(`${pipeId} lists fitting type ${entry.type} more than once`);
    }
    seen.add(entry.type);
    if (!Number.isInteger(entry.count) || entry.count < 1 || entry.count > 10000) {
      throw new Error(`${pipeId} fitting ${entry.type} count must be an integer from 1 to 10000`);
    }
  }
}

export function fittingsMinorLossK(fittings, context = {}) {
  if (!Array.isArray(fittings) || !fittings.length) return 0;
  let total = 0;
  for (const { type, count } of fittings) {
    const entry = fittingById.get(type);
    if (entry && Number.isFinite(count) && count > 0) {
      total += fittingLossK(entry, context) * count;
    }
  }
  return total;
}

export function effectiveMinorLossK(pipe, context = {}) {
  const manual = Number.isFinite(pipe?.minorLossK) ? pipe.minorLossK : 0;
  return manual + fittingsMinorLossK(pipe?.fittings, { diameterM: pipe?.diameterM, ...context });
}
