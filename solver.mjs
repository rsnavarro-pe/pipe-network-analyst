import { readFile } from 'node:fs/promises';
import { AnalysisStatistic, LinkProperty, LinkStatusType, NodeProperty, Project, PumpStateType } from 'epanet-js';
import { EpanetEngine } from 'epanet-js/engines/v2.2';
import { Workspace } from 'epanet-js/slim';
import { solveZonedNetwork } from './fluid-solver.mjs';
import { effectiveMinorLossK, validatePipeFittings } from './fittings.mjs';
import { isAutoSizedOrifice, sizeOrificeDiameter } from './orifice-sizing.mjs';

export const gravityMPerS2 = 9.80665;
const convergence = {
  massResidualM3s: 1e-7,
  headResidualM: 1e-5,
  relativeFlowChange: 1e-5,
  maxIterations: 200,
};
// Internal EPANET 2.2 link status codes returned by the toolkit for non-pump links.
const valveStatuses = new Map([
  [2, 'closed'], [3, 'fully-open'], [4, 'regulating'], [6, 'target-unmet'], [7, 'cannot-regulate'],
]);

function checkId(id, used, label) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,31}$/.test(id)) {
    throw new Error(`Invalid ${label} ID: ${id}`);
  }
  const key = id.toUpperCase();
  if (used.has(key)) throw new Error(`Duplicate ${label} ID: ${id}`);
  used.add(key);
}

function checkNumber(value, label, minimum = -Infinity, maximum = Infinity) {
  if (!Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error(`${label} must be a finite number in [${minimum}, ${maximum}]`);
  }
}

function checkFields(record, allowed, label) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error(`Expected ${label} object`);
  }
  const unsupported = Object.keys(record).find((field) => !allowed.includes(field));
  if (unsupported !== undefined) throw new Error(`Unsupported ${label} field: ${unsupported}`);
}

function tankHeadM({ elevationM, liquidDepthM, surfacePressurePa }, densityKgM3) {
  return elevationM + liquidDepthM + surfacePressurePa / (densityKgM3 * gravityMPerS2);
}

