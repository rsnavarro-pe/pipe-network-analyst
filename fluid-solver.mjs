import { effectiveMinorLossK } from './fittings.mjs';

const massTolerance = 1e-8;

function pipeRelation(pipe, fluid, gravity) {
  const { diameterM, lengthM, roughnessM } = pipe;
  const minorLossK = effectiveMinorLossK(pipe);
  const { densityKgM3: density, kinematicViscosityM2s: viscosity } = fluid;
  const area = Math.PI * diameterM ** 2 / 4;
  const viscousSlope = 32 * viscosity * lengthM / (1000 * area * diameterM ** 2);
  const dynamicFactor = 1 / (2000 * density * area ** 2);
  const minorFactor = minorLossK * dynamicFactor;
  const frictionFactor = lengthM / (2000 * diameterM * density * area ** 2);
  const laminarLimit = 2300 * density * area * viscosity / diameterM;
  const laminarDrop = laminarLimit * (viscousSlope + effectiveMinorLossK(pipe, { reynolds: 2300 }) * dynamicFactor * laminarLimit);
  function loss(mass) {
    const reynolds = mass * diameterM / (density * area * viscosity);
    const localMinorFactor = effectiveMinorLossK(pipe, { reynolds }) * dynamicFactor;
    const laminar = viscousSlope * mass;
    if (reynolds <= 2300) return laminar + localMinorFactor * mass ** 2;
    const f = 0.25 / Math.log10(roughnessM / (3.7 * diameterM) + 5.74 / reynolds ** 0.9) ** 2;
    const blend = Math.min(1, (reynolds - 2300) / 1700);
    return (1 - blend) * laminar + (blend * f * frictionFactor + localMinorFactor) * mass ** 2;
  }
  const hasReDependentFittings = (pipe.fittings ?? []).some(({ type }) =>
    type.startsWith('hooper-') || type.startsWith('darby-'));
  return {
    atPressure(drop) {
      const target = Math.abs(drop);
      if (!hasReDependentFittings && target <= laminarDrop) {
        const mass = 2 * target / (viscousSlope + Math.sqrt(viscousSlope ** 2 + 4 * minorFactor * target));
        return { mass: Math.sign(drop) * mass, derivative: 1 / (viscousSlope + 2 * minorFactor * mass) };
      }
      let low = hasReDependentFittings ? 0 : laminarLimit;
      let high = Math.max(1, 2 * laminarLimit);
      for (let steps = 0; loss(high) < target && steps < 100; steps += 1) high *= 2;
      if (loss(high) < target) throw new Error(`${pipe.id} flow is outside the numerical range`);
      for (let i = 0; i < 54; i += 1) {
        const middle = (low + high) / 2;
        if (loss(middle) < target) low = middle;
        else high = middle;
      }
      const mass = target === 0 ? 0 : (low + high) / 2;
      const step = Math.max(1e-9, mass * 1e-5);
      const left = Math.max(0, mass - step);
      const slope = (loss(mass + step) - loss(left)) / (mass + step - left);
      return { mass: Math.sign(drop) * mass, derivative: 1 / slope };
    },
    outputs(mass) {
      const flowM3s = mass / density;
      const velocityMs = flowM3s / area;
      const absMass = Math.abs(mass);
      const reynolds = absMass * diameterM / (density * area * viscosity);
      const flowRegime = reynolds === 0 ? 'zero' : reynolds <= 2300 ? 'laminar' : reynolds < 4000 ? 'transitional' : 'turbulent';
      let frictionFactor = 0;
      if (reynolds > 0) {
        const fLam = 64 / reynolds;
        if (reynolds <= 2300) {
          frictionFactor = fLam;
        } else {
          const fTurb = 0.25 / Math.log10(roughnessM / (3.7 * diameterM) + 5.74 / reynolds ** 0.9) ** 2;
          const blend = Math.min(1, (reynolds - 2300) / 1700);
          frictionFactor = (1 - blend) * fLam + blend * fTurb;
        }
      }
      const pressureLossPa = Math.sign(mass) * loss(absMass) * 1000;
      return { flowM3s, velocityMs, reynolds, frictionFactor, flowRegime, pressureLossPa,
        headLossM: pressureLossPa / (density * gravity) };
    },
  };
}

function orificeRelation(orifice, diameterM, density, gravity) {
  const area = Math.PI * diameterM ** 2 / 4;
  const massFactor = orifice.dischargeCoefficient * area * Math.sqrt(2000 * density);
  return {
    atPressure(drop) {
      const magnitude = Math.abs(drop);
      // Use a finite Newton slope at zero while evaluating the exact signed flow.
      return { mass: Math.sign(drop) * massFactor * Math.sqrt(magnitude),
        derivative: massFactor / (2 * Math.sqrt(Math.max(magnitude, 1e-9))) };
    },
    outputs(mass, drop) {
      const pressureDropPa = drop * 1000;
      return { flowM3s: mass / density, pressureDropPa, headLossM: pressureDropPa / (density * gravity) };
    },
  };
}

