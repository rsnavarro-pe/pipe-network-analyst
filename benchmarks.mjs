import { readFile } from 'node:fs/promises';
import { gravityMPerS2, solveNetwork } from './solver.mjs';

const mPerFt = 0.3048;
const m3PerFt3 = mPerFt ** 3;
const paPerPsi = 6894.757293168;
const m3sPerGpm = 0.003785411784 / 60;

function check(quantity, actual, expected, tolerance, unit) {
  const difference = actual - expected;
  return { quantity, actual, expected, difference, tolerance, unit,
    pass: Math.abs(difference) <= tolerance };
}

async function benchmark(name, compare) {
  const model = JSON.parse(await readFile(new URL(`./models/${name}.json`, import.meta.url), 'utf8'));
  const result = await solveNetwork(model);
  const { maxMassResidualM3s, maxHeadResidualM, maxMassResidualKgS, maxPressureResidualPa,
    negativePressureNodes } = result.diagnostics;
  const zoned = result.solver === 'fluid-zones';
  const residuals = zoned ? [
    check('Maximum junction mass residual', maxMassResidualKgS, 0, 1e-8, 'kg/s'),
    check('Maximum pipe pressure residual', maxPressureResidualPa, 0, 0.01, 'Pa'),
  ] : [
    check('Maximum nodal continuity residual', maxMassResidualM3s, 0, 1e-7, 'm³/s'),
    check('EPANET maximum link energy residual', maxHeadResidualM, 0, 1e-5, 'm'),
  ];
  const checks = [
    ...await compare(result, model),
    ...residuals,
    check('Negative-pressure junctions', negativePressureNodes.length, 0, 0, 'count'),
  ];
  return { name, ...(zoned ? { solver: result.solver } : { engineVersion: result.engineVersion }),
    pass: checks.every((item) => item.pass), checks };
}

function seriesPipeLoss(model, flow, pipes = model.pipes) {
  if (flow === 0) return 0;
  return pipes.reduce((total, pipe) => {
    const { diameterM, lengthM, roughnessM } = pipe;
    const velocity = 4 * flow / (Math.PI * diameterM ** 2);
    const reynolds = velocity * diameterM / model.water.kinematicViscosityM2s;
    let inverseSqrtFriction = 7;
    for (let i = 0; i < 20; i += 1) {
      inverseSqrtFriction = -2 * Math.log10(roughnessM / (3.7 * diameterM) +
        2.51 * inverseSqrtFriction / reynolds);
    }
    const friction = reynolds < 2300 ? 64 / reynolds : 1 / inverseSqrtFriction ** 2;
    return total + (friction * lengthM / diameterM + (pipe.minorLossK ?? 0)) *
      velocity ** 2 / (2 * gravityMPerS2);
  }, 0);
}