function toInp(model, zoned) {
  if (model?.schemaVersion !== 1 || !Array.isArray(model.nodes) ||
      !Array.isArray(model.pipes) || (model.pumps !== undefined && !Array.isArray(model.pumps)) ||
      (model.prvs !== undefined && !Array.isArray(model.prvs)) ||
      (model.bpvs !== undefined && !Array.isArray(model.bpvs)) ||
      (model.fcvs !== undefined && !Array.isArray(model.fcvs)) ||
      (model.orifices !== undefined && !Array.isArray(model.orifices)) ||
      ![model.pipes, model.pumps, model.prvs, model.bpvs, model.fcvs, model.orifices].some((links) => links?.length)) {
    throw new Error('Expected a version 1 model with nodes and at least one pipe, pump, valve, or orifice');
  }

  checkFields(model, ['schemaVersion', 'water', 'nodes', 'pipes', 'pumps', 'prvs', 'bpvs', 'fcvs', 'orifices', 'fluidZones'], 'model');
  checkFields(model.water, ['densityKgM3', 'kinematicViscosityM2s'], 'water');
  const { densityKgM3, kinematicViscosityM2s } = model.water ?? {};
  // EPANET treats an INP viscosity above 0.001 as a relative multiplier.
  checkNumber(kinematicViscosityM2s, 'Water kinematic viscosity (m²/s)', 1e-10, 1e-3);
  checkNumber(densityKgM3, 'Water density (kg/m³)', 1);
  if (model.fluidZones !== undefined && !Array.isArray(model.fluidZones)) {
    throw new Error('Fluid zones must be an array');
  }
  const zoneIds = new Set();
  const zoneDensities = new Map();
  const normalizedZoneIds = new Set();
  for (const zone of model.fluidZones ?? []) {
    checkFields(zone, ['id', 'name', 'densityKgM3', 'kinematicViscosityM2s'], 'fluid zone');
    checkId(zone.id, normalizedZoneIds, 'fluid zone');
    if (typeof zone.name !== 'string' || !zone.name.trim() || zone.name.length > 80) {
      throw new Error(`${zone.id} needs a fluid zone name of 1 to 80 characters`);
    }
    checkNumber(zone.densityKgM3, `${zone.id} fluid density (kg/m³)`, 1);
    checkNumber(zone.kinematicViscosityM2s, `${zone.id} kinematic viscosity (m²/s)`, Number.MIN_VALUE);
    zoneIds.add(zone.id);
    zoneDensities.set(zone.id, zone.densityKgM3);
  }
  function checkZone(item) {
    if (item.fluidZoneId !== undefined && !zoneIds.has(item.fluidZoneId)) {
      throw new Error(`${item.id} references an unknown fluid zone`);
    }
  }
  if (zoned && [model.prvs, model.bpvs, model.fcvs].some((valves) => valves?.length)) {
    throw new Error('Fluid-zone solves support pipes, pumps, and orifices. Remove control valves or clear fluid zone assignments to solve.');
  }

  const junctions = [];
  const reservoirs = [];
  const sprinklers = [];
  const nodesById = new Map();
  const nodeIds = new Set();
  const neighbors = new Map();
  const reachable = new Set();
  for (const node of model.nodes) {
    checkId(node?.id, nodeIds, 'node');
    checkZone(node);
    nodesById.set(node.id, node);
    neighbors.set(node.id, []);
    if (node.type === 'reservoir') {
      checkFields(node, ['id', 'type', 'headM', 'elevationM', 'fluidZoneId'], 'reservoir');
      checkNumber(node.headM, `${node.id} fixed head`);
      if (node.elevationM !== undefined) checkNumber(node.elevationM, `${node.id} connection elevation`);
      reservoirs.push(`${node.id} ${node.headM}`);
      reachable.add(node.id);
    } else if (node.type === 'top-up-tank' || node.type === 'pressurized-tank') {
      checkFields(node, ['id', 'type', 'elevationM', 'liquidDepthM', 'surfacePressurePa', 'fluidZoneId'], 'tank');
      checkNumber(node.elevationM, `${node.id} tank connection elevation`);
      checkNumber(node.liquidDepthM, `${node.id} liquid depth`, 0);
      checkNumber(node.surfacePressurePa, `${node.id} surface gauge pressure`,
        node.type === 'pressurized-tank' ? 0 : -Infinity);
      const headM = tankHeadM(node, densityKgM3);
      checkNumber(headM, `${node.id} fixed head`);
      reservoirs.push(`${node.id} ${headM}`);
      reachable.add(node.id);
    } else if (node.type === 'junction') {
      checkFields(node, ['id', 'type', 'elevationM', 'demandM3s', 'fluidZoneId'], 'junction');
      checkNumber(node.elevationM, `${node.id} elevation`);
      checkNumber(node.demandM3s, `${node.id} demand`);
      junctions.push(`${node.id} ${node.elevationM} ${node.demandM3s * 1000}`);
    } else if (node.type === 'hydrant') {
      checkFields(node, ['id', 'type', 'elevationM', 'demandM3s', 'fireFlowM3s', 'hydrantStatus', 'fluidZoneId'], 'hydrant');
      checkNumber(node.elevationM, `${node.id} elevation`);
      checkNumber(node.demandM3s, `${node.id} normal demand`);
      checkNumber(node.fireFlowM3s ?? 0, `${node.id} fire flow`, 0);
      const effDemand = node.demandM3s + (node.hydrantStatus === 'flowing' ? (node.fireFlowM3s ?? 0) : 0);
      junctions.push(`${node.id} ${node.elevationM} ${effDemand * 1000}`);
    } else if (node.type === 'fire-sprinkler') {
      checkFields(node, ['id', 'type', 'elevationM', 'ratedFlowM3s', 'ratedPressurePa'], 'fire sprinkler');
      if (zoned) throw new Error('Fire sprinklers require an EPANET solve. Clear fluid zone assignments and use curve-based pumps.');
      checkNumber(node.elevationM, `${node.id} sprinkler elevation`);
      checkNumber(node.ratedFlowM3s, `${node.id} rated sprinkler flow`, Number.MIN_VALUE);
      checkNumber(node.ratedPressurePa, `${node.id} rated sprinkler pressure`, Number.MIN_VALUE);
      junctions.push(`${node.id} ${node.elevationM} 0`);
      sprinklers.push(node);
    } else {
      throw new Error(`${node.id} has an unsupported node type`);
    }
  }
  if (!reservoirs.length) throw new Error('At least one fixed-head reservoir or tank is required');
  if (!junctions.length) throw new Error('EPANET requires at least one junction in the network');

  const linkIds = new Set();
  function connect({ id, from, to }) {
    if (!neighbors.has(from) || !neighbors.has(to) || from === to) {
      throw new Error(`${id} must connect two distinct existing nodes`);
    }
    neighbors.get(from).push(to);
    neighbors.get(to).push(from);
  }
  const pipes = model.pipes.map((pipe) => {
    checkId(pipe?.id, linkIds, 'pipe');
    checkFields(pipe, ['id', 'from', 'to', 'lengthM', 'diameterM', 'roughnessM', 'minorLossK', 'fluidZoneId', 'checkValve', 'fittings'], 'pipe');
    checkZone(pipe);
    const { id, from, to, lengthM, diameterM, roughnessM, minorLossK = 0 } = pipe;
    connect(pipe);
    checkNumber(lengthM, `${id} length`, Number.MIN_VALUE);
    checkNumber(diameterM, `${id} diameter`, Number.MIN_VALUE);
    checkNumber(roughnessM, `${id} roughness`, 0, diameterM);
    checkNumber(minorLossK, `${id} minor loss K`, 0);
    validatePipeFittings(pipe.fittings, id);
    const totalMinorLossK = effectiveMinorLossK(pipe);
    checkNumber(totalMinorLossK, `${id} combined minor loss K`, 0);
    if (pipe.checkValve !== undefined && typeof pipe.checkValve !== 'boolean') {
      throw new Error(`${id} check valve must be true or false`);
    }
    if (zoned && pipe.checkValve) {
      throw new Error(`${id} check valve requires the EPANET solver. Clear fluid zone assignments to solve.`);
    }
    return `${id} ${from} ${to} ${lengthM} ${diameterM * 1000} ${roughnessM * 1000} ${totalMinorLossK} ${pipe.checkValve ? 'CV' : 'OPEN'}`;
  });
  const curves = [];
  const pumps = (model.pumps ?? []).map((pump, index) => {
    checkId(pump?.id, linkIds, 'pump');
    checkZone(pump);
    if (Object.hasOwn(pump, 'massFlowKgS')) {
      checkFields(pump, ['id', 'from', 'to', 'massFlowKgS', 'fluidZoneId', 'efficiency'], 'fixed-rate pump');
      checkNumber(pump.massFlowKgS, `${pump.id} target mass flow (kg/s)`, Number.MIN_VALUE);
      if (pump.efficiency !== undefined) checkNumber(pump.efficiency, `${pump.id} efficiency`, Number.MIN_VALUE, 1);
      connect(pump);
      return null;
    }
    checkFields(pump, ['id', 'from', 'to', 'curve', 'fluidZoneId', 'inletElevationM', 'column', 'efficiency'], 'pump');
    if (pump.efficiency !== undefined) checkNumber(pump.efficiency, `${pump.id} efficiency`, Number.MIN_VALUE, 1);
    connect(pump);
    if (Object.hasOwn(pump, 'inletElevationM')) {
      checkNumber(pump.inletElevationM, `${pump.id} inlet elevation`);
      const tank = nodesById.get(pump.from);
      if (!['top-up-tank', 'pressurized-tank'].includes(tank.type) || nodesById.get(pump.to).type !== 'junction') {
        throw new Error(`${pump.id} must connect a source tank to a discharge junction`);
      }
      if (pump.fluidZoneId !== undefined) throw new Error(`${pump.id} takes its fluid from the source tank`);
      const submergence = tank.elevationM + tank.liquidDepthM - pump.inletElevationM;
      if (!(submergence > 0) || !Number.isFinite(submergence)) {
        throw new Error(`${pump.id} inlet must be below the source tank liquid surface`);
      }
    }
    if (Object.hasOwn(pump, 'column')) {
      if (!Object.hasOwn(pump, 'inletElevationM')) throw new Error(`${pump.id} needs an inlet elevation for its vertical column`);
      const { column } = pump;
      checkFields(column, ['lengthM', 'diameterM', 'roughnessM', 'minorLossK'], 'pump column');
      checkNumber(column.lengthM, `${pump.id} column length`, Number.MIN_VALUE);
      checkNumber(column.diameterM, `${pump.id} column diameter`, Number.MIN_VALUE);
      checkNumber(column.roughnessM, `${pump.id} column roughness`, 0, column.diameterM);
      checkNumber(column.minorLossK === undefined ? 0 : column.minorLossK, `${pump.id} column minor loss K`, 0);
      if (nodesById.get(pump.to).elevationM <= pump.inletElevationM) {
        throw new Error(`${pump.id} discharge elevation must be above its inlet elevation`);
      }
    }
    const curveId = `PumpCurve${index + 1}`;
    for (const { flowM3s, headM } of pumpCurvePoints(pump)) {
      curves.push(`${curveId} ${flowM3s * 1000} ${headM}`);
    }
    return `${pump.id} ${pump.from} ${pump.to} HEAD ${curveId}`;
  });
  function connectValve(valve, label, settingKey) {
    checkId(valve?.id, linkIds, label);
    const extraFields = label === 'FCV' ? [] : ['minorLossK'];
    checkFields(valve, ['id', 'from', 'to', 'diameterM', settingKey, ...extraFields], label);
    const { id, from, to, diameterM } = valve;
    connect(valve);
    if (reachable.has(from) || reachable.has(to)) {
      throw new Error(`${id} must connect two junctions. Use pipes to connect to reservoirs or tanks.`);
    }
    checkNumber(diameterM, `${id} diameter`, Number.MIN_VALUE);
  }
  function pressureValveRow(valve, label, epanetType, pressureSide) {
    connectValve(valve, label, 'setPressurePa');
    const { id, from, to, diameterM, setPressurePa, minorLossK = 0 } = valve;
    checkNumber(setPressurePa, `${id} ${pressureSide} gauge pressure setting`, 0);
    checkNumber(minorLossK, `${id} minor loss K`, 0);
    // EPANET's LPS pressure setting is in meters of reference water. It applies
    // the model's specific gravity internally to obtain actual pressure head.
    const referenceWaterHeadM = setPressurePa / (1000 * gravityMPerS2);
    return `${id} ${from} ${to} ${diameterM * 1000} ${epanetType} ${referenceWaterHeadM} ${minorLossK}`;
  }
  const prvOutlets = new Map();
  const prvInlets = new Set();
  const prvRows = (model.prvs ?? []).map((valve) => {
    const row = pressureValveRow(valve, 'PRV', 'PRV', 'downstream');
    if (prvOutlets.has(valve.to)) throw new Error(`PRVs cannot share downstream junction ${valve.to}`);
    prvOutlets.set(valve.to, valve.id);
    prvInlets.add(valve.from);
    return row;
  });
  for (const [outlet, id] of prvOutlets) {
    if (prvInlets.has(outlet)) throw new Error(`${id} outlet cannot connect directly to another PRV inlet`);
  }
  const bpvInlets = new Map();
  const bpvOutlets = new Set();
  const bpvRows = (model.bpvs ?? []).map((valve) => {
    const row = pressureValveRow(valve, 'BPV', 'PSV', 'upstream');
    if (bpvInlets.has(valve.from)) throw new Error(`BPVs cannot share upstream junction ${valve.from}`);
    if (prvOutlets.has(valve.from)) {
      throw new Error(`${valve.id} inlet cannot connect directly to a PRV outlet`);
    }
    bpvInlets.set(valve.from, valve.id);
    bpvOutlets.add(valve.to);
    return row;
  });
  for (const [inlet, id] of bpvInlets) {
    if (bpvOutlets.has(inlet)) throw new Error(`${id} inlet cannot connect directly to another BPV outlet`);
  }
  const fcvRows = (model.fcvs ?? []).map((valve) => {
    connectValve(valve, 'FCV', 'setFlowM3s');
    const { id, from, to, diameterM, setFlowM3s } = valve;
    checkNumber(setFlowM3s, `${id} target flow`, 0, Number.MAX_VALUE / 1000);
    if (prvOutlets.has(from)) throw new Error(`${id} inlet cannot connect directly to a PRV outlet`);
    if (bpvInlets.has(to)) throw new Error(`${id} outlet cannot connect directly to a BPV inlet`);
    return `${id} ${from} ${to} ${diameterM * 1000} FCV ${setFlowM3s * 1000} 0`;
  });
  const autoDiameters = new Map();
  const orificeRows = (model.orifices ?? []).map((orifice) => {
    checkId(orifice?.id, linkIds, 'orifice');
    const auto = isAutoSizedOrifice(orifice);
    const dimensionFields = auto ? ['targetFlowM3s', 'targetPressureDropPa'] : ['diameterM'];
    checkFields(orifice, ['id', 'from', 'to', 'dischargeCoefficient', 'fluidZoneId', ...dimensionFields], 'orifice');
    checkZone(orifice);
    const { id, from, to, dischargeCoefficient, targetFlowM3s, targetPressureDropPa } = orifice;
    checkNumber(dischargeCoefficient, `${id} discharge coefficient`, Number.MIN_VALUE);
    let diameterM = orifice.diameterM;
    if (auto) {
      checkNumber(targetFlowM3s, `${id} target flow`, Number.MIN_VALUE);
      checkNumber(targetPressureDropPa, `${id} target pressure drop`, Number.MIN_VALUE);
      const density = zoneDensities.get(orifice.fluidZoneId) ?? densityKgM3;
      diameterM = sizeOrificeDiameter(targetFlowM3s, targetPressureDropPa, dischargeCoefficient, density);
      autoDiameters.set(id, diameterM);
    }
    checkNumber(diameterM, `${id} orifice diameter`, Number.MIN_VALUE, Number.MAX_VALUE / 1000);
    const lossK = (1 / dischargeCoefficient) ** 2;
    checkNumber(lossK, `${id} equivalent loss coefficient`, Number.MIN_VALUE);
    connect(orifice);
    return `${id} ${from} ${to} ${diameterM * 1000} TCV ${lossK} 0`;
  });
  // Set iteration also visits the nodes added during traversal.
  for (const id of reachable) {
    for (const neighbor of neighbors.get(id)) reachable.add(neighbor);
  }
  for (const [id, links] of neighbors) {
    if (!links.length || !reachable.has(id)) {
      throw new Error(`${id} is disconnected from the hydraulic network or has no fixed-head reference`);
    }
  }

  // An atmospheric outlet and check valve implement forward-only nozzle discharge.
  const sprinklerLinks = new Map();
  const nextInternalId = internalIdGenerator(new Set([...nodeIds, ...linkIds]));
  for (const { id, elevationM, ratedFlowM3s, ratedPressurePa } of sprinklers) {
    const outlet = nextInternalId('SprinklerOutlet');
    const link = nextInternalId('SprinklerNozzle');
    const diameterM = 0.05;
    const velocity = ratedFlowM3s / (Math.PI * diameterM ** 2 / 4);
    const lossK = 2 * ratedPressurePa / (densityKgM3 * velocity ** 2);
    checkNumber(lossK, `${id} calculated nozzle loss coefficient`, Number.MIN_VALUE);
    reservoirs.push(`${outlet} ${elevationM}`);
    pipes.push(`${link} ${id} ${outlet} 0.001 ${diameterM * 1000} 0 ${lossK} CV`);
    sprinklerLinks.set(id, link);
  }

  const inp = zoned ? undefined : [
    '[JUNCTIONS]', ...junctions, '[RESERVOIRS]', ...reservoirs, '[PIPES]', ...pipes,
    '[PUMPS]', ...pumps, '[VALVES]', ...prvRows, ...bpvRows, ...fcvRows, ...orificeRows, '[CURVES]', ...curves,
    '[OPTIONS]', 'UNITS LPS', 'HEADLOSS D-W', 'DEMAND MODEL DDA',
    `VISCOSITY ${kinematicViscosityM2s}`, `SPECIFIC GRAVITY ${densityKgM3 / 1000}`,
    `TRIALS ${convergence.maxIterations}`, `ACCURACY ${convergence.relativeFlowChange}`,
    `HEADERROR ${convergence.headResidualM}`, 'FLOWCHANGE 0.0001',
    'UNBALANCED STOP', '[TIMES]', 'DURATION 0', '[REPORT]', 'STATUS YES', '[END]', '',
  ].join('\n');
  return { inp, autoDiameters, sprinklerLinks };
}

