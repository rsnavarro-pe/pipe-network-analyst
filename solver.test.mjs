import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { analyzeFireFlow, compareDdaPda, gravityMPerS2, solveEpsNetwork, solveNetwork } from './solver.mjs';
import { contractionLossK, expansionLossK, fittingById, fittingLossK } from './fittings.mjs';
import { applyHydraulicChanges, createHistoryStore, hydraulicChange, hydraulicKey, missingField } from './web/history.mjs';
import { feet, formatDisplay, formatInputReading, interpolateScaleColor, pascalsPerPsi, units } from './web/units.mjs';
import { findHydraulicPath } from './web/profile-chart.mjs';
import { exportModelToInp, importModelFromInp } from './web/inp-io.mjs';

const fixture = JSON.parse(await readFile(new URL('./models/single-pipe.json', import.meta.url), 'utf8'));

test('a fire sprinkler follows its pressure rating and cannot admit reverse flow', async () => {
  const model = structuredClone(fixture);
  const [source, outlet] = model.nodes;
  const density = model.water.densityKgM3;
  const pressurePerMeter = density * gravityMPerS2;
  const supply = { id: source.id, type: 'pressurized-tank', elevationM: 0,
    liquidDepthM: 1, surfacePressurePa: 200000 };
  const sprinkler = { id: outlet.id, type: 'fire-sprinkler', elevationM: 0,
    ratedFlowM3s: 0.001, ratedPressurePa: 100000 };
  model.nodes = [supply, sprinkler];
  const open = await solveNetwork(model);
  const [tank, nozzle] = open.nodes;
  assert.ok(Math.abs(tank.pressureGaugePa - (200000 + pressurePerMeter)) < 0.01);
  const predicted = sprinkler.ratedFlowM3s * Math.sqrt(nozzle.pressureGaugePa / sprinkler.ratedPressurePa);
  assert.ok(Math.abs(nozzle.dischargeM3s / predicted - 1) < 0.001);
  assert.ok(Math.abs(tank.makeupFlowM3s - nozzle.dischargeM3s) < 1e-8);
  assert.equal(open.pipes.length, 1);

  sprinkler.elevationM = tank.headM + 1;
  const closed = await solveNetwork(model);
  assert.ok(closed.nodes[1].pressureGaugePa < 0);
  assert.equal(closed.nodes[1].dischargeM3s, 0);
});

test('changing a pipe’s drawing direction reverses the signs and preserves head', async () => {
  const reversed = structuredClone(fixture);
  [reversed.pipes[0].from, reversed.pipes[0].to] =
    [reversed.pipes[0].to, reversed.pipes[0].from];
  const [forward, backward] = await Promise.all([solveNetwork(fixture), solveNetwork(reversed)]);
  assert.ok(backward.pipes[0].flowM3s < 0);
  assert.ok(backward.pipes[0].velocityMs < 0);
  assert.ok(backward.pipes[0].headLossM < 0);
  assert.ok(Math.abs(forward.pipes[0].flowM3s + backward.pipes[0].flowM3s) < 1e-9);
  assert.ok(Math.abs(forward.pipes[0].headLossM + backward.pipes[0].headLossM) < 1e-9);
  assert.ok(Math.abs(forward.nodes[1].headM - backward.nodes[1].headM) < 1e-9);
});

test('rejects a disconnected junction and unsupported pipe settings', async () => {
  const disconnected = structuredClone(fixture);
  disconnected.nodes.push({ id: 'Isolated', type: 'junction', elevationM: 0, demandM3s: 0 });
  await assert.rejects(solveNetwork(disconnected), /Isolated is disconnected/);

  const closed = structuredClone(fixture);
  closed.pipes[0].status = 'closed';
  await assert.rejects(solveNetwork(closed), /Unsupported pipe field: status/);
});

test('flags negative gauge pressure on a fixed-demand junction', async () => {
  const model = structuredClone(fixture);
  model.nodes[1].elevationM = 13;
  const result = await solveNetwork(model);
  assert.ok(result.nodes[1].pressureGaugePa < 0);
  assert.deepEqual(result.diagnostics.negativePressureNodes, ['Outlet']);
});

test('fixed-speed pump uses linear interpolation even with three curve points', async () => {
  const model = structuredClone(fixture);
  model.nodes[1].demandM3s = 0.005;
  model.pipes = [];
  model.pumps = [{
    id: 'PU1', from: 'Source', to: 'Outlet', curve: [
      { flowM3s: 0, headM: 50 },
      { flowM3s: 0.004, headM: 46 },
      { flowM3s: 0.012, headM: 30 },
    ],
  }];
  const { pumps: [pump] } = await solveNetwork(model);
  assert.equal(pump.status, 'operating');
  assert.ok(Math.abs(pump.flowM3s - 0.005) < 1e-9);
  assert.ok(Math.abs(pump.headGainM - 44) < 1e-6);
});

test('reports extrapolated pump operation and rejects a rising head curve', async () => {
  const model = structuredClone(fixture);
  model.nodes[1].demandM3s = 0.011;
  model.pipes = [];
  const curve = [{ flowM3s: 0, headM: 50 }, { flowM3s: 0.01, headM: 35 }];
  model.pumps = [{ id: 'PU1', from: 'Source', to: 'Outlet', curve }];
  const { pumps: [pump] } = await solveNetwork(model);
  assert.equal(pump.status, 'outside-curve');
  curve[1].headM = 51;
  await assert.rejects(solveNetwork(model), /decreasing head/);
});