function bisectIncreasing(low, high, residual) {
  if (residual(low) > 0 || residual(high) < 0) throw new Error('Benchmark root is outside the bracket');
  for (let i = 0; i < 40; i += 1) {
    const middle = (low + high) / 2;
    if (residual(middle) < 0) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

function flowForHeadLoss(model, headLossM, pipes) {
  if (headLossM <= 0) return 0;
  return bisectIncreasing(0, 1, (flow) => seriesPipeLoss(model, flow, pipes) - headLossM);
}

const results = await Promise.all([
  benchmark('single-pipe', ({ nodes, pipes }, model) => {
    const [source, outlet] = model.nodes;
    const [pipe] = model.pipes;
    const q = outlet.demandM3s;
    const nu = model.water.kinematicViscosityM2s;
    const velocity = 4 * q / (Math.PI * pipe.diameterM ** 2);
    const reynolds = velocity * pipe.diameterM / nu;
    if (reynolds >= 2000) throw new Error('Single-pipe benchmark requires laminar flow');
    // Hagen–Poiseuille head loss for a straight pipe without minor losses.
    const headLoss = 32 * nu * pipe.lengthM * velocity / (gravityMPerS2 * pipe.diameterM ** 2);
    const outletHead = source.headM - headLoss;
    const gaugePa = (outletHead - outlet.elevationM) * model.water.densityKgM3 * gravityMPerS2;
    return [
      check('Pipe flow', pipes[0].flowM3s, q, 1e-9, 'm³/s'),
      check('Pipe velocity', pipes[0].velocityMs, velocity, 1e-8, 'm/s'),
      check('Pipe head loss', pipes[0].headLossM, headLoss, 2e-6, 'm'),
      check('Outlet hydraulic grade', nodes[1].headM, outletHead, 2e-6, 'm'),
      check('Outlet gauge pressure', nodes[1].pressureGaugePa, gaugePa, 0.02, 'Pa'),
    ];
  }),
  benchmark('three-reservoir', ({ nodes }) => {
    const [high, middle, low, junction] = nodes;
    return [
      check('High reservoir outflow', high.supplyM3s, 0.1023, 0.0004, 'm³/s'),
      check('Middle reservoir outflow', middle.supplyM3s, 0.0200, 0.0004, 'm³/s'),
      check('Low reservoir inflow', -low.supplyM3s, 0.0622, 0.0004, 'm³/s'),
      check('Junction demand', junction.demandM3s, 0.0600, 1e-8, 'm³/s'),
      check('Total supply minus total demand',
        high.supplyM3s + middle.supplyM3s + low.supplyM3s - junction.demandM3s, 0, 1e-7, 'm³/s'),
    ];
  }),
  benchmark('six-pipe-loop', ({ nodes, pipes }) => {
    const publishedFlows = [2.100, 0.824, 0.474, 0.776, 0.276, 0.249];
    const publishedLosses = [23.95, 11.39, 5.98, 15.21, 2.17, 10.94];
    const publishedGrades = [500.0, 476.0, 464.7, 458.7, 460.8, 447.7];
    const publishedPressures = [54.6, 49.7, 47.1, 48.0, 42.4];
    const [, p2, p3, p4, p5] = pipes;
    return [
      ...pipes.map(({ id, flowM3s }, i) =>
        check(`${id} flow`, flowM3s / m3PerFt3, publishedFlows[i], 0.002, 'ft³/s')),
      ...pipes.map(({ id, headLossM }, i) =>
        check(`${id} head loss`, headLossM / mPerFt, publishedLosses[i], 0.20, 'ft')),
      ...nodes.map(({ id, headM }, i) =>
        check(`${id} hydraulic grade`, headM / mPerFt, publishedGrades[i], 0.35, 'ft')),
      ...nodes.slice(1).map(({ id, pressureGaugePa }, i) =>
        check(`${id} gauge pressure`, pressureGaugePa / paPerPsi, publishedPressures[i], 0.25, 'psi')),
      check('Signed head loss around the loop',
        p2.headLossM + p3.headLossM - p5.headLossM - p4.headLossM, 0, 1e-5, 'm'),
    ];
  }),
  benchmark('parallel-pumps', ({ nodes, pipes, pumps }) => {
    const totalFlow = pipes[0].flowM3s;
    return [
      check('Total delivery', totalFlow / m3sPerGpm, 6680, 20, 'US gpm'),
      ...pumps.flatMap(({ id, flowM3s, headGainM, status }) => [
        check(`${id} flow`, flowM3s / m3sPerGpm, 3340, 10, 'US gpm'),
        check(`${id} head added`, headGainM / mPerFt, 159.4, 0.5, 'ft'),
        check(`${id} operating within entered curve`, Number(status === 'operating'), 1, 0, 'flag'),
      ]),
      check('Parallel pumping continuity', pumps[0].flowM3s + pumps[1].flowM3s - totalFlow,
        0, 1e-7, 'm³/s'),
      check('Reservoir energy balance', pumps[0].headGainM - pipes[0].headLossM -
        (nodes[2].headM - nodes[0].headM), 0, 1e-5, 'm'),
    ];
  }),
  benchmark('prv-case-42', ({ nodes, pipes, pumps, prvs: [valve] }) => {
    const publishedFlows = [0.1125, 0.0018, 0.1175, 0.0792, 0.0343, 0.0657, 0.0633, 0.1967, 0.0343];
    return [
      check('N8 downstream hydraulic grade', nodes.find(({ id }) => id === 'N8').headM, 149, 1e-5, 'm'),
      check('Valve regulating', Number(valve.status === 'regulating'), 1, 0, 'flag'),
      check('Valve flow', valve.flowM3s, 0.0343, 0.0015, 'm³/s'),
      check('Downstream pressure minus set point', valve.downstreamPressurePa - valve.setPressurePa, 0, 0.1, 'Pa'),
      ...pipes.map(({ id, flowM3s }, index) =>
        // Q2 is near zero and the printed sign conflicts with the junction balance.
        check(`${id} ${index === 1 ? 'flow magnitude' : 'flow'}`,
          index === 1 ? Math.abs(flowM3s) : flowM3s, publishedFlows[index], 0.0015, 'm³/s')),
      ...pumps.map(({ id, headGainM }, index) =>
        check(`${id} head added`, headGainM, [6.18, 3.58][index], 0.10, 'm')),
    ];
  }),
  benchmark('bpv-case-44', ({ nodes, pipes, pumps: [pump], bpvs: [valve] }) => {
    const publishedFlows = [0.102, 0.004, 0.091, 0.006, 0.009, 0.015, 0.035, 0.065, 0.014, 0.006];
    const publishedPressures = { N2: 580.7, N4: 539.2, N5: 579.0, N6: 695.6, N7: 555.3, N9: 683.8 };
    return [
      check('N10 upstream hydraulic grade', nodes.find(({ id }) => id === valve.from).headM, 195, 0.001, 'm'),
      check('Upstream gauge pressure', valve.upstreamPressurePa / 1000, 1225.83, 0.001, 'kPa'),
      check('Valve regulating', Number(valve.status === 'regulating'), 1, 0, 'flag'),
      check('Valve flow', valve.flowM3s, 0.006, 0.0005, 'm³/s'),
      ...pipes.map(({ id, flowM3s }, index) =>
        check(`${id} flow`, flowM3s, publishedFlows[index], 0.0005, 'm³/s')),
      ...nodes.filter(({ id }) => Object.hasOwn(publishedPressures, id)).map(({ id, pressureGaugePa }) =>
        check(`${id} gauge pressure`, pressureGaugePa / 1000, publishedPressures[id], 1, 'kPa')),
      check('Pump head added', pump.headGainM, 34.88, 0.02, 'm'),
    ];
  }),
  benchmark('fcv-common-10', async ({ fcvs: [valve] }, model) => {
    const availableHeadM = 10 * mPerFt;
    const requiredLossM = availableHeadM - seriesPipeLoss(model, 200 * m3sPerGpm);
    const infeasible = structuredClone(model);
    infeasible.fcvs[0].setFlowM3s = 1200 * m3sPerGpm;
    const { fcvs: [unmet] } = await solveNetwork(infeasible);
    return [
      check('Reference valve target reached', valve.flowM3s / m3sPerGpm, 200, 0.01, 'US gpm'),
      check('Valve regulating', Number(valve.status === 'regulating'), 1, 0, 'flag'),
      check('Valve drop versus 10 ft minus Colebrook pipe losses', valve.headDropM, requiredLossM, 0.005, 'm'),
      check('High target flagged as unmet', Number(unmet.status === 'target-unmet'), 1, 0, 'flag'),
      check('High target actual below 1,200 US gpm', Number(unmet.flowM3s < unmet.setFlowM3s), 1, 0, 'flag'),
      check('High target flow versus natural head balance',
        seriesPipeLoss(model, unmet.flowM3s), availableHeadM, 0.04, 'm'),
    ];
  }),
  benchmark('closed-loop-common-13', async ({ nodes, pipes, pumps: [pump] }, model) => {
    const pressureFactor = model.water.densityKgM3 * gravityMPerS2;
    const suctionHeadM = 12 * mPerFt;
    const tank = nodes.find(({ id }) => id === 'N20');
    const suction = nodes.find(({ id }) => id === 'N14');
    const discharge = nodes.find(({ id }) => id === 'PumpOut');
    const tankLines = pipes.filter(({ id }) => ['P23', 'P24'].includes(id));

    // The fixture's operating point is in the 200–300 US gpm linear pump-curve segment.
    // Balance the parallel paths first, then balance pump head and complete circuit losses.
    const loss = (flow, ...ids) =>
      flow === 0 ? 0 : seriesPipeLoss(model, flow, model.pipes.filter(({ id }) => ids.includes(id)));
    const branchFlow = (total) => bisectIncreasing(0, total,
      (flow) => loss(flow, 'P17') - loss(total - flow, 'P20', 'P21', 'P22'));
    const pumpHead = (flow) => (20 - 12 * (flow / m3sPerGpm - 200) / 100) * mPerFt;
    const expectedFlow = bisectIncreasing(200 * m3sPerGpm, 300 * m3sPerGpm,
      (flow) => loss(flow, 'P16', 'P18', 'P19') + loss(branchFlow(flow), 'P17') - pumpHead(flow));

    const shiftedModel = structuredClone(model);
    const shiftedTank = shiftedModel.nodes.find(({ id }) => id === 'N20');
    // Adding 3 ft of liquid and 5 ft of surface pressure head raises all junction heads by 8 ft.
    shiftedTank.liquidDepthM += 3 * mPerFt;
    shiftedTank.surfacePressurePa += 5 * mPerFt * pressureFactor;
    const shifted = await solveNetwork(shiftedModel);
    const shiftedLinks = [...shifted.pipes, ...shifted.pumps];
    return [
      check('Tank connection pressure from 2 ft of water', tank.pressureGaugePa,
        2 * mPerFt * pressureFactor, 0.01, 'Pa'),
      check('Pump suction pressure from 12 ft of water', suction.pressureGaugePa,
        suctionHeadM * pressureFactor, 0.01, 'Pa'),
      check('Tank net make-up flow', tank.makeupFlowM3s, 0, 1e-8, 'm³/s'),
      ...tankLines.map(({ id, flowM3s }) => check(`${id} pressure-reference branch flow`, flowM3s, 0, 1e-8, 'm³/s')),
      check('Pump operating on entered curve', Number(pump.status === 'operating'), 1, 0, 'flag'),
      check('Pump flow versus independent Colebrook balance', pump.flowM3s / m3sPerGpm,
        expectedFlow / m3sPerGpm, 1, 'US gpm'),
      check('P17 flow versus independent Colebrook balance',
        pipes.find(({ id }) => id === 'P17').flowM3s / m3sPerGpm,
        branchFlow(expectedFlow) / m3sPerGpm, 1, 'US gpm'),
      check('Pump discharge head versus independent Colebrook balance', discharge.headM,
        suctionHeadM + pumpHead(expectedFlow), 0.03, 'm'),
      check('Maximum change in link flow after raising tank head',
        Math.max(...[...pipes, pump].map(({ flowM3s }, i) =>
          Math.abs(flowM3s - shiftedLinks[i].flowM3s))), 0, 1e-8, 'm³/s'),
      check('Maximum error in 8 ft pressure-head shift',
        Math.max(...nodes.map(({ pressureHeadM }, i) =>
          Math.abs(shifted.nodes[i].pressureHeadM - pressureHeadM - 8 * mPerFt))), 0, 1e-5, 'm'),
    ];
  }),
  benchmark('fluid-zones-common-14', async ({ nodes, pipes, pumps }, model) => {
    const pressure = (id) => nodes.find((node) => node.id === id).pressureGaugePa;
    const [oil1, oil2, mixture] = model.fluidZones;
    const flow = 2 / mixture.densityKgM3;
    const bore = 0.05;
    const velocity = flow / (Math.PI * bore ** 2 / 4);
    // Hagen–Poiseuille plus the assumed mixer loss and the receiving-tank liquid column.
    const backPressure = 11 * mixture.densityKgM3 * gravityMPerS2;
    const mixtureFriction = 128 * mixture.kinematicViscosityM2s * 2 * 21 / (Math.PI * bore ** 4);
    const mixerLoss = 28 * mixture.densityKgM3 * velocity ** 2 / 2;
    const expectedMixer = backPressure + mixtureFriction + mixerLoss;
    const changed = structuredClone(model);
    changed.fluidZones[2].kinematicViscosityM2s *= 2;
    const highViscosity = await solveNetwork(changed);
    return [
      ...pipes.map(({ id, massFlowKgS }, index) => check(`${id} mass flow`, massFlowKgS,
        index < 4 ? 1.3 : index < 7 ? 0.7 : 2, 1e-8, 'kg/s')),
      check('Oil 1 volume flow', pumps[0].flowM3s * 1000, 1300 / oil1.densityKgM3, 1e-8, 'L/s'),
      check('Oil 2 volume flow', pumps[1].flowM3s * 1000, 700 / oil2.densityKgM3, 1e-8, 'L/s'),
      check('Mixture volume flow', pipes[7].flowM3s * 1000, flow * 1000, 1e-8, 'L/s'),
      check('Mixer upstream gauge pressure versus independent calculation', pressure('N5'), expectedMixer, 0.01, 'Pa'),
      check('Increase in mixer pressure after doubling mixture viscosity',
        highViscosity.nodes.find(({ id }) => id === 'N5').pressureGaugePa - pressure('N5'), mixtureFriction, 0.01, 'Pa'),
      check('Mixture mass flow after doubling viscosity', highViscosity.pipes[7].massFlowKgS, 2, 1e-8, 'kg/s'),
    ];
  }),
  benchmark('submerged-pump-common-15', async ({ nodes, pumps: [pump] }, model) => {
    const pressureFactor = model.water.densityKgM3 * gravityMPerS2;
    const referenceFlow = 20 / 3600;
    const referenceHead = 4.86;
    const referenceSurfaceM = 3.03;
    const outletHeadM = 3.7;
    const dischargeElevationM = 1;
    const fixedFlow = structuredClone(model);
    fixedFlow.nodes[4] = { id: 'N4', type: 'junction', elevationM: 3.7, demandM3s: referenceFlow };
    const imposed = await solveNetwork(fixedFlow);
    const requiredHead = outletHeadM - referenceSurfaceM +
      imposed.pipes.reduce((total, pipe) => total + pipe.headLossM, 0);

    const lowered = structuredClone(model);
    lowered.nodes[0].liquidDepthM -= 0.8;
    const { pumps: [lowPump] } = await solveNetwork(lowered);
    const lowerSurfaceM = referenceSurfaceM - 0.8;
    // This operating point lies between the 10 and 20 m³/h points of the example curve.
    const lowCurveHead = (flow) => 7 - (7 - 4.86) * (flow * 3600 - 10) / 10;
    const expectedLowFlow = bisectIncreasing(10 / 3600, referenceFlow,
      (flow) => outletHeadM - lowerSurfaceM + seriesPipeLoss(lowered, flow) - lowCurveHead(flow));
    return [
      check('Required head at published 20 m³/h from solved pipe losses', requiredHead, referenceHead, 0.03, 'm'),
      check('Curve operating flow', pump.flowM3s * 3600, 20, 0.05, 'm³/h'),
      check('Curve operating head', pump.headGainM, referenceHead, 0.03, 'm'),
      check('Pump operating within curve', Number(pump.status === 'operating'), 1, 0, 'flag'),
      check('Submergence', pump.submergenceM, 2.03, 1e-8, 'm'),
      check('Inlet gauge pressure versus tank liquid column', pump.inletPressurePa, 2.03 * pressureFactor, 0.01, 'Pa'),
      check('Discharge gauge pressure versus published head plus tank column', pump.dischargePressurePa,
        (2.03 + referenceHead) * pressureFactor, 50, 'Pa'),
      check('Atmospheric outlet hydraulic grade', nodes.find(({ id }) => id === 'N4').headM, outletHeadM, 1e-8, 'm'),
      check('Lower-level flow versus independent Colebrook balance', lowPump.flowM3s * 3600,
        expectedLowFlow * 3600, 0.1, 'm³/h'),
      check('Lower-level discharge pressure versus independent Colebrook balance', lowPump.dischargePressurePa,
        (lowerSurfaceM + lowCurveHead(expectedLowFlow) - dischargeElevationM) * pressureFactor, 250, 'Pa'),
    ];
  }),
  benchmark('vertical-pump-common-16', async ({ nodes, pipes, pumps: [pump] }, model) => {
    const pressureFactor = model.water.densityKgM3 * gravityMPerS2;
    const column = model.pumps[0].column;
    const bowlHead = (flow) => 28 - (flow * 3600 - 40) * 16 / 20;
    const independentFlow = bisectIncreasing(40 / 3600, 60 / 3600,
      (flow) => 25 + seriesPipeLoss(model, flow, [column, ...model.pipes]) - bowlHead(flow));
    const independentColumnLoss = seriesPipeLoss(model, independentFlow, [column]);
    const edited = structuredClone(model);
    edited.pumps[0].inletElevationM -= 1;
    edited.nodes.find(({ id }) => id === 'N6').elevationM += 2;
    const { pumps: [offsetPump] } = await solveNetwork(edited);
    return [
      check('N5 submergence from diagram', pump.submergenceM, 3, 1e-8, 'm'),
      check('N6 static lift from diagram', pump.staticLiftM, 5, 1e-8, 'm'),
      check('N6 head equals bowl head minus lift and column loss',
        pump.dischargePressurePa / pressureFactor, pump.headGainM - 5 - pump.columnHeadLossM, 1e-5, 'm'),
      check('N6 discharge pressure versus independent system balance', pump.dischargePressurePa,
        (bowlHead(independentFlow) - 5 - independentColumnLoss) * pressureFactor, 150, 'Pa'),
      check('Operating flow versus independent system balance', pump.flowM3s * 3600,
        independentFlow * 3600, 0.05, 'm³/h'),
      check('Column loss versus independent Colebrook calculation',
        pump.columnHeadLossM, independentColumnLoss, 0.005, 'm'),
      check('Public pump endpoint matches N6 discharge', Number(pump.to === 'N6'), 1, 0, 'flag'),
      check('All displayed pipe flows match pump flow', Math.max(...pipes.map(({ flowM3s }) =>
        Math.abs(flowM3s - pump.flowM3s))), 0, 1e-7, 'm³/s'),
      check('N6 gauge pressure is the pump discharge pressure',
        nodes.find(({ id }) => id === 'N6').pressureGaugePa, pump.dischargePressurePa, 0, 'Pa'),
      check('Gauge pressure rise from lowering the inlet by 1 m',
        offsetPump.inletPressurePa - pump.inletPressurePa, pressureFactor, 0.01, 'Pa'),
      check('Gauge pressure drop from raising the discharge by 2 m',
        pump.dischargePressurePa - offsetPump.dischargePressurePa, 2 * pressureFactor, 0.01, 'Pa'),
      check('Operating flow change from moving ports with fixed geometry and boundary heads',
        offsetPump.flowM3s - pump.flowM3s, 0, 1e-8, 'm³/s'),
    ];
  }),
  benchmark('orifices-common-17', async ({ nodes, pipes, orifices }, model) => {
    const flow = 79.25 * m3sPerGpm;
    const density = model.water.densityKgM3;
    const pressureFactor = density * gravityMPerS2;
    const area = Math.PI * (2 * 0.0254) ** 2 / 4;
    // Same-bore loss coefficients from the reference guide with the documented
    // profile assumptions. These use velocity in the 2-inch opening.
    const profileLossK = { Sharp: 1.9180440722039303, Round: 0.57703125,
      Bevel: 1.523920273354169, Thick: 1.4065055225711889 };
    const pressureDrop = (q, id) => density / 2 * profileLossK[id] * (q / area) ** 2;
    const sharp = orifices.find(({ id }) => id === 'Sharp');
    const sharpPipes = pipes.filter(({ id }) => id === 'P1' || id === 'P2');
    const pressureDriven = structuredClone(model);
    const sharpPipeInputs = pressureDriven.pipes.slice(0, 2);
    const availableHead = seriesPipeLoss(pressureDriven, flow, sharpPipeInputs) + pressureDrop(flow, 'Sharp') / pressureFactor;
    pressureDriven.nodes[0] = { id: 'N3', type: 'reservoir', headM: availableHead };
    const natural = await solveNetwork(pressureDriven);
    const naturalSharp = natural.orifices.find(({ id }) => id === 'Sharp');
    return [
      ...orifices.flatMap(({ id, flowM3s, pressureDropPa }) => [
        check(`${id} flow from the reference schematic`, flowM3s / m3sPerGpm, 79.25, 0.01, 'US gpm'),
        check(`${id} pressure drop versus reference-guide correlation`, pressureDropPa, pressureDrop(flow, id), 8, 'Pa'),
      ]),
      check('Sharp branch total loss includes both pipe lengths and the orifice',
        nodes.find(({ id }) => id === 'N3').headM,
        sharpPipes.reduce((sum, pipe) => sum + pipe.headLossM, sharp.headLossM), 1e-5, 'm'),
      check('Pressure-driven sharp branch flow versus independent balance',
        naturalSharp.flowM3s / m3sPerGpm, 79.25, 0.25, 'US gpm'),
    ];
  }),
  benchmark('orifices-auto-common-18', ({ orifices }, model) => {
    const density = model.water.densityKgM3;
    const flow = 79.25 * m3sPerGpm;
    const inletPsi = [5.7639, 3.9380, 4.8629, 5.7224];
    const targetPipeLossPa = seriesPipeLoss(model, flow, model.pipes.slice(0, 2)) * density * gravityMPerS2;
    return orifices.flatMap(({ id, requiredDiameterM, flowM3s, pressureDropPa }, index) => {
      const dropPa = inletPsi[index] * paPerPsi - targetPipeLossPa;
      const { dischargeCoefficient } = model.orifices[index];
      // Back-solve flow from an independently calculated pressure budget and the reported opening.
      const area = Math.PI * (requiredDiameterM / 2) ** 2;
      const handFlow = dischargeCoefficient * area * Math.sqrt(2 * dropPa / density);
      return [
        check(`${id} inlet pressure from diagram`,
          model.nodes[index * 4].headM * density * gravityMPerS2 / paPerPsi, inletPsi[index], 1e-8, 'psi'),
        check(`${id} sizing flow from independent pressure budget`, handFlow / m3sPerGpm, 79.25, 0.001, 'US gpm'),
        check(`${id} pressure-driven network flow`, flowM3s / m3sPerGpm, 79.25, 0.05, 'US gpm'),
        check(`${id} solved local pressure drop`, pressureDropPa, dropPa, 8, 'Pa'),
      ];
    });
  }),
  benchmark('tank-fixed-demand-general-02', ({ nodes, pipes }, model) => {
    const demand = 870 * 0.00454609 / 60;
    const expectedLoss = seriesPipeLoss(model, demand);
    return [
      check('Pipe flow at the specified UK gallon demand', pipes[0].flowM3s, demand, 1e-8, 'm³/s'),
      check('Pipe head loss versus Colebrook', pipes[0].headLossM, expectedLoss, 0.06, 'm'),
      check('N2 gauge pressure versus the available head minus pipe loss', nodes[1].pressureGaugePa,
        (6.5 - expectedLoss) * model.water.densityKgM3 * gravityMPerS2, 600, 'Pa'),
    ];
  }),
  benchmark('gravity-outlets-general-03', ({ nodes, pipes }, model) => {
    const [p1, p2, p3, p4, p5, p6, p7, p8] = model.pipes;
    const sourceHead = 14 * mPerFt;
    const outletHead = 3.5 * mPerFt + 2.3 * paPerPsi / (998 * gravityMPerS2);
    const flow = (head, path) => flowForHeadLoss(model, head, path);
    // Balance the downstream tee first for each trial head at the upstream tee.
    const n6Head = (headAtN3) => bisectIncreasing(outletHead, headAtN3, (head) =>
      flow(head - outletHead, [p6]) + flow(head - outletHead, [p7, p8]) - flow(headAtN3 - head, [p5]));
    const headAtN3 = bisectIncreasing(outletHead, sourceHead, (head) =>
      flow(head - outletHead, [p3, p4]) + flow(head - n6Head(head), [p5]) - flow(sourceHead - head, [p1, p2]));
    const headAtN6 = n6Head(headAtN3);
    return [
      check('Tank flow versus independent branch balance', pipes[0].flowM3s, flow(sourceHead - headAtN3, [p1, p2]), 0.00005, 'm³/s'),
      check('N5 outlet flow versus independent branch balance', pipes[3].flowM3s, flow(headAtN3 - outletHead, [p3, p4]), 0.00005, 'm³/s'),
      check('N7 outlet flow versus independent branch balance', pipes[5].flowM3s, flow(headAtN6 - outletHead, [p6]), 0.00005, 'm³/s'),
      check('N9 outlet flow versus independent branch balance', pipes[7].flowM3s, flow(headAtN6 - outletHead, [p7, p8]), 0.00005, 'm³/s'),
      ...['N5', 'N7', 'N9'].map((id) => {
        const { headM } = nodes.find((node) => node.id === id);
        const { elevationM } = model.nodes.find((node) => node.id === id);
        const pressurePsi = (headM - elevationM) * model.water.densityKgM3 * gravityMPerS2 / paPerPsi;
        return check(`${id} outlet gauge pressure from its boundary head`, pressurePsi, 2.3, 1e-6, 'psi');
      }),
    ];
  }),
  benchmark('pipe-replacement-general-11', ({ pipes }, model) => {
    const [p1, p2, p3, p4, p5, ...pvc] = model.pipes;
    const flow = (head, path) => flowForHeadLoss(model, head, path);
    const steelTeeHead = bisectIncreasing(20, 30, (head) =>
      flow(head - 20, [p2, p3]) + flow(head - 20, [p4, p5]) - flow(30 - head, [p1]));
    const expectedSteel = flow(30 - steelTeeHead, [p1]);
    const expectedPvc = flow(10, pvc);
    const steel = pipes[0].flowM3s;
    const replacement = pipes[5].flowM3s;
    const increase = (baseline, alternative) => 100 * (alternative / baseline - 1);
    return [
      check('Existing steel capacity versus Colebrook', steel, expectedSteel, 0.0008, 'm³/s'),
      check('Replacement PVC capacity versus Colebrook', replacement, expectedPvc, 0.0008, 'm³/s'),
      check('Capacity gain versus independent calculation', increase(steel, replacement),
        increase(expectedSteel, expectedPvc), 0.8, 'percentage points'),
      check('Capacity gain versus the approximate reference value', increase(steel, replacement), 12, 2, 'percentage points'),
    ];
  }),
  benchmark('iso-05-water-distribution', async ({ nodes, pumps }, model) => {
    const pressure = (result, id) => result.nodes.find((node) => node.id === id).pressureGaugePa;
    const exercise = structuredClone(model);
    exercise.nodes.find(({ id }) => id === 'N3').demandM3s = 700 * m3sPerGpm;
    const whatIf = await solveNetwork(exercise);
    const withdrawal = nodes.reduce((sum, node) => sum + (node.demandM3s ?? 0), 0);
    const referencePumpFlows = [0.285704, 0.210064, 0.185768, 0.142506];
    return [
      check('Total withdrawal from the 26 reference outlets', withdrawal, 1.209229, 0.000001, 'm³/s'),
      ...pumps.map(({ id, flowM3s }, index) =>
        check(`${id} operating flow versus the saved reference`, flowM3s, referencePumpFlows[index], 0.0005, 'm³/s')),
      check('N3 gauge pressure versus the saved reference', pressure({ nodes }, 'N3'), 380419, 600, 'Pa'),
      check('N32 gauge pressure versus the saved reference', pressure({ nodes }, 'N32'), 589470, 600, 'Pa'),
      check('N3 pressure decrease after raising demand', pressure({ nodes }, 'N3') - pressure(whatIf, 'N3'),
        5000, 200, 'Pa'),
    ];
  }),
  benchmark('iso-07-fire-protection', async (result, model) => {
    const flow = (solved, id) => solved.pipes.find((pipe) => pipe.id === id).flowM3s / m3sPerGpm;
    const pressure = (id) => result.nodes.find((node) => node.id === id).pressureGaugePa;
    const exercise = structuredClone(model);
    exercise.prvs.find(({ id }) => id === 'PRV27').setPressurePa = 6.5 * paPerPsi;
    const whatIf = await solveNetwork(exercise);
    const reliefExercise = structuredClone(model);
    const relief = reliefExercise.nodes.find(({ id }) => id === 'N50');
    relief.headM = relief.elevationM + 16.5 * paPerPsi / (model.water.densityKgM3 * gravityMPerS2);
    const openedRelief = await solveNetwork(reliefExercise);
    const sprinklers = result.nodes.filter(({ type }) => type === 'fire-sprinkler');
    return [
      check('Dedicated fire sprinkler outlets', sprinklers.length, 36, 0, 'count'),
      check('Pressurized tank connection pressure', pressure('N43'),
        15 * paPerPsi + model.water.densityKgM3 * gravityMPerS2 * 0.9144, 0.01, 'Pa'),
      check('N75 nozzle discharge equals its branch flow',
        sprinklers.find(({ id }) => id === 'N75').dischargeM3s / m3sPerGpm, flow(result, 'P75'), 1e-6, 'US gpm'),
      check('Production sprinkler P6 flow versus the saved reference', flow(result, 'P6'),
        0.000945859 / m3sPerGpm, 0.1, 'US gpm'),
      check('Office sprinkler P75 flow versus the saved reference', flow(result, 'P75'),
        0.000590555 / m3sPerGpm, 0.1, 'US gpm'),
      check('N46 gauge pressure versus the saved reference', pressure('N46'), 162255, 200, 'Pa'),
      check('N71 gauge pressure versus the saved reference', pressure('N71'), 41187, 200, 'Pa'),
      check('Pressure-reducing valves regulating', result.prvs.filter(({ status }) => status === 'regulating').length,
        3, 0, 'count'),
      check('Relief flow at the reference setting', flow(result, 'P44'), 0, 1e-5, 'US gpm'),
      check('Relief flows outward when its threshold is lowered to 16.5 psi', Number(flow(openedRelief, 'P44') > 0),
        1, 0, 'true'),
      check('Office sprinkler P75 flow increase when PRV27 is set to 6.50 psi',
        flow(whatIf, 'P75') - flow(result, 'P75'), 0.56, 0.05, 'US gpm'),
      check('Production sprinkler P6 flow change when PRV27 is adjusted',
        flow(whatIf, 'P6') - flow(result, 'P6'), 0, 0.001, 'US gpm'),
    ];
  }),
  benchmark('iso-08-water-mist', ({ nodes, pumps }) => {
    const sprinklers = nodes.filter(({ type }) => type === 'fire-sprinkler');
    const discharge = sprinklers.reduce((sum, nozzle) => sum + nozzle.dischargeM3s, 0) * 60000;
    return [
      check('Water mist nozzle count', sprinklers.length, 36, 0, 'count'),
      check('Total discharge versus the saved reference', discharge, 190.303, 0.5, 'L/min'),
      check('Nozzle N8 discharge versus the saved reference',
        sprinklers.find(({ id }) => id === 'N8').dischargeM3s * 60000, 5.32652, 0.03, 'L/min'),
      check('N73 riser outlet pressure versus the saved reference',
        nodes.find(({ id }) => id === 'N73').pressureGaugePa, 6977577, 500, 'Pa'),
      check('Pump flow accounts for total nozzle discharge', pumps[0].flowM3s * 60000, discharge, 0.001, 'L/min'),
    ];
  }),
]);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(results, null, 2));
} else {
  for (const { name, engineVersion, solver, pass, checks } of results) {
    console.log(`\n${pass ? 'PASS' : 'FAIL'} ${name} (${solver ?? `EPANET ${engineVersion}`})`);
    console.table(checks.map(({ quantity, actual, expected, tolerance, unit, pass: passed }) => ({
      quantity, actual: Number(actual.toPrecision(7)), expected, tolerance, unit, pass: passed,
    })));
  }
}
if (results.some(({ pass }) => !pass)) process.exitCode = 1;