function pumpRelation(pump, density, gravity) {
  const factor = density * gravity / 1000;
  const powerFields = (flowM3s, headGainM) => {
    const hydraulicPowerW = density * gravity * flowM3s * headGainM;
    return pump.efficiency === undefined
      ? { hydraulicPowerW }
      : { hydraulicPowerW, efficiency: pump.efficiency, shaftPowerW: hydraulicPowerW / pump.efficiency };
  };
  if (Object.hasOwn(pump, 'massFlowKgS')) {
    return { atPressure: () => ({ mass: pump.massFlowKgS, derivative: 0 }),
      outputs: (mass, drop) => {
        const flowM3s = mass / density;
        const headGainM = -drop / factor;
        return { flowM3s, headGainM, ...powerFields(flowM3s, headGainM),
          status: drop > 1e-5 ? 'requires-throttling' : 'operating',
          targetMassFlowKgS: pump.massFlowKgS };
      } };
  }
  const { curve } = pump;
  return {
    atPressure(drop) {
      const head = -drop / factor;
      const index = curve.findIndex((point, i) => i > 0 && point.headM <= head);
      const end = index < 0 ? curve.length - 1 : index;
      const [a, b] = [curve[end - 1], curve[end]];
      const slope = (a.flowM3s - b.flowM3s) / (b.headM - a.headM);
      const flow = a.flowM3s + (a.headM - head) * slope;
      return { mass: flow * density, derivative: slope * density / factor };
    },
    outputs(mass, drop) {
      const flowM3s = mass / density;
      const headGainM = -drop / factor;
      if (mass < -massTolerance) {
        throw new Error(`${pump.id} has no forward operating point. Zoned fixed-speed pumps require forward flow.`);
      }
      return { flowM3s, headGainM, ...powerFields(flowM3s, headGainM),
        status: headGainM < 0 || flowM3s < curve[0].flowM3s - 1e-9 ||
          flowM3s > curve.at(-1).flowM3s + 1e-9 ? 'outside-curve' : 'operating' };
    },
  };
}

function solveLinear(matrix, right) {
  // The fixed-pressure references make this conductance matrix positive definite.
  for (let i = 0; i < right.length; i += 1) {
    const pivot = matrix[i][i];
    if (!(pivot > 0) || !Number.isFinite(pivot)) throw new Error('Fluid-zone pressure equations are singular');
    for (let j = i + 1; j < right.length; j += 1) {
      if (!matrix[j][i]) continue;
      const factor = matrix[j][i] / pivot;
      for (let k = i + 1; k < right.length; k += 1) matrix[j][k] -= factor * matrix[i][k];
      right[j] -= factor * right[i];
    }
  }
  for (let i = right.length - 1; i >= 0; i -= 1) {
    for (let j = i + 1; j < right.length; j += 1) right[i] -= matrix[i][j] * right[j];
    right[i] /= matrix[i][i];
  }
  return right;
}