function pumpCurvePoints({ id, curve }) {
  if (!Array.isArray(curve) || curve.length < 2) {
    throw new Error(`${id} needs at least two flow–head points`);
  }
  let previousFlow = -1;
  let previousHead = Infinity;
  for (const [index, point] of curve.entries()) {
    const label = `${id} curve point ${index + 1}`;
    checkFields(point, ['flowM3s', 'headM'], label);
    checkNumber(point.flowM3s, `${label} flow`, 0);
    checkNumber(point.headM, `${label} head`, 0);
    if (point.flowM3s <= previousFlow || point.headM >= previousHead) {
      throw new Error(`${id} curve must have strictly increasing flow and decreasing head`);
    }
    previousFlow = point.flowM3s;
    previousHead = point.headM;
  }
  // A collinear fourth point keeps EPANET's interpolation linear for exactly three points.
  if (curve.length === 3) {
    const [first, second, third] = curve;
    const midpoint = {
      flowM3s: first.flowM3s + (second.flowM3s - first.flowM3s) / 2,
      headM: second.headM + (first.headM - second.headM) / 2,
    };
    if (midpoint.flowM3s <= first.flowM3s || midpoint.flowM3s >= second.flowM3s ||
        midpoint.headM >= first.headM || midpoint.headM <= second.headM) {
      throw new Error(`${id} first two curve points are too close to interpolate`);
    }
    return [first, midpoint, second, third];
  }
  return curve;
}

