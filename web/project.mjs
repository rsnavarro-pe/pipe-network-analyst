import { isAutoSizedOrifice } from '../orifice-sizing.mjs';
import { validatePipeFittings } from '../fittings.mjs';

export const exampleLayout = {
  N1: [0.12, 0.48], N2: [0.29, 0.48], N3: [0.49, 0.22],
  N4: [0.69, 0.48], N5: [0.49, 0.75], N6: [0.88, 0.48],
};

const isometricX = Math.sqrt(3) / 2;
const isometricY = 0.5;

export function isometricPoint([x, y], rise = 0) {
  return [0.5 + (x - y) * isometricX, 0.5 + (x + y - 1) * isometricY - rise];
}

export function planPoint([x, y], rise = 0) {
  const difference = (x - 0.5) / isometricX;
  const sum = (y - 0.5 + rise) / isometricY;
  return [(1 + sum + difference) / 2, (1 + sum - difference) / 2];
}

export function blankModel() {
  return {
    schemaVersion: 1, water: { densityKgM3: 999.7, kinematicViscosityM2s: 1.307e-6 },
    nodes: [], pipes: [],
  };
}

export function nextId(items, prefix) {
  const ids = new Set(items.map(({ id }) => id.toUpperCase()));
  let number = 1;
  while (ids.has(`${prefix}${number}`)) number += 1;
  return `${prefix}${number}`;
}

export function defaultLayout(nodes) {
  const columns = Math.max(1, Math.ceil(Math.sqrt(nodes.length * 1.7)));
  const rows = Math.max(1, Math.ceil(nodes.length / columns));
  return Object.fromEntries(nodes.map(({ id }, index) => [
    id, [(index % columns + 1) / (columns + 1), (Math.floor(index / columns) + 1) / (rows + 1)],
  ]));
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateFields(value, required, optional, label) {
  if (!isRecord(value) || required.some((key) => !Object.hasOwn(value, key)) ||
      Object.keys(value).some((key) => !required.includes(key) && !optional.includes(key))) {
    throw new Error(`Invalid fields in ${label}.`);
  }
}

function validateId(id, ids, label) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,31}$/.test(id)) {
    throw new Error(`Invalid ${label} ID.`);
  }
  const normalized = id.toUpperCase();
  if (ids.has(normalized)) throw new Error(`Duplicate ${label} ID ${id}.`);
  ids.add(normalized);
}

function validateNumbers(item, keys, label) {
  // A null marks an unfinished input in a saved draft.
  for (const key of keys) {
    if (item[key] !== null && !Number.isFinite(item[key])) {
      throw new Error(`Invalid number for ${key} in ${label}.`);
    }
  }
}