test('PRV reports native regulating, fully open, and closed states', async () => {
  const model = structuredClone(fixture);
  model.nodes[0].headM = 80;
  model.nodes[1].elevationM = 12;
  model.nodes[1].demandM3s = 0;
  model.nodes.push({ id: 'Downstream', type: 'junction', elevationM: 18, demandM3s: 0.001 });
  const pressureFactor = model.water.densityKgM3 * 9.80665;
  model.prvs = [{ id: 'PRV1', from: 'Outlet', to: 'Downstream', diameterM: 0.1,
    setPressurePa: 35 * pressureFactor, minorLossK: 2 }];
  const regulated = await solveNetwork(model);
  const valve = regulated.prvs[0];
  assert.equal(valve.status, 'regulating');
  assert.ok(Math.abs(valve.downstreamPressurePa - 35 * pressureFactor) < 0.1);
  assert.ok(Math.abs(valve.flowM3s - 0.001) < 1e-7);
  assert.ok(Math.abs(regulated.nodes[2].headM - 53) < 1e-5);

  model.prvs[0].setPressurePa = 100 * pressureFactor;
  const fullyOpen = (await solveNetwork(model)).prvs[0];
  assert.equal(fullyOpen.status, 'fully-open');
  assert.ok(fullyOpen.downstreamPressurePa < fullyOpen.setPressurePa);

  model.prvs[0].setPressurePa = 35 * pressureFactor;
  model.nodes[0].headM = 30;
  model.nodes.push({ id: 'HigherSupply', type: 'reservoir', headM: 70 });
  model.pipes.push({ ...model.pipes[0], id: 'P2', from: 'HigherSupply', to: 'Downstream' });
  const closed = (await solveNetwork(model)).prvs[0];
  assert.equal(closed.status, 'closed');
  assert.equal(closed.flowM3s, 0);
  assert.ok(closed.downstreamPressurePa > closed.setPressurePa);
});

test('PRVs require junction endpoints and distinct downstream junctions', async () => {
  const model = structuredClone(fixture);
  model.nodes.push({ id: 'Downstream', type: 'junction', elevationM: 0, demandM3s: 0.001 });
  const valve = { id: 'PRV1', from: 'Source', to: 'Downstream', diameterM: 0.1, setPressurePa: 30000 };
  model.prvs = [valve];
  await assert.rejects(solveNetwork(model), /must connect two junctions/);
  valve.from = 'Outlet';
  model.prvs.push({ ...valve, id: 'PRV2' });
  await assert.rejects(solveNetwork(model), /cannot share downstream junction/);
});

test('BPV reports native regulating, fully open, and closed states at the upstream node', async () => {
  const model = structuredClone(fixture);
  model.nodes[0].headM = 80;
  model.nodes[1].elevationM = 12;
  model.nodes[1].demandM3s = 0;
  model.nodes.push({ id: 'Downstream', type: 'junction', elevationM: 18, demandM3s: 0 },
    { id: 'Receiving', type: 'reservoir', headM: 30 });
  model.pipes.push({ ...model.pipes[0], id: 'P2', from: 'Downstream', to: 'Receiving' });
  const pressureFactor = model.water.densityKgM3 * 9.80665;
  model.bpvs = [{ id: 'BPV1', from: 'Outlet', to: 'Downstream', diameterM: 0.1,
    setPressurePa: 48 * pressureFactor, minorLossK: 2 }];

  const regulated = await solveNetwork(model);
  assert.equal(regulated.bpvs[0].status, 'regulating');
  assert.ok(Math.abs(regulated.bpvs[0].upstreamPressurePa - 48 * pressureFactor) < 0.1);
  assert.ok(Math.abs(regulated.nodes[1].headM - 60) < 1e-5);
  assert.ok(regulated.nodes[2].headM < 60);

  model.bpvs[0].setPressurePa = 10 * pressureFactor;
  const fullyOpen = (await solveNetwork(model)).bpvs[0];
  assert.equal(fullyOpen.status, 'fully-open');
  assert.ok(fullyOpen.upstreamPressurePa > fullyOpen.setPressurePa);

  model.bpvs[0].setPressurePa = 100 * pressureFactor;
  const closed = (await solveNetwork(model)).bpvs[0];
  assert.equal(closed.status, 'closed');
  assert.equal(closed.flowM3s, 0);
  assert.ok(closed.upstreamPressurePa < closed.setPressurePa);
});

test('BPVs reject shared upstream nodes and a direct connection from a PRV outlet', async () => {
  const model = structuredClone(fixture);
  model.nodes.push({ id: 'Middle', type: 'junction', elevationM: 0, demandM3s: 0 },
    { id: 'End', type: 'junction', elevationM: 0, demandM3s: 0.001 });
  const valve = { id: 'BPV1', from: 'Outlet', to: 'Middle', diameterM: 0.1, setPressurePa: 30000 };
  model.bpvs = [valve, { ...valve, id: 'BPV2', to: 'End' }];
  await assert.rejects(solveNetwork(model), /cannot share upstream junction/);
  model.bpvs = [{ ...valve, from: 'Middle', to: 'End' }];
  model.prvs = [{ ...valve, id: 'PRV1' }];
  await assert.rejects(solveNetwork(model), /inlet cannot connect directly to a PRV outlet/);
});

test('FCV flags reverse flow and rejects direct reservoir and pressure-valve connections', async () => {
  const model = JSON.parse(await readFile(new URL('./models/fcv-common-10.json', import.meta.url), 'utf8'));
  model.nodes[0].headM = 0;
  model.nodes[2].headM = 3.048;
  const reversed = (await solveNetwork(model)).fcvs[0];
  assert.equal(reversed.status, 'target-unmet');
  assert.ok(reversed.flowM3s < 0);

  model.fcvs[0].from = 'N1';
  await assert.rejects(solveNetwork(model), /must connect two junctions/);
  model.fcvs[0].from = 'N2';
  model.nodes.push({ id: 'Intermediate', type: 'junction', elevationM: 0, demandM3s: 0 });
  model.prvs = [{ id: 'PRV1', from: 'Intermediate', to: 'N2', diameterM: 0.1, setPressurePa: 30000 }];
  await assert.rejects(solveNetwork(model), /FCV1 inlet cannot connect directly to a PRV outlet/);
  model.prvs = [];
  model.bpvs = [{ id: 'BPV1', from: 'N4', to: 'Intermediate', diameterM: 0.1, setPressurePa: 30000 }];
  await assert.rejects(solveNetwork(model), /FCV1 outlet cannot connect directly to a BPV inlet/);
});