function getPumpResult(project, { id, from, to, curve, efficiency }, densityKgM3) {
  const index = project.getLinkIndex(id);
  const flowM3s = project.getLinkValue(index, LinkProperty.Flow) / 1000;
  const isOpen = project.getLinkValue(index, LinkProperty.Status) === LinkStatusType.Open;
  const pumpState = project.getLinkValue(index, LinkProperty.PumpState);
  checkNumber(flowM3s, `${id} solved flow`);
  const headGainM = isOpen ? -project.getLinkValue(index, LinkProperty.Headloss) : null;
  if (isOpen) checkNumber(headGainM, `${id} solved head gain`);
  const tolerance = 1e-9;
  let status = 'operating';
  if (!isOpen) {
    status = pumpState === PumpStateType.PumpXHead ? 'insufficient-head' : 'closed';
  } else if (pumpState !== PumpStateType.PumpOpen || headGainM < 0 || flowM3s < curve[0].flowM3s - tolerance ||
             flowM3s > curve.at(-1).flowM3s + tolerance) {
    status = 'outside-curve';
  }
  const suctionNode = project.getNodeIndex(from);
  const suctionPressureHeadM = project.getNodeValue(suctionNode, NodeProperty.Head) -
    project.getNodeValue(suctionNode, NodeProperty.Elevation);
  const npshAvailableM = suctionPressureHeadM + (101325 - 2339) / (densityKgM3 * gravityMPerS2);
  const hydraulicPowerW = isOpen ? densityKgM3 * gravityMPerS2 * flowM3s * headGainM : 0;
  const powerFields = efficiency === undefined
    ? { hydraulicPowerW }
    : { hydraulicPowerW, efficiency, shaftPowerW: hydraulicPowerW / efficiency };
  return { id, from, to, flowM3s, headGainM, npshAvailableM, ...powerFields, status };
}

function getValveResult(project, { id, from, to }) {
  const index = project.getLinkIndex(id);
  const flowM3s = project.getLinkValue(index, LinkProperty.Flow) / 1000;
  // EN_STATUS collapses both open states into 1. In 2.2, EN_PUMP_STATE returns the
  // raw hydraulic status of non-pump links without the pump-specific overrides.
  const statusCode = project.getLinkValue(index, LinkProperty.PumpState);
  const status = valveStatuses.get(statusCode);
  if (!status) throw new Error(`${id} has unsupported EPANET valve status ${statusCode}`);
  checkNumber(flowM3s, `${id} solved flow`);
  return { id, from, to, flowM3s, status };
}

function getPressureValveResult(project, valve, water, pressureSide) {
  const result = getValveResult(project, valve);
  const { id, from, to, status } = result;
  const { setPressurePa } = valve;
  const controlledNode = project.getNodeIndex(pressureSide === 'upstream' ? from : to);
  const pressureHeadM = project.getNodeValue(controlledNode, NodeProperty.Head) -
    project.getNodeValue(controlledNode, NodeProperty.Elevation);
  const pressureFactor = water.densityKgM3 * gravityMPerS2;
  const actualPressurePa = pressureHeadM * pressureFactor;
  checkNumber(actualPressurePa, `${id} solved ${pressureSide} pressure`);
  if (status === 'regulating' && Math.abs(pressureHeadM - setPressurePa / pressureFactor) > convergence.headResidualM) {
    throw new Error(`${id} active valve did not reach its ${pressureSide} pressure setting`);
  }
  return { ...result, setPressurePa, [`${pressureSide}PressurePa`]: actualPressurePa };
}