export function solveZonedNetwork(model, gravity, autoDiameters = new Map()) {
  const zones = new Map((model.fluidZones ?? []).map((zone) => [zone.id, zone]));
  const fluidFor = (item) => zones.get(item.fluidZoneId) ?? model.water;
  const junctions = model.nodes.filter(({ type }) => type === 'junction');
  const indices = new Map(junctions.map(({ id }, i) => [id, i]));
  const nodes = new Map(model.nodes.map((node) => [node.id, node]));
  const elevation = (node) => node.elevationM ?? 0;
  const fixedPressures = new Map();
  for (const node of model.nodes) {
    const factor = fluidFor(node).densityKgM3 * gravity / 1000;
    if (node.type === 'reservoir') fixedPressures.set(node.id, (node.headM - elevation(node)) * factor);
    if (node.type === 'top-up-tank' || node.type === 'pressurized-tank') {
      fixedPressures.set(node.id, node.liquidDepthM * factor + node.surfacePressurePa / 1000);
    }
  }
  const demand = junctions.map((node) => node.demandM3s * fluidFor(node).densityKgM3);
  const pressurePaths = new Map(model.nodes.map(({ id }) => [id, []]));
  const firstPump = model.pipes.length + (model.orifices?.length ?? 0);
  const links = [...model.pipes, ...(model.orifices ?? []), ...(model.pumps ?? [])].map((link, i) => {
    const isPipe = i < model.pipes.length;
    const { id, from, to } = link;
    // The tank connection and a submerged inlet share the same hydrostatic head.
    const fluid = fluidFor(Object.hasOwn(link, 'inletElevationM') ? nodes.get(from) : link);
    const fluidZoneId = fluid.id;
    const staticDrop = fluid.densityKgM3 * gravity * (elevation(nodes.get(to)) - elevation(nodes.get(from))) / 1000;
    if (!Object.hasOwn(link, 'massFlowKgS')) {
      pressurePaths.get(from).push(to);
      pressurePaths.get(to).push(from);
    }
    const relation = isPipe ? pipeRelation(link, fluid, gravity) : i < firstPump
      ? orificeRelation(link, autoDiameters.get(id) ?? link.diameterM, fluid.densityKgM3, gravity)
      : pumpRelation(link, fluid.densityKgM3, gravity);
    return { id, from, to, fluidZoneId, staticDrop, relation };
  });
  const referenced = new Set(fixedPressures.keys());
  for (const id of referenced) for (const neighbor of pressurePaths.get(id)) referenced.add(neighbor);
  for (const { id } of junctions) {
    if (!referenced.has(id)) throw new Error(`${id} needs a pressure reference through pipes, orifices, or curve pumps. A fixed-rate pump specifies flow only.`);
  }
  const pressureAt = (pressures, id) => fixedPressures.get(id) ?? pressures[indices.get(id)];
  const dropAt = (pressures, link) => pressureAt(pressures, link.from) - pressureAt(pressures, link.to) - link.staticDrop;
  function evaluate(pressures, buildMatrix = false) {
    const residual = [...demand];
    const matrix = buildMatrix ? junctions.map(() => new Float64Array(junctions.length)) : null;
    const flows = links.map((link) => {
      const { mass, derivative } = link.relation.atPressure(dropAt(pressures, link));
      const from = indices.get(link.from);
      const to = indices.get(link.to);
      if (from !== undefined) {
        residual[from] += mass;
        if (matrix) matrix[from][from] += derivative;
      }
      if (to !== undefined) {
        residual[to] -= mass;
        if (matrix) matrix[to][to] += derivative;
      }
      if (matrix && from !== undefined && to !== undefined) {
        matrix[from][to] -= derivative;
        matrix[to][from] -= derivative;
      }
      return mass;
    });
    return { residual, matrix, flows, error: residual.reduce((worst, value) => Math.max(worst, Math.abs(value)), 0) };
  }
  const initial = fixedPressures.values().next().value;
  let pressures = junctions.map(() => initial);
  let solution = evaluate(pressures, true);
  let iterations = 0;
  while (solution.error > massTolerance && iterations < 100) {
    const step = solveLinear(solution.matrix, solution.residual.map((value) => -value));
    let accepted = false;
    for (let damping = 1; damping >= 2 ** -32; damping /= 2) {
      const candidate = pressures.map((value, i) => value + damping * step[i]);
      if (evaluate(candidate).error < solution.error) {
        pressures = candidate;
        solution = evaluate(candidate, true);
        accepted = true;
        break;
      }
    }
    if (!accepted) break;
    iterations += 1;
  }
  if (!(solution.error <= massTolerance)) {
    throw new Error(`Fluid-zone solve did not converge (maximum mass residual ${solution.error.toExponential(2)} kg/s)`);
  }
  const netSupply = new Map(model.nodes.map(({ id }) => [id, 0]));
  let maxPressureResidualPa = 0;
  const results = links.map((link, i) => {
    const { id, from, to, fluidZoneId, relation } = link;
    const massFlowKgS = solution.flows[i];
    const drop = dropAt(pressures, link);
    const output = relation.outputs(massFlowKgS, drop);
    if (i >= firstPump) {
      const suctionGaugePa = pressureAt(pressures, from) * 1000;
      const density = fluidFor(link).densityKgM3;
      output.npshAvailableM = (101325 + suctionGaugePa - 2339) / (density * gravity);
    }
    if (i < model.pipes.length) {
      maxPressureResidualPa = Math.max(maxPressureResidualPa, Math.abs(drop * 1000 - output.pressureLossPa));
    }
    netSupply.set(from, netSupply.get(from) + massFlowKgS);
    netSupply.set(to, netSupply.get(to) - massFlowKgS);
    return { id, from, to, ...(fluidZoneId === undefined ? {} : { fluidZoneId }), massFlowKgS, ...output };
  });
  if (!(maxPressureResidualPa <= 0.01)) throw new Error('Fluid-zone solve exceeded the pipe pressure residual limit');
  const nodeResults = model.nodes.map((node) => {
    const { id, type, fluidZoneId } = node;
    const density = fluidFor(node).densityKgM3;
    const pressureGaugePa = pressureAt(pressures, id) * 1000;
    const pressureHeadM = pressureGaugePa / (density * gravity);
    const supply = netSupply.get(id);
    const result = { id, type, ...(fluidZoneId === undefined ? {} : { fluidZoneId }),
      headM: elevation(node) + pressureHeadM, pressureHeadM, pressureGaugePa };
    if (type === 'junction') return { ...result, demandM3s: node.demandM3s,
      massResidualKgS: supply + demand[indices.get(id)] };
    if (type === 'top-up-tank' || type === 'pressurized-tank') {
      return { ...result, makeupFlowM3s: supply / density, makeupMassFlowKgS: supply };
    }
    return { ...result, supplyM3s: supply / density, supplyMassFlowKgS: supply };
  });
  return { solver: 'fluid-zones', nodes: nodeResults, pipes: results.slice(0, model.pipes.length),
    ...(model.orifices?.length ? { orifices: results.slice(model.pipes.length, firstPump) } : {}),
    ...(model.pumps?.length ? { pumps: results.slice(firstPump) } : {}),
    diagnostics: { iterations, maxMassResidualKgS: solution.error, maxPressureResidualPa,
      negativePressureNodes: nodeResults.filter(({ type, pressureGaugePa }) => type === 'junction' && pressureGaugePa < 0)
        .map(({ id }) => id) } };
}