test('a top-up tank reports signed make-up flow and pressure at its connection', async () => {
  const model = structuredClone(fixture);
  const tank = { id: model.nodes[0].id, type: 'top-up-tank', elevationM: 7,
    liquidDepthM: 3, surfacePressurePa: 16000 };
  model.nodes[0] = tank;
  const pressureFactor = model.water.densityKgM3 * 9.80665;
  for (const demandM3s of [0.001, -0.001]) {
    model.nodes[1].demandM3s = demandM3s;
    const { nodes: [result] } = await solveNetwork(model);
    assert.ok(Math.abs(result.makeupFlowM3s - demandM3s) < 1e-8);
    assert.ok(Math.abs(result.pressureGaugePa - (tank.surfacePressurePa + 3 * pressureFactor)) < 0.01);
    assert.ok(Math.abs(result.headM - (10 + tank.surfacePressurePa / pressureFactor)) < 1e-5);
  }
  tank.liquidDepthM = -1;
  await assert.rejects(solveNetwork(model), /liquid depth/);
});

test('zoned pipes conserve mass and use each fluid density for elevation and volume flow', async () => {
  const model = structuredClone(fixture);
  const first = { id: 'A', name: 'Liquid A', densityKgM3: 900, kinematicViscosityM2s: 0.0002 };
  const second = { id: 'B', name: 'Liquid B', densityKgM3: 1100, kinematicViscosityM2s: 0.0003 };
  model.fluidZones = [first, second];
  model.nodes = [
    { id: 'Source', type: 'reservoir', headM: 8, elevationM: 0, fluidZoneId: 'A' },
    { id: 'Middle', type: 'junction', elevationM: 1, demandM3s: 0 },
    { id: 'Receiver', type: 'reservoir', headM: 3, elevationM: 3, fluidZoneId: 'B' },
  ];
  const pipe = { lengthM: 120, diameterM: 0.05, roughnessM: 0 };
  model.pipes = [
    { ...pipe, id: 'P1', from: 'Source', to: 'Middle', fluidZoneId: 'A' },
    { ...pipe, id: 'P2', from: 'Middle', to: 'Receiver', fluidZoneId: 'B' },
  ];
  const expectedMass = () => 9.80665 * (7 * first.densityKgM3 - 2 * second.densityKgM3) /
    (128 * pipe.lengthM * (first.kinematicViscosityM2s + second.kinematicViscosityM2s) /
      (Math.PI * pipe.diameterM ** 4));
  const initial = await solveNetwork(model);
  assert.ok(Math.abs(initial.pipes[0].massFlowKgS - expectedMass()) < 1e-8);
  assert.ok(Math.abs(initial.pipes[1].massFlowKgS - expectedMass()) < 1e-8);
  assert.ok(initial.pipes[0].flowM3s > initial.pipes[1].flowM3s);
  second.kinematicViscosityM2s *= 2;
  const higherViscosity = await solveNetwork(model);
  assert.ok(Math.abs(higherViscosity.pipes[0].massFlowKgS - expectedMass()) < 1e-8);
  assert.ok(higherViscosity.pipes[0].massFlowKgS < initial.pipes[0].massFlowKgS);
  model.pipes[0].fluidZoneId = 'Missing';
  await assert.rejects(solveNetwork(model), /unknown fluid zone/);
});

test('zoned fixed-speed pumps apply the assigned fluid density to curve head', async () => {
  const model = structuredClone(fixture);
  model.fluidZones = [{ id: 'Oil', name: 'Oil', densityKgM3: 820, kinematicViscosityM2s: 3e-5 }];
  model.nodes[1].fluidZoneId = 'Oil';
  model.pipes = [];
  model.pumps = [{ id: 'PU1', from: model.nodes[0].id, to: model.nodes[1].id, fluidZoneId: 'Oil',
    curve: [{ flowM3s: 0, headM: 20 }, { flowM3s: 0.01, headM: 10 }] }];
  const result = await solveNetwork(model);
  const [source, outlet] = result.nodes;
  const [pump] = result.pumps;
  const expectedHead = 20 - outlet.demandM3s * 1000;
  assert.equal(pump.status, 'operating');
  assert.ok(Math.abs(pump.headGainM - expectedHead) < 1e-7);
  const elevationRise = model.nodes[1].elevationM - (model.nodes[0].elevationM ?? 0);
  assert.ok(Math.abs(outlet.pressureGaugePa - source.pressureGaugePa -
    (expectedHead - elevationRise) * 820 * 9.80665) < 0.01);
});

test('a turbulent zone matches EPANET for the same fluid and preserves signed pipe results', async () => {
  const model = structuredClone(fixture);
  model.nodes[1].demandM3s = 0.004;
  const epanet = await solveNetwork(model);
  model.fluidZones = [{ id: 'Water', name: 'Water', ...model.water }];
  model.pipes[0].fluidZoneId = 'Water';
  const zoned = await solveNetwork(model);
  assert.ok(Math.abs(zoned.pipes[0].headLossM - epanet.pipes[0].headLossM) < 0.01);
  [model.pipes[0].from, model.pipes[0].to] = [model.pipes[0].to, model.pipes[0].from];
  const reversed = await solveNetwork(model);
  assert.ok(Math.abs(reversed.nodes[1].pressureGaugePa - zoned.nodes[1].pressureGaugePa) < 0.01);
  assert.ok(Math.abs(reversed.pipes[0].massFlowKgS + zoned.pipes[0].massFlowKgS) < 1e-8);
  assert.ok(Math.abs(reversed.pipes[0].pressureLossPa + zoned.pipes[0].pressureLossPa) < 0.01);
});

test('submerged pump reports actual port pressures and rejects an exposed inlet', async () => {
  const model = JSON.parse(await readFile(new URL('./models/submerged-pump-common-15.json', import.meta.url), 'utf8'));
  const [tank, discharge] = model.nodes;
  tank.surfacePressurePa = 6000;
  discharge.elevationM = 1.4;
  model.pumps[0].inletElevationM = 0.75;
  const solved = await solveNetwork(model);
  const [pump] = solved.pumps;
  const pressureFactor = model.water.densityKgM3 * 9.80665;
  const inlet = 6000 + 2.28 * pressureFactor;
  assert.ok(Math.abs(pump.inletPressurePa - inlet) < 0.01);
  assert.ok(Math.abs(pump.dischargePressurePa - inlet - (pump.headGainM - 0.65) * pressureFactor) < 0.1);
  assert.equal(pump.dischargePressurePa, solved.nodes[1].pressureGaugePa);
  model.pumps[0].inletElevationM = tank.elevationM + tank.liquidDepthM;
  await assert.rejects(solveNetwork(model), /inlet must be below the source tank liquid surface/);
  model.pumps[0].inletElevationM = 0.75;
  model.pumps[0].from = 'N2';
  await assert.rejects(solveNetwork(model), /source tank to a discharge junction/);
});