function getFlowValveResult(project, valve) {
  const result = getValveResult(project, valve);
  const { id, from, to, flowM3s, status } = result;
  const { setFlowM3s } = valve;
  const fromHead = project.getNodeValue(project.getNodeIndex(from), NodeProperty.Head);
  const toHead = project.getNodeValue(project.getNodeIndex(to), NodeProperty.Head);
  const headDropM = fromHead - toHead;
  checkNumber(headDropM, `${id} solved head difference`);
  if (status === 'regulating' && Math.abs(flowM3s - setFlowM3s) > convergence.massResidualM3s) {
    throw new Error(`${id} active valve did not reach its flow setting`);
  }
  if (status === 'regulating' && headDropM < -convergence.headResidualM) {
    throw new Error(`${id} cannot reach its target without adding head`);
  }
  return { ...result, setFlowM3s, headDropM };
}

function addSubmergedPumpResults(model, result, columns) {
  const submerged = (model.pumps ?? []).filter((pump) => Object.hasOwn(pump, 'inletElevationM'));
  if (!submerged.length) return result;
  const pumps = new Map(result.pumps.map((pump) => [pump.id, pump]));
  const modelNodes = new Map(model.nodes.map((node) => [node.id, node]));
  const solvedNodes = new Map(result.nodes.map((node) => [node.id, node]));
  const solvedPipes = new Map(result.pipes.map((pipe) => [pipe.id, pipe]));
  const densityByZone = new Map((model.fluidZones ?? []).map((zone) => [zone.id, zone.densityKgM3]));
  for (const { id, from, to, inletElevationM } of submerged) {
    const tank = modelNodes.get(from);
    const density = densityByZone.get(tank.fluidZoneId) ?? model.water.densityKgM3;
    const submergenceM = tank.elevationM + tank.liquidDepthM - inletElevationM;
    const inletPressurePa = tank.surfacePressurePa + density * gravityMPerS2 * submergenceM;
    checkNumber(inletPressurePa, `${id} solved inlet pressure`);
    const pump = pumps.get(id);
    Object.assign(pump, { to, submergenceM, inletPressurePa, dischargePressurePa: solvedNodes.get(to).pressureGaugePa });
    const column = columns.get(id);
    if (column) {
      pump.columnHeadLossM = solvedPipes.get(column).headLossM;
      pump.staticLiftM = modelNodes.get(to).elevationM - (tank.elevationM + tank.liquidDepthM);
    }
  }
  return result;
}

function internalIdGenerator(usedIds) {
  let serial = 0;
  return (prefix) => {
    let id;
    do { id = `${prefix}${++serial}`; } while (usedIds.has(id.toUpperCase()));
    usedIds.add(id.toUpperCase());
    return id;
  };
}

function expandVerticalColumns(model) {
  const nodes = [...model.nodes];
  const pipes = [...model.pipes];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const usedIds = new Set([...nodes, ...pipes, ...model.pumps,
    ...(model.prvs ?? []), ...(model.bpvs ?? []), ...(model.fcvs ?? []), ...(model.orifices ?? [])]
    .map(({ id }) => id.toUpperCase()));
  const nextId = internalIdGenerator(usedIds);
  const bowlNodes = new Set();
  const columns = new Map();
  const pumps = model.pumps.map((pump) => {
    if (!pump.column) return pump;
    const { column, ...curvePump } = pump;
    const bowlId = nextId('VPBowl');
    const pipeId = nextId('VPColumn');
    const { fluidZoneId } = byId.get(pump.from);
    const zone = fluidZoneId === undefined ? {} : { fluidZoneId };
    nodes.push({ id: bowlId, type: 'junction', elevationM: pump.inletElevationM, demandM3s: 0, ...zone });
    pipes.push({ ...column, id: pipeId, from: bowlId, to: pump.to, ...zone });
    bowlNodes.add(bowlId);
    columns.set(pump.id, pipeId);
    return { ...curvePump, to: bowlId };
  });
  return { expanded: { ...model, nodes, pipes, pumps }, bowlNodes, columns };
}

export const defaultDiurnalPattern = Object.freeze([
  0.65, 0.58, 0.54, 0.52, 0.55, 0.68, 0.92, 1.18,
  1.32, 1.26, 1.15, 1.08, 1.05, 1.02, 1.00, 1.04,
  1.14, 1.28, 1.35, 1.24, 1.08, 0.94, 0.80, 0.70,
]);

