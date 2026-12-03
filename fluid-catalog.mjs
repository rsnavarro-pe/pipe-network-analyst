export const standardFluids = Object.freeze([
  Object.freeze({ id: 'water-10c', name: 'Water (10 °C)', densityKgM3: 999.7, kinematicViscosityM2s: 1.307e-6, vaporPressurePa: 1228 }),
  Object.freeze({ id: 'water-20c', name: 'Water (20 °C)', densityKgM3: 998.2, kinematicViscosityM2s: 1.004e-6, vaporPressurePa: 2339 }),
  Object.freeze({ id: 'water-60c', name: 'Water (60 °C)', densityKgM3: 983.2, kinematicViscosityM2s: 4.74e-7, vaporPressurePa: 19940 }),
  Object.freeze({ id: 'water-80c', name: 'Water (80 °C)', densityKgM3: 971.8, kinematicViscosityM2s: 3.65e-7, vaporPressurePa: 47390 }),
  Object.freeze({ id: 'glycol-30-20c', name: '30% Ethylene Glycol (20 °C)', densityKgM3: 1043.0, kinematicViscosityM2s: 2.16e-6, vaporPressurePa: 2050 }),
  Object.freeze({ id: 'glycol-50-20c', name: '50% Ethylene Glycol (20 °C)', densityKgM3: 1072.0, kinematicViscosityM2s: 3.55e-6, vaporPressurePa: 1750 }),
  Object.freeze({ id: 'diesel-20c', name: 'Diesel Fuel (20 °C)', densityKgM3: 835.0, kinematicViscosityM2s: 3.6e-6, vaporPressurePa: 400 }),
  Object.freeze({ id: 'oil-light-20c', name: 'Light Hydraulic Oil (ISO VG 32, 40 °C)', densityKgM3: 870.0, kinematicViscosityM2s: 3.2e-5, vaporPressurePa: 100 }),
  Object.freeze({ id: 'oil-heavy-40c', name: 'Lubricating Oil (ISO VG 68, 40 °C)', densityKgM3: 880.0, kinematicViscosityM2s: 6.8e-5, vaporPressurePa: 50 }),
]);

export const standardFluidById = new Map(standardFluids.map((f) => [f.id, f]));