test('a zoned submerged pump inherits its tank fluid for head and inlet pressure', async () => {
  const model = JSON.parse(await readFile(new URL('./models/submerged-pump-common-15.json', import.meta.url), 'utf8'));
  model.fluidZones = [{ id: 'Oil', name: 'Oil', densityKgM3: 820, kinematicViscosityM2s: 0.00003 }];
  model.nodes[0].fluidZoneId = 'Oil';
  const { pumps: [pump] } = await solveNetwork(model);
  assert.equal(pump.fluidZoneId, 'Oil');
  assert.ok(Math.abs(pump.inletPressurePa - 2.03 * 820 * 9.80665) < 0.01);
  assert.ok(Math.abs(pump.dischargePressurePa - pump.inletPressurePa - pump.headGainM * 820 * 9.80665) < 0.01);
});

test('vertical column loss belongs to the pump while discharge remains a public junction', async () => {
  const model = JSON.parse(await readFile(new URL('./models/vertical-pump-common-16.json', import.meta.url), 'utf8'));
  const { nodes, pipes, pumps: [pump] } = await solveNetwork(model);
  assert.deepEqual(nodes.map(({ id }) => id), model.nodes.map(({ id }) => id));
  assert.deepEqual(pipes.map(({ id }) => id), model.pipes.map(({ id }) => id));
  assert.equal(pump.to, 'N6');
  assert.ok(pump.columnHeadLossM > 0);
  model.pumps[0].column.lengthM *= 2;
  const { pumps: [longColumn] } = await solveNetwork(model);
  assert.ok(longColumn.columnHeadLossM > pump.columnHeadLossM);
  assert.ok(longColumn.flowM3s < pump.flowM3s);
  model.nodes[1].elevationM = model.pumps[0].inletElevationM;
  await assert.rejects(solveNetwork(model), /discharge elevation must be above its inlet elevation/);
});

test('vertical column uses the tank fluid and conserves mass in a zoned solve', async () => {
  const model = JSON.parse(await readFile(new URL('./models/vertical-pump-common-16.json', import.meta.url), 'utf8'));
  const zone = { id: 'Oil', name: 'Oil', densityKgM3: 820, kinematicViscosityM2s: 3e-5 };
  model.fluidZones = [zone];
  for (const item of [...model.pipes, ...model.nodes]) item.fluidZoneId = 'Oil';
  const { pipes, pumps: [pump], diagnostics } = await solveNetwork(model);
  const factor = zone.densityKgM3 * 9.80665;
  assert.equal(pump.fluidZoneId, 'Oil');
  assert.ok(Math.abs(pump.dischargePressurePa - (pump.headGainM - 5 - pump.columnHeadLossM) * factor) < 0.01);
  assert.ok(Math.abs(pipes[0].massFlowKgS - pump.massFlowKgS) < 1e-8);
  assert.ok(diagnostics.maxMassResidualKgS < 1e-8);
});

test('a pressure-driven orifice responds to diameter and coefficient and supports reverse flow', async () => {
  const model = structuredClone(fixture);
  model.nodes[1].demandM3s = 0;
  model.nodes.push({ id: 'Drain', type: 'reservoir', headM: 0 });
  model.pipes = [];
  const opening = { id: 'OR1', from: 'Source', to: 'Outlet', diameterM: 0.05, dischargeCoefficient: 0.65 };
  model.orifices = [opening, { ...opening, id: 'OR2', from: 'Outlet', to: 'Drain' }];
  const original = await solveNetwork(model);
  const [first, second] = original.orifices;
  const expectedFlow = 0.65 * Math.PI * 0.05 ** 2 / 4 * Math.sqrt(2 * 9.80665 * 6);
  assert.ok(Math.abs(first.flowM3s / expectedFlow - 1) < 0.001);
  assert.ok(Math.abs(first.flowM3s - second.flowM3s) < 1e-8);
  assert.ok(Math.abs(first.headLossM - 6) < 1e-6);
  [opening.from, opening.to] = [opening.to, opening.from];
  const reversed = (await solveNetwork(model)).orifices[0];
  assert.ok(Math.abs(reversed.flowM3s + first.flowM3s) < 1e-8);
  assert.ok(Math.abs(reversed.pressureDropPa + first.pressureDropPa) < 0.01);
  opening.diameterM *= 0.9;
  const narrowed = (await solveNetwork(model)).orifices[0];
  assert.ok(Math.abs(narrowed.flowM3s) < Math.abs(reversed.flowM3s));
  opening.dischargeCoefficient *= 0.5;
  const restricted = (await solveNetwork(model)).orifices[0];
  assert.ok(Math.abs(restricted.flowM3s) < Math.abs(narrowed.flowM3s));
  assert.ok(Math.abs(restricted.pressureDropPa) > Math.abs(narrowed.pressureDropPa));
  opening.dischargeCoefficient = 0;
  await assert.rejects(solveNetwork(model), /discharge coefficient/);
});

test('a zoned orifice uses the assigned density for pressure drop and conserves mass', async () => {
  const model = structuredClone(fixture);
  const fluid = { id: 'Oil', name: 'Oil', densityKgM3: 850, kinematicViscosityM2s: 4e-5 };
  const opening = { id: 'OR1', from: 'Source', to: 'Outlet', diameterM: 0.03, dischargeCoefficient: 0.7, fluidZoneId: 'Oil' };
  model.fluidZones = [fluid];
  for (const node of model.nodes) node.fluidZoneId = fluid.id;
  model.pipes = [];
  model.orifices = [opening];
  const { nodes, orifices: [result], diagnostics } = await solveNetwork(model);
  const velocity = model.nodes[1].demandM3s / (Math.PI * opening.diameterM ** 2 / 4);
  const expectedLoss = fluid.densityKgM3 / 2 * (velocity / opening.dischargeCoefficient) ** 2;
  assert.ok(Math.abs(result.pressureDropPa - expectedLoss) < 0.01);
  assert.ok(Math.abs(nodes[0].pressureGaugePa - nodes[1].pressureGaugePa - result.pressureDropPa -
    fluid.densityKgM3 * 9.80665 * 5) < 0.01);
  assert.ok(diagnostics.maxMassResidualKgS < 1e-8);
});