export async function solveEpsNetwork(input, { durationHours = 24, stepHours = 1, pattern = defaultDiurnalPattern } = {}) {
  const model = structuredClone(input);
  const zoned = [model?.nodes, model?.pipes, model?.pumps, model?.orifices].some((items) =>
    Array.isArray(items) && items.some((item) =>
      item?.fluidZoneId !== undefined || (item && Object.hasOwn(item, 'massFlowKgS'))));
  if (zoned) {
    throw new Error('Extended-period simulation (EPS) requires a single-fluid EPANET model.');
  }
  if (!Number.isFinite(durationHours) || durationHours <= 0 || durationHours > 168) {
    throw new Error('EPS duration must be between 1 and 168 hours');
  }
  if (!Number.isFinite(stepHours) || stepHours <= 0 || stepHours > durationHours) {
    throw new Error('EPS time step must be positive and no greater than the duration');
  }
  const { inp } = toInp(model, false);
  const patternRows = [];
  for (let i = 0; i < pattern.length; i += 6) {
    patternRows.push(`Diurnal ${pattern.slice(i, i + 6).join(' ')}`);
  }
  const epsInp = inp
    .replace('DURATION 0', `DURATION ${durationHours}:00\nHYDRAULIC TIMESTEP ${stepHours}:00\nPATTERN TIMESTEP 1:00`)
    .replace('[OPTIONS]', `[PATTERNS]\n${patternRows.join('\n')}\n[OPTIONS]\nPATTERN Diurnal`);

  const wasmUrl = new URL('EpanetEngine.wasm', import.meta.resolve('epanet-js/engines/v2.2'));
  const wasmBinary = await readFile(wasmUrl);
  const workspace = new Workspace();
  await workspace.loadModuleVersion(() => EpanetEngine({ wasmBinary }));
  workspace.writeFile('network.inp', epsInp);
  const project = new Project(workspace);
  project.open('network.inp', 'network.rpt', 'network.bin');
  const steps = [];
  try {
    project.openH();
    project.initH(0);
    let tstep = 1;
    while (tstep > 0) {
      const t = project.runH();
      const timeHours = t / 3600;
      const nodes = model.nodes.map((node) => {
        const idx = project.getNodeIndex(node.id);
        const headM = project.getNodeValue(idx, NodeProperty.Head);
        const demandM3s = project.getNodeValue(idx, NodeProperty.Demand) / 1000;
        const elev = node.elevationM ?? 0;
        const pressureHeadM = headM - elev;
        const pressureGaugePa = pressureHeadM * model.water.densityKgM3 * gravityMPerS2;
        return { id: node.id, type: node.type, headM, pressureHeadM, pressureGaugePa, demandM3s };
      });
      const pipes = model.pipes.map(({ id, from, to, diameterM }) => {
        const idx = project.getLinkIndex(id);
        const flowM3s = project.getLinkValue(idx, LinkProperty.Flow) / 1000;
        const velocityMs = flowM3s / (Math.PI * diameterM ** 2 / 4);
        const headLossM = Math.sign(flowM3s) * project.getLinkValue(idx, LinkProperty.Headloss);
        return { id, from, to, flowM3s, velocityMs, headLossM };
      });
      const pumps = (model.pumps ?? []).map((pump) => getPumpResult(project, pump, model.water.densityKgM3));
      steps.push({ timeHours, nodes, pipes, ...(pumps.length ? { pumps } : {}) });
      tstep = project.nextH();
    }
    project.closeH();
    return { engineVersion: workspace.version, durationHours, stepHours, pattern: [...pattern], steps };
  } finally {
    project.close();
  }
}

export function nfpa291Class(flowM3s) {
  const gpm = flowM3s / (0.003785411784 / 60);
  if (gpm >= 1500) return { code: 'Class AA', label: 'Class AA (≥ 1,500 gpm)', color: '#1d6fa5' };
  if (gpm >= 1000) return { code: 'Class A', label: 'Class A (1,000–1,499 gpm)', color: '#1a7f4b' };
  if (gpm >= 500) return { code: 'Class B', label: 'Class B (500–999 gpm)', color: '#c47600' };
  return { code: 'Class C', label: 'Class C (< 500 gpm)', color: '#b83227' };
}

export async function analyzeFireFlow(input, {
  minResidualPa = 20 * 6894.757293168,
  requiredFlowM3s = 500 * 0.003785411784 / 60,
  targetNodeId = null,
  scope = 'auto',
  excludeNodeIds = [],
} = {}) {
  const excluded = new Set(excludeNodeIds);
  const baseInput = structuredClone(input);
  for (const p of baseInput.pumps ?? []) excluded.add(p.from);
  for (const n of baseInput.nodes) {
    if (n.type === 'hydrant') n.hydrantStatus = 'closed';
  }
  const baseline = await solveNetwork(baseInput);
  for (const n of baseline.nodes) {
    if (n.pressureGaugePa < minResidualPa && n.id !== targetNodeId) excluded.add(n.id);
  }
  const hydrants = baseInput.nodes.filter((n) => n.type === 'hydrant');
  const candidates = targetNodeId
    ? baseInput.nodes.filter((n) => (n.type === 'hydrant' || n.type === 'junction') && n.id === targetNodeId)
    : (scope === 'hydrants' || (scope === 'auto' && hydrants.length > 0))
      ? hydrants
      : baseInput.nodes.filter((n) => n.type === 'hydrant' || n.type === 'junction');
  const results = [];

  for (const j of candidates) {
    const baseNode = baseline.nodes.find((n) => n.id === j.id);
    const baselinePressurePa = baseNode?.pressureGaugePa ?? 0;
    const minPressOf = (res) => {
      let minP = Infinity;
      let minId = j.id;
      for (const n of res.nodes) {
        if (!excluded.has(n.id) && (n.type === 'junction' || n.type === 'hydrant' || n.type === 'fire-sprinkler') && n.pressureGaugePa < minP) {
          minP = n.pressureGaugePa;
          minId = n.id;
        }
      }
      return { minP, minId };
    };

    const baseMin = minPressOf(baseline);
    if (baselinePressurePa < minResidualPa || baseMin.minP < minResidualPa) {
      results.push({
        id: j.id,
        nodeType: j.type,
        baselinePressurePa,
        availableFlowM3s: 0,
        residualPressurePa: baselinePressurePa,
        minSystemPressurePa: baseMin.minP,
        minSystemNodeId: baseMin.minId,
        nfpaClass: nfpa291Class(0),
        pass: requiredFlowM3s <= 0,
        ...(targetNodeId ? { ratingCurve: [{ flowM3s: 0, residualPressurePa: baselinePressurePa, minSystemPressurePa: baseMin.minP }] } : {}),
      });
      continue;
    }

    const evalAt = async (addedFlow) => {
      const trial = structuredClone(baseInput);
      trial.nodes.find((n) => n.id === j.id).demandM3s += addedFlow;
      try {
        const res = await solveNetwork(trial);
        const targetP = res.nodes.find((n) => n.id === j.id).pressureGaugePa;
        const { minP, minId } = minPressOf(res);
        return { ok: targetP >= minResidualPa && minP >= minResidualPa, targetP, minP, minId };
      } catch {
        return { ok: false, targetP: -Infinity, minP: -Infinity, minId: j.id };
      }
    };

    let low = 0;
    let high = Math.max(0.05, requiredFlowM3s || 0.05);
    let best = { targetP: baselinePressurePa, minP: baseMin.minP, minId: baseMin.minId };
    for (let s = 0; s < 10; s += 1) {
      const probe = await evalAt(high);
      if (probe.ok) {
        low = high;
        best = probe;
        high *= 2;
      } else {
        break;
      }
    }
    for (let i = 0; i < 16; i += 1) {
      const mid = (low + high) / 2;
      const probe = await evalAt(mid);
      if (probe.ok) {
        low = mid;
        best = probe;
      } else {
        high = mid;
      }
    }
    let ratingCurve;
    if (targetNodeId) {
      ratingCurve = [{ flowM3s: 0, residualPressurePa: baselinePressurePa, minSystemPressurePa: baseMin.minP }];
      const steps = [0.25, 0.5, 0.75, 1.0, 1.15];
      for (const frac of steps) {
        const q = low * frac;
        if (q <= 0) continue;
        const pt = await evalAt(q);
        if (Number.isFinite(pt.targetP)) {
          ratingCurve.push({ flowM3s: q, residualPressurePa: Math.max(0, pt.targetP), minSystemPressurePa: Math.max(0, pt.minP) });
        }
      }
    }
    results.push({
      id: j.id,
      nodeType: j.type,
      baselinePressurePa,
      availableFlowM3s: low,
      residualPressurePa: best.targetP,
      minSystemPressurePa: best.minP,
      minSystemNodeId: best.minId,
      nfpaClass: nfpa291Class(low),
      pass: low >= requiredFlowM3s - 1e-6,
      ...(ratingCurve ? { ratingCurve } : {}),
    });
  }
  return { minResidualPa, requiredFlowM3s, hydrantCount: hydrants.length, results };
}