function validateModel(model) {
  validateFields(model, ['schemaVersion', 'water', 'nodes', 'pipes'], ['pumps', 'prvs', 'bpvs', 'fcvs', 'orifices', 'fluidZones'], 'hydraulic model');
  if (model.schemaVersion !== 1 || !Array.isArray(model.nodes) || !Array.isArray(model.pipes) ||
      (model.pumps !== undefined && !Array.isArray(model.pumps)) ||
      (model.prvs !== undefined && !Array.isArray(model.prvs)) ||
      (model.bpvs !== undefined && !Array.isArray(model.bpvs)) ||
      (model.fcvs !== undefined && !Array.isArray(model.fcvs)) ||
      (model.orifices !== undefined && !Array.isArray(model.orifices)) ||
      (model.fluidZones !== undefined && !Array.isArray(model.fluidZones))) {
    throw new Error('This file must contain a version 1 hydraulic model.');
  }
  validateFields(model.water, ['densityKgM3', 'kinematicViscosityM2s'], [], 'water properties');
  if (!Number.isFinite(model.water.densityKgM3) || model.water.densityKgM3 < 1 ||
      !Number.isFinite(model.water.kinematicViscosityM2s) || model.water.kinematicViscosityM2s < 1e-10 ||
      model.water.kinematicViscosityM2s > 1e-3) {
    throw new Error('The file has invalid water properties.');
  }
  const nodeIds = new Set();
  const zoneIds = new Set();
  for (const zone of model.fluidZones ?? []) {
    const keys = ['densityKgM3', 'kinematicViscosityM2s'];
    validateFields(zone, ['id', 'name', ...keys], [], 'fluid zone');
    validateId(zone.id, zoneIds, 'fluid zone');
    if (typeof zone.name !== 'string' || zone.name.length > 80) throw new Error(`Invalid name for ${zone.id}.`);
    validateNumbers(zone, keys, zone.id);
  }
  const assignedZones = new Set((model.fluidZones ?? []).map(({ id }) => id));
  function validateZone(item) {
    if (item.fluidZoneId !== undefined && !assignedZones.has(item.fluidZoneId)) {
      throw new Error(`Unknown fluid zone for ${item.id}.`);
    }
  }
  const fieldsByType = new Map([
    ['reservoir', ['headM']],
    ['junction', ['elevationM', 'demandM3s']],
    ['hydrant', ['elevationM', 'demandM3s']],
    ['top-up-tank', ['elevationM', 'liquidDepthM', 'surfacePressurePa']],
    ['pressurized-tank', ['elevationM', 'liquidDepthM', 'surfacePressurePa']],
    ['fire-sprinkler', ['elevationM', 'ratedFlowM3s', 'ratedPressurePa']],
  ]);
  for (const node of model.nodes) {
    validateId(node?.id, nodeIds, 'node');
    const keys = fieldsByType.get(node.type);
    if (!keys) {
      throw new Error(`Unsupported node type at ${node.id}.`);
    }
    const optional = node.type === 'reservoir' ? ['fluidZoneId', 'elevationM']
      : node.type === 'hydrant' ? ['fluidZoneId', 'fireFlowM3s', 'hydrantStatus']
      : node.type === 'fire-sprinkler' ? [] : ['fluidZoneId'];
    validateFields(node, ['id', 'type', ...keys], optional, node.id);
    validateNumbers(node, keys, node.id);
    if (Object.hasOwn(node, 'elevationM')) validateNumbers(node, ['elevationM'], node.id);
    if (Object.hasOwn(node, 'fireFlowM3s')) validateNumbers(node, ['fireFlowM3s'], node.id);
    validateZone(node);
  }
  const endpointIds = new Set(model.nodes.map(({ id }) => id));
  function validateEndpoints({ id, from, to }) {
    if (!endpointIds.has(from) || !endpointIds.has(to) || from === to) {
      throw new Error(`${id} must connect two distinct existing nodes.`);
    }
  }
  const pipeNumbers = ['lengthM', 'diameterM', 'roughnessM'];
  for (const pipe of model.pipes) {
    validateId(pipe?.id, nodeIds, 'pipe');
    validateFields(pipe, ['id', 'from', 'to', ...pipeNumbers], ['minorLossK', 'fluidZoneId', 'checkValve', 'fittings'], pipe.id);
    validateEndpoints(pipe);
    validateZone(pipe);
    validateNumbers(pipe, pipeNumbers, pipe.id);
    if (Object.hasOwn(pipe, 'minorLossK')) validateNumbers(pipe, ['minorLossK'], pipe.id);
    validatePipeFittings(pipe.fittings, pipe.id);
    if (Object.hasOwn(pipe, 'checkValve') && typeof pipe.checkValve !== 'boolean') {
      throw new Error(`${pipe.id} check valve must be true or false.`);
    }
  }
  for (const pump of model.pumps ?? []) {
    validateId(pump?.id, nodeIds, 'pump');
    const fixedRate = Object.hasOwn(pump, 'massFlowKgS');
    const optional = fixedRate ? ['fluidZoneId', 'efficiency'] : ['fluidZoneId', 'inletElevationM', 'column', 'efficiency'];
    validateFields(pump, ['id', 'from', 'to', fixedRate ? 'massFlowKgS' : 'curve'], optional, pump.id);
    validateEndpoints(pump);
    validateZone(pump);
    if (Object.hasOwn(pump, 'efficiency')) {
      if (pump.efficiency !== null && (!Number.isFinite(pump.efficiency) || pump.efficiency <= 0 || pump.efficiency > 1)) {
        throw new Error(`Invalid number for efficiency in ${pump.id}.`);
      }
    }
    if (fixedRate) {
      validateNumbers(pump, ['massFlowKgS'], pump.id);
      continue;
    }
    if (Object.hasOwn(pump, 'inletElevationM')) validateNumbers(pump, ['inletElevationM'], pump.id);
    if (Object.hasOwn(pump, 'column')) {
      const keys = ['lengthM', 'diameterM', 'roughnessM'];
      validateFields(pump.column, keys, ['minorLossK'], `${pump.id} column`);
      validateNumbers(pump.column, Object.keys(pump.column), `${pump.id} column`);
    }
    if (!Array.isArray(pump.curve)) throw new Error(`Invalid curve for ${pump.id}.`);
    for (const point of pump.curve) {
      const keys = ['flowM3s', 'headM'];
      validateFields(point, keys, [], `${pump.id} curve point`);
      validateNumbers(point, keys, `${pump.id} curve point`);
    }
  }
  for (const valve of [...(model.prvs ?? []), ...(model.bpvs ?? [])]) {
    validateId(valve?.id, nodeIds, 'pressure valve');
    const keys = ['diameterM', 'setPressurePa'];
    validateFields(valve, ['id', 'from', 'to', ...keys], ['minorLossK'], valve.id);
    validateEndpoints(valve);
    validateNumbers(valve, keys, valve.id);
    if (Object.hasOwn(valve, 'minorLossK')) validateNumbers(valve, ['minorLossK'], valve.id);
  }
  for (const valve of model.fcvs ?? []) {
    validateId(valve?.id, nodeIds, 'FCV');
    const keys = ['diameterM', 'setFlowM3s'];
    validateFields(valve, ['id', 'from', 'to', ...keys], [], valve.id);
    validateEndpoints(valve);
    validateNumbers(valve, keys, valve.id);
  }
  for (const orifice of model.orifices ?? []) {
    validateId(orifice?.id, nodeIds, 'orifice');
    const auto = isAutoSizedOrifice(orifice);
    const keys = ['dischargeCoefficient', ...(auto ? ['targetFlowM3s', 'targetPressureDropPa'] : ['diameterM'])];
    validateFields(orifice, ['id', 'from', 'to', ...keys], ['fluidZoneId'], orifice.id);
    validateEndpoints(orifice);
    validateZone(orifice);
    validateNumbers(orifice, keys, orifice.id);
  }
}