test('auto-sizing yields the equivalent fixed opening on the EPANET path', async () => {
  const model = structuredClone(fixture);
  model.nodes[1].demandM3s = 0.002;
  model.pipes = [];
  const fixed = { id: 'OR1', from: 'Source', to: 'Outlet', diameterM: 0.04, dischargeCoefficient: 0.68 };
  model.orifices = [fixed];
  const before = (await solveNetwork(model)).orifices[0];
  const area = Math.PI * (fixed.diameterM / 2) ** 2;
  const targetFlowM3s = model.nodes[1].demandM3s;
  const targetPressureDropPa = model.water.densityKgM3 / 2 * (targetFlowM3s / (area * fixed.dischargeCoefficient)) ** 2;
  const { diameterM, ...link } = fixed;
  model.orifices = [{ ...link, targetFlowM3s, targetPressureDropPa }];
  const sized = (await solveNetwork(model)).orifices[0];
  assert.ok(Math.abs(sized.requiredDiameterM - diameterM) < 1e-9);
  assert.ok(Math.abs(sized.pressureDropPa - before.pressureDropPa) < 0.01);
  model.nodes[1].demandM3s /= 2;
  const reduced = (await solveNetwork(model)).orifices[0];
  assert.equal(reduced.requiredDiameterM, sized.requiredDiameterM);
  assert.ok(Math.abs(reduced.pressureDropPa - sized.pressureDropPa / 4) < 0.01);
  model.orifices[0].targetPressureDropPa = 0;
  await assert.rejects(solveNetwork(model), /target pressure drop/);
});

test('auto-sizing uses the assigned density and keeps invalid sizing drafts out of the solver', async () => {
  const model = structuredClone(fixture);
  const oil = { id: 'Oil', name: 'Oil', densityKgM3: 820, kinematicViscosityM2s: 4e-5 };
  model.fluidZones = [oil];
  model.nodes[1].fluidZoneId = oil.id;
  model.pipes = [];
  const auto = { id: 'OR1', from: 'Source', to: 'Outlet', fluidZoneId: oil.id, dischargeCoefficient: 0.75,
    targetFlowM3s: model.nodes[1].demandM3s, targetPressureDropPa: 10000 };
  model.orifices = [auto];
  const { orifices: [sized] } = await solveNetwork(model);
  const openingVelocity = auto.targetFlowM3s / (Math.PI * (sized.requiredDiameterM / 2) ** 2);
  assert.ok(Math.abs(oil.densityKgM3 / 2 * (openingVelocity / auto.dischargeCoefficient) ** 2 - 10000) < 0.01);
  assert.ok(Math.abs(sized.pressureDropPa - 10000) < 0.01);
  auto.targetFlowM3s = null;
  await assert.rejects(solveNetwork(model), /target flow/);
});

test('ISO 07 P44 check valve blocks reverse head and opens under forward driving head', async () => {
  const iso07 = JSON.parse(await readFile(new URL('./models/iso-07-fire-protection.json', import.meta.url), 'utf8'));
  const baseModel = iso07.model ?? iso07;

  // Baseline: N50 is at higher head than N29 (reverse driving head), so check valve P44 blocks flow.
  const baseline = await solveNetwork(baseModel);
  const p44Base = baseline.pipes.find(({ id }) => id === 'P44');
  assert.equal(p44Base.flowM3s, 0);

  // Removing checkValve under the same reverse driving head admits reverse flow from N50 to N29.
  const openModel = structuredClone(baseModel);
  delete openModel.pipes.find(({ id }) => id === 'P44').checkValve;
  const openResult = await solveNetwork(openModel);
  const p44Open = openResult.pipes.find(({ id }) => id === 'P44');
  assert.ok(p44Open.flowM3s < -1e-4, `Expected reverse flow without check valve, got ${p44Open.flowM3s}`);

  // Forward driving head: lower N50 relief threshold so N29 drives positive flow through P44 with checkValve.
  const forwardModel = structuredClone(baseModel);
  const n50 = forwardModel.nodes.find(({ id }) => id === 'N50');
  n50.headM -= 4;
  const forwardResult = await solveNetwork(forwardModel);
  const p44Forward = forwardResult.pipes.find(({ id }) => id === 'P44');
  assert.ok(p44Forward.flowM3s > 1e-4, `Expected forward flow with check valve, got ${p44Forward.flowM3s}`);
});

test('zoned solver rejects a pipe with an enabled check valve', async () => {
  const model = structuredClone(fixture);
  const oil = { id: 'Oil', name: 'Oil', densityKgM3: 850, kinematicViscosityM2s: 3e-5 };
  model.fluidZones = [oil];
  model.pipes[0].fluidZoneId = oil.id;
  model.pipes[0].checkValve = true;
  await assert.rejects(solveNetwork(model), /check valve requires the EPANET solver/i);
});