export async function compareDdaPda(input, {
  demandMultiplier = 1.5,
  minPressurePa = 0,
  reqPressurePa = 20 * 6894.757293168,
  pressureExponent = 0.5,
} = {}) {
  const stressed = structuredClone(input);
  const zoned = [stressed?.nodes, stressed?.pipes, stressed?.pumps, stressed?.orifices].some((items) =>
    Array.isArray(items) && items.some((item) =>
      item?.fluidZoneId !== undefined || (item && Object.hasOwn(item, 'massFlowKgS'))));
  if (zoned) throw new Error('PDA comparison requires a single-fluid EPANET model.');
  if (!Number.isFinite(demandMultiplier) || demandMultiplier <= 0) throw new Error('Demand multiplier must be positive');
  if (!Number.isFinite(pressureExponent) || pressureExponent <= 0) throw new Error('Pressure exponent must be positive');
  if (!Number.isFinite(minPressurePa) || !Number.isFinite(reqPressurePa) || reqPressurePa <= minPressurePa) {
    throw new Error('Required pressure must exceed minimum pressure');
  }
  for (const n of stressed.nodes) {
    if (n.type === 'junction') n.demandM3s *= demandMultiplier;
  }
  const dda = await solveNetwork(stressed);
  const { inp } = toInp(stressed, false);
  const pMinM = minPressurePa / (1000 * gravityMPerS2);
  const pReqM = reqPressurePa / (1000 * gravityMPerS2);
  const pdaInp = inp.replace(
    'DEMAND MODEL DDA',
    `DEMAND MODEL PDA\nMINIMUM PRESSURE ${pMinM}\nREQUIRED PRESSURE ${pReqM}\nPRESSURE EXPONENT ${pressureExponent}`,
  );
  const wasmUrl = new URL('EpanetEngine.wasm', import.meta.resolve('epanet-js/engines/v2.2'));
  const wasmBinary = await readFile(wasmUrl);
  const workspace = new Workspace();
  await workspace.loadModuleVersion(() => EpanetEngine({ wasmBinary }));
  workspace.writeFile('network.inp', pdaInp);
  const project = new Project(workspace);
  project.open('network.inp', 'network.rpt', 'network.bin');
  try {
    project.solveH();
    const nodes = stressed.nodes.filter((n) => n.type === 'junction').map((n) => {
      const idx = project.getNodeIndex(n.id);
      const headM = project.getNodeValue(idx, NodeProperty.Head);
      const deliveredDemandM3s = project.getNodeValue(idx, NodeProperty.Demand) / 1000;
      const pdaPressurePa = (headM - n.elevationM) * stressed.water.densityKgM3 * gravityMPerS2;
      const ddaNode = dda.nodes.find((d) => d.id === n.id);
      const requestedDemandM3s = n.demandM3s;
      const fulfillmentPct = requestedDemandM3s > 0 ? Math.min(100, Math.max(0, (deliveredDemandM3s / requestedDemandM3s) * 100)) : 100;
      return {
        id: n.id,
        requestedDemandM3s,
        deliveredDemandM3s,
        fulfillmentPct,
        ddaPressurePa: ddaNode?.pressureGaugePa ?? 0,
        pdaPressurePa,
      };
    });
    return { demandMultiplier, minPressurePa, reqPressurePa, pressureExponent, nodes };
  } finally {
    project.close();
  }
}

export async function solveNetwork(input) {
  const model = structuredClone(input);
  const zoned = [model?.nodes, model?.pipes, model?.pumps, model?.orifices].some((items) =>
    Array.isArray(items) && items.some((item) =>
      item?.fluidZoneId !== undefined || (item && Object.hasOwn(item, 'massFlowKgS'))));
  const prepared = toInp(model, zoned);
  if (!(model.pumps ?? []).some((pump) => pump.column)) {
    return addSubmergedPumpResults(model, await solvePrepared(model, zoned, prepared), new Map());
  }
  const { expanded, bowlNodes, columns } = expandVerticalColumns(model);
  const result = addSubmergedPumpResults(model, await solvePrepared(expanded, zoned, toInp(expanded, zoned)), columns);
  const internalPipes = new Set(columns.values());
  result.nodes = result.nodes.filter(({ id }) => !bowlNodes.has(id));
  result.pipes = result.pipes.filter(({ id }) => !internalPipes.has(id));
  result.diagnostics.negativePressureNodes = result.diagnostics.negativePressureNodes.filter((id) => !bowlNodes.has(id));
  return result;
}

async function solvePrepared(model, zoned, { inp, autoDiameters, sprinklerLinks }) {
  const result = zoned
    ? solveZonedNetwork(model, gravityMPerS2, autoDiameters)
    : await solveEpanet(model, inp, sprinklerLinks);
  for (const orifice of result.orifices ?? []) {
    if (autoDiameters.has(orifice.id)) orifice.requiredDiameterM = autoDiameters.get(orifice.id);
  }
  return result;
}