export function projectFile(name, model, layout, units, drawingType = 'plan') {
  return { format: 'pipe-network-project', version: 1, name, model, layout, units,
    ...(drawingType === 'isometric' ? { drawingType } : {}) };
}

export function openProject(source, fallbackName, fallbackUnits) {
  const file = JSON.parse(source);
  if (file?.format !== 'pipe-network-project') {
    validateModel(file);
    return projectFile(fallbackName.slice(0, 100), file, defaultLayout(file.nodes), fallbackUnits);
  }
  validateFields(file, ['format', 'version', 'name', 'model', 'layout', 'units'], ['drawingType'], 'project');
  if (file.version !== 1 || typeof file.name !== 'string' || !file.name.trim() ||
      file.name.length > 100 || !['si', 'us'].includes(file.units)) {
    throw new Error('Invalid project name, units, or file version.');
  }
  if (Object.hasOwn(file, 'drawingType') && !['plan', 'isometric'].includes(file.drawingType)) {
    throw new Error('Invalid schematic drawing type.');
  }
  validateModel(file.model);
  validateFields(file.layout, file.model.nodes.map(({ id }) => id), [], 'schematic layout');
  for (const point of Object.values(file.layout)) {
    if (!Array.isArray(point) || point.length !== 2 ||
        point.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
      throw new Error('Invalid node position in schematic layout.');
    }
  }
  return file;
}