test('constant-K fittings combine with manual minorLossK and match independent analytical loss', async () => {
  const base = structuredClone(fixture);
  base.nodes[1].demandM3s = 0.01;
  const baseline = await solveNetwork(base);

  const withFittings = structuredClone(base);
  withFittings.pipes[0].minorLossK = 0.5;
  withFittings.pipes[0].fittings = [
    { type: 'elbow-90-std', count: 2 },
    { type: 'globe-valve-open', count: 1 },
  ];
  const solved = await solveNetwork(withFittings);

  const pipe = withFittings.pipes[0];
  const area = Math.PI * (pipe.diameterM / 2) ** 2;
  const velocity = base.nodes[1].demandM3s / area;
  const expectedTotalK = 0.5 + 2 * 0.9 + 1 * 10.0;
  const expectedMinorHeadLossM = expectedTotalK * velocity ** 2 / (2 * gravityMPerS2);
  const actualAddedLossM = solved.pipes[0].headLossM - baseline.pipes[0].headLossM;
  // EPANET 2.2 uses g = 32.2 ft/s² internally (~0.08% difference from 9.80665 m/s²).
  assert.ok(Math.abs(actualAddedLossM - expectedMinorHeadLossM) < 0.002,
    `Expected added minor loss ${expectedMinorHeadLossM} m, got ${actualAddedLossM} m`);

  // Equivalent manual-only model yields the exact same head loss (each fitting counted once).
  const manualOnly = structuredClone(base);
  manualOnly.pipes[0].minorLossK = expectedTotalK;
  const manualSolved = await solveNetwork(manualOnly);
  assert.ok(Math.abs(solved.pipes[0].headLossM - manualSolved.pipes[0].headLossM) < 1e-9);

  // Fluid-zone solver applies the same combined K.
  const zoned = structuredClone(withFittings);
  const oil = { id: 'Oil', name: 'Oil', densityKgM3: 850, kinematicViscosityM2s: 3e-5 };
  zoned.fluidZones = [oil];
  zoned.nodes[1].fluidZoneId = oil.id;
  zoned.pipes[0].fluidZoneId = oil.id;
  const zonedBaseline = structuredClone(zoned);
  delete zonedBaseline.pipes[0].minorLossK;
  delete zonedBaseline.pipes[0].fittings;
  const [zSolved, zBase] = await Promise.all([solveNetwork(zoned), solveNetwork(zonedBaseline)]);
  const expectedMinorPa = expectedTotalK * 0.5 * oil.densityKgM3 * velocity ** 2;
  assert.ok(Math.abs((zSolved.pipes[0].pressureLossPa - zBase.pipes[0].pressureLossPa) - expectedMinorPa) < 0.05);

  // Rejects unknown type, duplicate type, and non-positive count.
  const badType = structuredClone(base);
  badType.pipes[0].fittings = [{ type: 'unknown-fitting', count: 1 }];
  await assert.rejects(solveNetwork(badType), /unsupported fitting type/i);

  const dupType = structuredClone(base);
  dupType.pipes[0].fittings = [{ type: 'elbow-90-std', count: 1 }, { type: 'elbow-90-std', count: 2 }];
  await assert.rejects(solveNetwork(dupType), /more than once/i);

  const badCount = structuredClone(base);
  badCount.pipes[0].fittings = [{ type: 'elbow-90-std', count: 0 }];
  await assert.rejects(solveNetwork(badCount), /integer from 1/i);
});

test('pump hydraulic power and efficiency-based shaft power match rho*g*Q*H on both solvers', async () => {
  const parallel = JSON.parse(await readFile(new URL('./models/parallel-pumps.json', import.meta.url), 'utf8'));
  const base = await solveNetwork(parallel);
  const pu1Base = base.pumps.find(({ id }) => id === 'PU1');
  const expectedHydW = parallel.water.densityKgM3 * gravityMPerS2 * pu1Base.flowM3s * pu1Base.headGainM;
  assert.ok(Math.abs(pu1Base.hydraulicPowerW - expectedHydW) < 1e-6);
  assert.equal(pu1Base.shaftPowerW, undefined);

  const withEff = structuredClone(parallel);
  withEff.pumps[0].efficiency = 0.78;
  const solvedEff = await solveNetwork(withEff);
  const pu1Eff = solvedEff.pumps.find(({ id }) => id === 'PU1');
  assert.ok(Math.abs(pu1Eff.hydraulicPowerW - expectedHydW) < 1e-6);
  assert.ok(Math.abs(pu1Eff.shaftPowerW - expectedHydW / 0.78) < 1e-6);
  assert.equal(pu1Eff.efficiency, 0.78);

  // Zoned solver fixed-rate pump also computes hydraulic and shaft power using zone density.
  const zoned = JSON.parse(await readFile(new URL('./models/fluid-zones-common-14.json', import.meta.url), 'utf8'));
  zoned.pumps[0].efficiency = 0.8;
  const zSolved = await solveNetwork(zoned);
  const zPump = zSolved.pumps[0];
  const zone = zoned.fluidZones.find(({ id }) => id === zoned.pumps[0].fluidZoneId);
  const expectedZonedHydW = zone.densityKgM3 * gravityMPerS2 * zPump.flowM3s * zPump.headGainM;
  assert.ok(Math.abs(zPump.hydraulicPowerW - expectedZonedHydW) < 1e-6);
  assert.ok(Math.abs(zPump.shaftPowerW - expectedZonedHydW / 0.8) < 1e-6);

  // Rejects invalid efficiency outside (0, 1].
  const badEff = structuredClone(parallel);
  badEff.pumps[0].efficiency = 1.2;
  await assert.rejects(solveNetwork(badEff), /efficiency/i);
});

test('extracted web/history.mjs normalizes hydraulicKey and coalesces Undo/Redo edits', () => {
  const a = { schemaVersion: 1, nodes: [], pipes: [], pumps: [] };
  const b = { pipes: [], nodes: [], schemaVersion: 1 };
  assert.equal(hydraulicKey(a), hydraulicKey(b));

  const pipe = { id: 'P1', lengthM: 10 };
  const history = createHistoryStore();
  const fakeInput = { addEventListener() {} };

  assert.equal(history.editHydraulic(fakeInput, [hydraulicChange(pipe, 'lengthM', 12)]), true);
  assert.equal(history.editHydraulic(fakeInput, [hydraulicChange(pipe, 'lengthM', 15)]), true);
  assert.equal(pipe.lengthM, 15);
  assert.equal(history.canUndo(), true);

  // Coalesced into one undo step back to 10.
  const undone = history.take(false);
  applyHydraulicChanges(undone.changes, false);
  assert.equal(pipe.lengthM, 10);
  assert.equal(history.canUndo(), false);
  assert.equal(history.canRedo(), true);

  // Missing-field sentinel deletes optional properties on undo.
  assert.equal(history.commitHydraulic([hydraulicChange(pipe, 'checkValve', true)]), true);
  assert.equal(pipe.checkValve, true);
  applyHydraulicChanges(history.take(false).changes, false);
  assert.equal(Object.hasOwn(pipe, 'checkValve'), false);
  assert.equal(missingField.description, 'missing field');
});