async function solveEpanet(model, inp, sprinklerLinks) {
  const wasmUrl = new URL('EpanetEngine.wasm', import.meta.resolve('epanet-js/engines/v2.2'));
  const wasmBinary = await readFile(wasmUrl);

  // Each solve owns a WASM instance and its in-memory EPANET files.
  const workspace = new Workspace();
  await workspace.loadModuleVersion(() => EpanetEngine({ wasmBinary }));
  workspace.writeFile('network.inp', inp);
  const project = new Project(workspace);
  project.open('network.inp', 'network.rpt', 'network.bin');
  try {
    project.solveH();
    const netInflow = new Map(model.nodes.map(({ id }) => [id, 0]));
    function countFlow({ from, to, flowM3s }) {
      netInflow.set(from, netInflow.get(from) - flowM3s);
      netInflow.set(to, netInflow.get(to) + flowM3s);
    }
    const pipes = model.pipes.map(({ id, from, to, diameterM, roughnessM }) => {
      const index = project.getLinkIndex(id);
      const flowM3s = project.getLinkValue(index, LinkProperty.Flow) / 1000;
      const lossMagnitude = project.getLinkValue(index, LinkProperty.Headloss);
      const velocityMs = flowM3s / (Math.PI * diameterM ** 2 / 4);
      const reynolds = Math.abs(velocityMs) * diameterM / model.water.kinematicViscosityM2s;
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
      checkNumber(velocityMs, `${id} solved velocity`);
      checkNumber(lossMagnitude, `${id} solved head loss magnitude`, 0);
      const result = {
        id, from, to, flowM3s,
        velocityMs,
        reynolds,
        frictionFactor,
        flowRegime,
        headLossM: Math.sign(flowM3s) * lossMagnitude,
      };
      countFlow(result);
      return result;
    });
    const pumps = (model.pumps ?? []).map((pump) => {
      const result = getPumpResult(project, pump, model.water.densityKgM3);
      countFlow(result);
      return result;
    });
    const prvs = (model.prvs ?? []).map((valve) => {
      const result = getPressureValveResult(project, valve, model.water, 'downstream');
      countFlow(result);
      return result;
    });
    const bpvs = (model.bpvs ?? []).map((valve) => {
      const result = getPressureValveResult(project, valve, model.water, 'upstream');
      countFlow(result);
      return result;
    });
    const fcvs = (model.fcvs ?? []).map((valve) => {
      const result = getFlowValveResult(project, valve);
      countFlow(result);
      return result;
    });
    const orifices = (model.orifices ?? []).map(({ id, from, to }) => {
      const index = project.getLinkIndex(id);
      const flowM3s = project.getLinkValue(index, LinkProperty.Flow) / 1000;
      const fromHeadM = project.getNodeValue(project.getNodeIndex(from), NodeProperty.Head);
      const toHeadM = project.getNodeValue(project.getNodeIndex(to), NodeProperty.Head);
      const headLossM = fromHeadM - toHeadM;
      const pressureDropPa = headLossM * model.water.densityKgM3 * gravityMPerS2;
      checkNumber(flowM3s, `${id} solved flow`);
      checkNumber(pressureDropPa, `${id} solved pressure drop`);
      const result = { id, from, to, flowM3s, headLossM, pressureDropPa };
      countFlow(result);
      return result;
    });

    const nodes = model.nodes.map((node) => {
      const { id, type } = node;
      const index = project.getNodeIndex(id);
      const headM = project.getNodeValue(index, NodeProperty.Head);
      const solvedDemandM3s = project.getNodeValue(index, NodeProperty.Demand) / 1000;
      checkNumber(headM, `${id} solved head`);
      checkNumber(solvedDemandM3s, `${id} solved demand`);
      if (type === 'reservoir') {
        return { id, type, headM, supplyM3s: -solvedDemandM3s,
          continuityResidualM3s: netInflow.get(id) - solvedDemandM3s };
      }

      const pressureHeadM = headM - node.elevationM;
      const pressureGaugePa = pressureHeadM * model.water.densityKgM3 * gravityMPerS2;
      checkNumber(pressureGaugePa, `${id} solved gauge pressure`);
      if (type === 'top-up-tank' || type === 'pressurized-tank') {
        return { id, type, headM, pressureHeadM, pressureGaugePa, makeupFlowM3s: -solvedDemandM3s,
          continuityResidualM3s: netInflow.get(id) - solvedDemandM3s };
      }
      if (type === 'fire-sprinkler') {
        const link = project.getLinkIndex(sprinklerLinks.get(id));
        const dischargeM3s = project.getLinkValue(link, LinkProperty.Flow) / 1000;
        checkNumber(dischargeM3s, `${id} sprinkler discharge`);
        return { id, type, headM, pressureHeadM, pressureGaugePa, dischargeM3s,
          continuityResidualM3s: netInflow.get(id) - dischargeM3s };
      }
      const expectedDemandM3s = type === 'hydrant'
        ? node.demandM3s + (node.hydrantStatus === 'flowing' ? (node.fireFlowM3s ?? 0) : 0)
        : node.demandM3s;
      return {
        id, type, headM, pressureHeadM,
        pressureGaugePa,
        demandM3s: solvedDemandM3s,
        continuityResidualM3s: netInflow.get(id) - expectedDemandM3s,
      };
    });
    const maxMassResidualM3s = nodes.reduce(
      (worst, node) => Math.max(worst, Math.abs(node.continuityResidualM3s)), 0,
    );
    const maxHeadResidualM = project.getStatistic(AnalysisStatistic.MaxHeadError);
    const relativeFlowChange = project.getStatistic(AnalysisStatistic.RelativeError);
    const iterations = project.getStatistic(AnalysisStatistic.Iterations);
    if (!(maxMassResidualM3s <= convergence.massResidualM3s &&
          maxHeadResidualM >= 0 && maxHeadResidualM <= convergence.headResidualM &&
          relativeFlowChange >= 0 && relativeFlowChange <= convergence.relativeFlowChange &&
          iterations >= 1 && iterations <= convergence.maxIterations)) {
      throw new Error(`EPANET did not meet the hydraulic convergence limits (mass residual ${maxMassResidualM3s} m³/s, head residual ${maxHeadResidualM} m, relative flow change ${relativeFlowChange}, trials ${iterations})`);
    }
    const negativePressureNodes = nodes.filter((node) =>
      ['junction', 'hydrant', 'fire-sprinkler'].includes(node.type) && node.pressureHeadM < 0)
      .map(({ id }) => id);
    return {
      engineVersion: workspace.version,
      nodes, pipes,
      ...(pumps.length ? { pumps } : {}),
      ...(prvs.length ? { prvs } : {}),
      ...(bpvs.length ? { bpvs } : {}),
      ...(fcvs.length ? { fcvs } : {}),
      ...(orifices.length ? { orifices } : {}),
      diagnostics: { iterations, maxMassResidualM3s, maxHeadResidualM, relativeFlowChange,
        negativePressureNodes },
    };
  } finally {
    project.close();
  }
}