test('extracted web/units.mjs formats display values, inputs, and hydraulic color scales', () => {
  assert.equal(formatDisplay('us', 10 * feet, 'length'), '10.00');
  assert.equal(formatDisplay('si', 1000, 'power'), '1.00');
  assert.equal(formatDisplay('us', 745.6998715822702, 'power'), '1.00');
  assert.equal(formatInputReading(10 * feet, 'length', units.us.length[1]), '10.00');
  assert.equal(formatInputReading(NaN, 'length', 1), '');
  assert.equal(interpolateScaleColor('pressure', 20 * pascalsPerPsi), 'rgb(177, 78, 45)');
  assert.equal(interpolateScaleColor('pressure', 50 * pascalsPerPsi), 'rgb(11, 112, 151)');
  assert.equal(interpolateScaleColor('velocity', 0), 'rgb(107, 123, 137)');
});

test('both solvers report Reynolds number, flow regime, and Darcy friction factor f', async () => {
  const laminar = await solveNetwork(fixture);
  const p1 = laminar.pipes[0];
  const expectedRe = Math.abs(p1.velocityMs) * fixture.pipes[0].diameterM / fixture.water.kinematicViscosityM2s;
  assert.ok(Math.abs(p1.reynolds - expectedRe) < 1e-6);
  assert.equal(p1.flowRegime, 'laminar');
  assert.ok(Math.abs(p1.frictionFactor - 64 / expectedRe) < 1e-9);

  const turbulentModel = structuredClone(fixture);
  turbulentModel.nodes[1].demandM3s = 0.02;
  const turbulent = await solveNetwork(turbulentModel);
  assert.equal(turbulent.pipes[0].flowRegime, 'turbulent');
  assert.ok(turbulent.pipes[0].reynolds > 4000);
  assert.ok(turbulent.pipes[0].frictionFactor > 0.01 && turbulent.pipes[0].frictionFactor < 0.05);

  const zoned = JSON.parse(await readFile(new URL('./models/fluid-zones-common-14.json', import.meta.url), 'utf8'));
  const zResult = await solveNetwork(zoned);
  assert.ok(zResult.pipes.every((p) => Number.isFinite(p.reynolds) && p.reynolds > 0 && p.frictionFactor > 0));
  assert.ok(zResult.pumps.every((p) => Number.isFinite(p.npshAvailableM) && p.npshAvailableM > 0));

  const parallel = JSON.parse(await readFile(new URL('./models/parallel-pumps.json', import.meta.url), 'utf8'));
  const pResult = await solveNetwork(parallel);
  assert.ok(pResult.pumps.every((p) => Number.isFinite(p.npshAvailableM) && p.npshAvailableM > 0));
});

test('Hooper 2K, Darby 3K, tees, and expansion/contraction correlations match analytical formulas', async () => {
  // Borda-Carnot expansion & Crane/White contraction at beta = 0.5
  assert.ok(Math.abs(expansionLossK(0.5) - 0.5625) < 1e-12);
  assert.ok(Math.abs(contractionLossK(0.5) - 0.375) < 1e-12);

  // Hooper 2K 90° standard elbow at D = 4 in, Re = 1000: K = 800/1000 + 0.25*(1 + 1/4) = 1.1125
  const d4in = 4 * 0.0254;
  const hooperK = fittingLossK(fittingById.get('hooper-elbow-90-std'), { reynolds: 1000, diameterM: d4in });
  assert.ok(Math.abs(hooperK - (800 / 1000 + 0.25 * 1.25)) < 1e-9);

  // Darby 3K 90° standard elbow at D = 4 in, Re = 10000: K = 800/10000 + 0.14*(1 + 4/4^0.3)
  const darbyK = fittingLossK(fittingById.get('darby-elbow-90-std'), { reynolds: 10000, diameterM: d4in });
  assert.ok(Math.abs(darbyK - (800 / 10000 + 0.14 * (1 + 4 / 4 ** 0.3))) < 1e-9);

  // Fluid-zone solver applies Hooper 2K dynamically at laminar Reynolds number.
  const zoned = structuredClone(fixture);
  const oil = { id: 'Oil', name: 'Oil', densityKgM3: 850, kinematicViscosityM2s: 3e-5 };
  zoned.fluidZones = [oil];
  zoned.nodes[1].fluidZoneId = oil.id;
  zoned.pipes[0].fluidZoneId = oil.id;
  zoned.nodes[1].demandM3s = 0.002;
  const zBase = await solveNetwork(zoned);

  const zHooper = structuredClone(zoned);
  zHooper.pipes[0].fittings = [{ type: 'hooper-elbow-90-std', count: 2 }];
  const zSolved = await solveNetwork(zHooper);
  const pipe = zSolved.pipes[0];
  const expectedK = 2 * fittingLossK(fittingById.get('hooper-elbow-90-std'), {
    reynolds: pipe.reynolds,
    diameterM: zoned.pipes[0].diameterM,
  });
  const expectedMinorPa = expectedK * 0.5 * oil.densityKgM3 * pipe.velocityMs ** 2;
  assert.ok(Math.abs((pipe.pressureLossPa - zBase.pipes[0].pressureLossPa) - expectedMinorPa) < 0.05);
});

test('findHydraulicPath computes cumulative distance, HGL, and EGL >= HGL along six-pipe loop', async () => {
  const sixPipe = JSON.parse(await readFile(new URL('./models/six-pipe-loop.json', import.meta.url), 'utf8'));
  const result = await solveNetwork(sixPipe);
  const path = findHydraulicPath(sixPipe, result, 'N1', 'N6');
  assert.ok(Array.isArray(path) && path.length >= 4);
  assert.equal(path[0].nodeId, 'N1');
  assert.equal(path.at(-1).nodeId, 'N6');
  assert.equal(path[0].distanceM, 0);
  assert.ok(path.at(-1).distanceM > 0);
  assert.ok(path[0].hglM > path.at(-1).hglM);
  assert.ok(path.every((pt) => pt.eglM >= pt.hglM));
});

test('solveEpsNetwork runs 24-hour diurnal simulation with hourly pressure variations', async () => {
  const sixPipe = JSON.parse(await readFile(new URL('./models/six-pipe-loop.json', import.meta.url), 'utf8'));
  const eps = await solveEpsNetwork(sixPipe, { durationHours: 24, stepHours: 1 });
  assert.equal(eps.steps.length, 25);
  assert.equal(eps.steps[0].timeHours, 0);
  assert.equal(eps.steps.at(-1).timeHours, 24);
  const n6Pressures = eps.steps.map((s) => s.nodes.find((n) => n.id === 'N6').pressureGaugePa);
  assert.ok(Math.max(...n6Pressures) > Math.min(...n6Pressures), 'Diurnal pattern should vary N6 pressure over 24 hours');
});

test('EPANET .INP export and import round-trips six-pipe loop with identical solved flows', async () => {
  const sixPipe = JSON.parse(await readFile(new URL('./models/six-pipe-loop.json', import.meta.url), 'utf8'));
  const origSolved = await solveNetwork(sixPipe);
  const inpText = exportModelToInp(sixPipe, {}, 'Six-pipe loop');
  assert.ok(inpText.includes('[JUNCTIONS]') && inpText.includes('[PIPES]') && inpText.includes('[END]'));

  const reimported = importModelFromInp(inpText, 'Six-pipe loop');
  const reSolved = await solveNetwork(reimported.model);
  for (const pipe of origSolved.pipes) {
    const match = reSolved.pipes.find((p) => p.id === pipe.id);
    assert.ok(Math.abs(match.flowM3s - pipe.flowM3s) < 1e-6, `Flow mismatch on ${pipe.id}`);
  }
});

test('analyzeFireFlow computes available fire flow while maintaining >= 20 psi residual', async () => {
  const sixPipe = JSON.parse(await readFile(new URL('./models/six-pipe-loop.json', import.meta.url), 'utf8'));
  const minResidualPa = 20 * pascalsPerPsi;
  const report = await analyzeFireFlow(sixPipe, { minResidualPa, requiredFlowM3s: 0.01, targetNodeId: 'N6' });
  assert.equal(report.results.length, 1);
  const n6 = report.results[0];
  assert.equal(n6.id, 'N6');
  assert.ok(n6.availableFlowM3s > 0.005, `Expected positive available fire flow at N6, got ${n6.availableFlowM3s}`);
  assert.ok(n6.residualPressurePa >= minResidualPa - 1);
  assert.ok(n6.minSystemPressurePa >= minResidualPa - 1);
});

test('compareDdaPda suppresses delivered demand under high stress while keeping PDA pressure >= DDA', async () => {
  const sixPipe = JSON.parse(await readFile(new URL('./models/six-pipe-loop.json', import.meta.url), 'utf8'));
  const cmp = await compareDdaPda(sixPipe, {
    demandMultiplier: 2.5,
    minPressurePa: 0,
    reqPressurePa: 20 * pascalsPerPsi,
    pressureExponent: 0.5,
  });
  assert.equal(cmp.nodes.length, 5);
  const n6 = cmp.nodes.find((n) => n.id === 'N6');
  assert.ok(n6.fulfillmentPct < 100, `Expected N6 demand suppression at 2.5x stress, got ${n6.fulfillmentPct}%`);
  assert.ok(n6.pdaPressurePa > n6.ddaPressurePa, 'PDA pressure should exceed DDA pressure when demand is suppressed');
});

test('worked-out Fire Hydrant Flow Test matches closed-form Darcy-Weisbach solution and NFPA 291 Class AA', async () => {
  // Elevated reservoir (H0 = 60 m) -> 300 m ductile-iron main (D = 0.200 m, eps = 0.00026 m) -> Hydrant H1 (elev 0 m)
  const hydrantModel = {
    schemaVersion: 1,
    water: { densityKgM3: 998.2, kinematicViscosityM2s: 1.004e-6 },
    nodes: [
      { id: 'R1', type: 'reservoir', headM: 60 },
      { id: 'H1', type: 'hydrant', elevationM: 0, demandM3s: 0, fireFlowM3s: 0.06309, hydrantStatus: 'closed' },
    ],
    pipes: [
      { id: 'P1', from: 'R1', to: 'H1', lengthM: 300, diameterM: 0.2, roughnessM: 0.00026, minorLossK: 0 },
    ],
  };
  const minResidualPa = 20 * pascalsPerPsi;
  const report = await analyzeFireFlow(hydrantModel, { minResidualPa, requiredFlowM3s: 0.06309, targetNodeId: 'H1' });
  assert.equal(report.results.length, 1);
  const h1 = report.results[0];
  assert.equal(h1.id, 'H1');
  assert.equal(h1.nfpaClass.code, 'Class AA');
  assert.ok(h1.ratingCurve.length >= 4, 'Single-hydrant test should return NFPA 291 rating curve points');

  // Analytical Darcy-Weisbach verification: Q_avail ≈ 0.1673 m³/s (2,652 gpm) at 20 psi residual
  const staticExpectedPa = 998.2 * gravityMPerS2 * 60;
  assert.ok(Math.abs(h1.baselinePressurePa - staticExpectedPa) < 500, `Static pressure mismatch: ${h1.baselinePressurePa}`);
  assert.ok(Math.abs(h1.availableFlowM3s - 0.1673) < 0.003, `Expected ~0.1673 m³/s, got ${h1.availableFlowM3s}`);

  // Flowing H1 directly at availableFlowM3s in steady-state solveNetwork must yield ~20 psi residual
  hydrantModel.nodes[1].fireFlowM3s = h1.availableFlowM3s;
  hydrantModel.nodes[1].hydrantStatus = 'flowing';
  const flowing = await solveNetwork(hydrantModel);
  const pFlowing = flowing.nodes.find((n) => n.id === 'H1').pressureGaugePa;
  assert.ok(Math.abs(pFlowing - minResidualPa) < 1500, `Expected ~20 psi (${minResidualPa} Pa), got ${pFlowing} Pa`);
});
