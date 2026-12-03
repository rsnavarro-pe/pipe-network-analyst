import { blankModel, exampleLayout, isometricPoint, nextId, openProject, planPoint, projectFile } from './project.mjs';
import { applyHydraulicChanges, createHistoryStore, hydraulicChange, hydraulicKey, missingField } from './history.mjs';
import { feet, formatDisplay, formatInputReading, hydraulicScales, pascalsPerPsi, twoDecimalInputs, units } from './units.mjs';
import { findHydraulicPath, renderProfileSvg } from './profile-chart.mjs';
import { exportModelToInp, importModelFromInp } from './inp-io.mjs';
import { convertNetBinaryToInp } from './net-to-inp.mjs';
import { importedLayouts } from './imported-layouts.mjs';
import { effectiveMinorLossK, fittingById, fittingCatalog, fittingLossK, fittingsMinorLossK } from '../fittings.mjs';
import { pipeMaterialById, pipeMaterials } from '../pipe-catalog.mjs';
import { standardFluidById, standardFluids } from '../fluid-catalog.mjs';
import { isAutoSizedOrifice, sizeOrificeDiameter } from '../orifice-sizing.mjs';
import { icon, svgElement } from './graphics.mjs';

const byId = (id) => document.getElementById(id);
const map = byId('network-map');
const mapTooltip = byId('map-hover-tooltip');
const riserDialog = byId('riser-dialog');
const riserHeightInput = byId('riser-height');
const mapElementSelector = '[data-element], [data-link-id], [data-result-kind="flow"], [data-elevation-element]';
const mapLinkSelector = '[data-link-id], [data-result-kind="flow"], [data-elevation-element]';
const diagram = byId('diagram');
const labelTools = byId('label-tools');
const labelPresetButtons = [...labelTools.querySelectorAll('[data-label-preset]')];
const nodeLabels = byId('show-node-labels');
const drawingTypeSelect = byId('drawing-type');
const linkLabels = byId('show-link-labels');
const elevationLabels = byId('show-elevation-labels');
const hoverTooltips = byId('show-hover-tooltips');
const flowArrowsButton = byId('map-flow-arrows');
const flowLegend = byId('flow-legend');
const colorTools = byId('color-tools');
const colorOptions = { pressure: byId('color-pressure'), velocity: byId('color-velocity') };
const canvasPreferencesKey = 'pipe-network-editor.canvas-view.v1';
const schematicViewPrefix = 'pipe-network-editor.schematic-view.v1:';
const canvasViewDefaults = { labelPreset: 'ids', flowArrows: true };
const canvasPreferenceToggles = {
  nodeLabels, linkLabels, elevationLabels, hoverTooltips,
  pressureScale: colorOptions.pressure, velocityScale: colorOptions.velocity,
};
const colorLegends = { pressure: byId('pressure-scale-legend'), velocity: byId('velocity-scale-legend') };
const mapResultsLegend = byId('map-results-legend');
const mapPresetDescription = byId('map-preset-description');
const mapChangeButton = byId('map-change');
const mapChangeLegend = byId('map-change-legend');
const mapChangeFormat = byId('map-change-format');
const mapChangeDescription = byId('map-change-description');
const panButton = byId('pan-map');
const zoomInButton = byId('zoom-in');
const zoomOutButton = byId('zoom-out');
const fitButton = byId('fit-map');
const undoButton = byId('undo-move');
const redoButton = byId('redo-move');
const copyButton = byId('copy-branch');
const pasteButton = byId('paste-branch');
const deleteSelectedNodesButton = byId('delete-selected-nodes');
const deleteSelectedLinksButton = byId('delete-selected-links');
const layoutTools = byId('layout-tools');
const layoutButtons = [...layoutTools.querySelectorAll('[data-layout-action]')];
const snapButton = byId('snap-map');
const drawToScaleButton = byId('draw-to-scale');
const gridStepInput = byId('grid-step-input');
const gridStepUnit = byId('grid-step-unit');
const mapScaleBar = byId('map-scale-bar');
const zoomReadout = byId('map-zoom');
const mapLabels = byId('map-labels');
const mapLinkPaths = new Map();
const examples = byId('examples');
const workedButtons = [...examples.querySelectorAll('[data-worked]')];
const properties = byId('properties');
const component = byId('component');
const runButton = byId('solve');
const resultsRunButton = byId('results-solve');
const resetButton = byId('reset');
const addFluidZoneButton = byId('add-fluid-zone');
const unitSystem = byId('unit-system');
const resultData = byId('result-data');
const selectedRowJump = byId('jump-to-selected-row');
const inspectSelectedButton = byId('inspect-selected-result');
const backToResultsButton = byId('back-to-results');
const exportAllResults = byId('export-all-results');
const statusChip = byId('status-chip');
const solveStatus = byId('solve-status');
const titleInput = byId('project-title');
const newButton = byId('new-model');
const openButton = byId('open-model');
const saveButton = byId('save-model');
const fileInput = byId('model-file');
const maxProjectBytes = 1024 * 1024;
const toolButtons = [...byId('drawing-tools').querySelectorAll('[data-tool]')];
const toolbarMenus = [...document.querySelectorAll('.toolbar-menu')];
const editorShell = document.querySelector('.editor-shell');
const dockTabs = [...document.querySelectorAll('.dock-tabs [role="tab"]')];
const compactPanels = [...document.querySelectorAll('[data-compact-panel]')];
const workedDrawer = byId('worked-example');
const workedToggle = byId('worked-toggle');
const workedClose = byId('worked-close');
const resultPicker = byId('result-table');
const resultPanels = [...document.querySelectorAll('[data-result-panel]')];
const resultTables = new Map(['node', 'pipe'].map((kind) => [byId(`${kind}-results`), {
  kind, search: byId(`${kind}-search`), status: byId(`${kind}-search-status`),
  edit: byId(`edit-selected-${kind}-rows`),
  selectAll: byId(`select-all-${kind}-rows`), clear: byId(`clear-${kind}-row-selection`),
  selectedOnly: byId(`show-selected-${kind}-rows`),
  exportSelected: byId(`export-selected-${kind}-csv`),
  exportFiltered: byId(`export-filtered-${kind}-csv`),
  column: 0, ascending: true, rows: [],
}]));
const equipmentExportTables = new Map();
const resultCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const mapButtons = new Map();
const orificeDrafts = new WeakMap();
const minZoom = 0.15;
const maxZoom = 6;
const zoomStep = 1.25;
const view = { x: 0.5, y: 0.5, zoom: 1, fit: true, pan: false, snap: false, drawToScale: false, gridStepM: 3.048 };
const blueprint = { url: null, name: '', opacity: 0.45, scale: 1 };
const blueprintUploadBtn = byId('blueprint-upload-btn');
const blueprintFile = byId('blueprint-file');
const blueprintStatus = byId('blueprint-status');
const blueprintOpacity = byId('blueprint-opacity');
const blueprintOpacityVal = byId('blueprint-opacity-val');
const blueprintScale = byId('blueprint-scale');
const blueprintScaleVal = byId('blueprint-scale-val');
const blueprintClear = byId('blueprint-clear');
let schematicViewKey = null;
let storedSchematicView = null;
const gridDivisions = [32, 20];
const history = createHistoryStore();
let savedLayout = {};
let savedDrawingType = 'plan';
const linkCollections = ['pipes', 'pumps', 'prvs', 'bpvs', 'fcvs', 'orifices'];
const linkIdPrefixes = { pipes: 'P', pumps: 'PU', prvs: 'PRV', bpvs: 'BPV', fcvs: 'FCV', orifices: 'OR' };
let savedInputs = '';
let savedName = '';
let branchClipboard = null;
let drag = null;
let suppressMapClick = false;
let viewFrame = null;

const nodeNames = { reservoir: 'Reservoir', junction: 'Junction', hydrant: 'Fire hydrant',
  'top-up-tank': 'Top-up tank', 'pressurized-tank': 'Pressurized tank', 'fire-sprinkler': 'Fire sprinkler' };
const isTank = ({ type }) => type === 'top-up-tank' || type === 'pressurized-tank';
const isPressureNode = ({ type }) => type === 'junction' || type === 'hydrant' || type === 'fire-sprinkler';
const nodeDefaults = {
  reservoir: { headM: 30.48 },
  junction: { elevationM: 0, demandM3s: 0 },
  hydrant: { elevationM: 0, demandM3s: 0, fireFlowM3s: 1000 * 0.003785411784 / 60, hydrantStatus: 'closed' },
  'top-up-tank': { elevationM: 0, liquidDepthM: 3.048, surfacePressurePa: 0 },
  'pressurized-tank': { elevationM: 0, liquidDepthM: 0.9144, surfacePressurePa: 15 * pascalsPerPsi },
  'fire-sprinkler': { elevationM: 0, ratedFlowM3s: 0.000946353, ratedPressurePa: 15 * pascalsPerPsi },
};
const pipeDefaults = { diameterM: 0.1524, roughnessM: 0.000127 };
const tankFields = [
  ['Connection elevation', 'elevationM', 'length'],
  ['Liquid depth above connection', 'liquidDepthM', 'length', 0],
  ['Surface gauge pressure', 'surfacePressurePa', 'pressure'],
];
const fieldLists = {
  reservoir: [['Fixed head', 'headM', 'length']],
  'top-up-tank': tankFields,
  'pressurized-tank': [...tankFields.slice(0, 2), ['Gas pressure above liquid', 'surfacePressurePa', 'pressure', 0]],
  'fire-sprinkler': [['Elevation', 'elevationM', 'length'], ['Rated discharge', 'ratedFlowM3s', 'flow', 0],
    ['Gauge pressure at rated discharge', 'ratedPressurePa', 'pressure', 0]],
  junction: [['Elevation', 'elevationM', 'length'], ['Fixed demand', 'demandM3s', 'flow']],
  hydrant: [['Elevation', 'elevationM', 'length'], ['Normal demand', 'demandM3s', 'flow'], ['Fire test flow', 'fireFlowM3s', 'flow', 0]],
  pipe: [
    ['Length', 'lengthM', 'length', 0], ['Internal diameter', 'diameterM', 'diameter', 0],
    ['Wall roughness', 'roughnessM', 'roughness', 0],
    ['Minor-loss K', 'minorLossK', 'coefficient', 0],
  ],
  prv: [['Downstream gauge pressure', 'setPressurePa', 'pressure', 0],
    ['Internal diameter', 'diameterM', 'diameter', 0], ['Fully open loss K', 'minorLossK', 'coefficient', 0]],
  bpv: [['Upstream gauge pressure', 'setPressurePa', 'pressure', 0],
    ['Internal diameter', 'diameterM', 'diameter', 0], ['Fully open loss K', 'minorLossK', 'coefficient', 0]],
  fcv: [['Target flow', 'setFlowM3s', 'flow', 0],
    ['Internal diameter', 'diameterM', 'diameter', 0]],
  orifice: [['Orifice diameter', 'diameterM', 'diameter', 0],
    ['Discharge coefficient', 'dischargeCoefficient', 'coefficient', 0]],
};
const zoneColors = ['#9b4822', '#75478e', '#007d82', '#446a2e', '#2b5898', '#ab375f'];
const submergedTools = ['submerged-pump', 'vertical-pump'];
const pumpLinkTools = ['pump', 'fixed-rate-pump', ...submergedTools];
const linkSelectionTools = ['select-links', 'box-select-links'];
const isSubmerged = (link) => Object.hasOwn(link, 'inletElevationM');
const state = {
  example: null, model: null, layout: {}, drawingType: 'plan', name: '', exampleOpen: false,
  result: null, lastSolve: null, selected: null, hovered: null, units: 'us', revision: 0, solving: false,
  tool: 'select', linkStart: null, dirty: false, loadingReference: false,
  labelPreset: canvasViewDefaults.labelPreset, showFlowArrows: canvasViewDefaults.flowArrows, showMapChanges: false,
  selectedNodes: new Set(),
  selectedLinks: new Set(),
  workedExample: null,
};
const pumpStatus = {
  operating: 'Operating',
  'requires-throttling': 'Requires throttling',
  'outside-curve': 'Outside entered curve',
  'insufficient-head': 'Insufficient head',
  closed: 'Closed',
};
const valveStatus = {
  regulating: 'Regulating', 'fully-open': 'Fully open', closed: 'Closed',
  'cannot-regulate': 'Cannot regulate', 'target-unmet': 'Target unmet',
};
const linkNames = { pipe: 'Pipe', pump: 'Pump', prv: 'PRV', bpv: 'BPV', fcv: 'FCV', orifice: 'Orifice' };
const controlValves = {
  prv: { collection: 'prvs', setting: 'setPressurePa', actual: 'downstreamPressurePa',
    actualLabel: 'Actual downstream gauge pressure', location: 'outlet', label: 'Pressure-reducing valve' },
  bpv: { collection: 'bpvs', setting: 'setPressurePa', actual: 'upstreamPressurePa',
    actualLabel: 'Actual upstream gauge pressure', location: 'inlet', label: 'Back-pressure valve' },
  fcv: { collection: 'fcvs', setting: 'setFlowM3s', actual: 'flowM3s',
    actualLabel: 'Actual flow', label: 'Flow control valve' },
};

function networkLinks(model = state.model) {
  return linkCollections.flatMap((collection) => model[collection] ?? []);
}

function linkCollection(kind) {
  return controlValves[kind]?.collection ?? `${kind}s`;
}

function linkType(link) {
  if ('curve' in link || 'massFlowKgS' in link) return 'pump';
  if ('setFlowM3s' in link) return 'fcv';
  if ('dischargeCoefficient' in link) return 'orifice';
  if ('setPressurePa' in link) return state.model.bpvs?.includes(link) ? 'bpv' : 'prv';
  return 'pipe';
}

function element(tag, className, label) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (label !== undefined) node.textContent = label;
  return node;
}

function zoneName(id, zones = state.model.fluidZones) {
  return zones?.find((zone) => zone.id === id)?.name || (id ?? 'Default water');
}

function zoneColor(id) {
  const index = state.model.fluidZones?.findIndex((zone) => zone.id === id) ?? -1;
  return index < 0 ? null : zoneColors[index % zoneColors.length];
}

function renderZoneList() {
  const zones = state.model.fluidZones ?? [];
  const list = byId('zone-list');
  list.replaceChildren();
  addFluidZoneButton.disabled = false;
  const presetRow = element('div', 'fittings-add');
  const presetSelect = element('select');
  presetSelect.id = 'fluid-preset-select';
  presetSelect.setAttribute('aria-label', 'Standard fluid preset');
  for (const fluid of standardFluids) presetSelect.append(new Option(fluid.name, fluid.id));
  const addPresetBtn = element('button', 'quiet-button', 'Add preset');
  addPresetBtn.id = 'add-fluid-preset';
  addPresetBtn.type = 'button';
  addPresetBtn.addEventListener('click', () => {
    const fluid = standardFluidById.get(presetSelect.value);
    if (!fluid) return;
    const existing = state.model.fluidZones ?? [];
    const next = [...existing, {
      id: nextId(existing, 'Z'),
      name: fluid.name,
      densityKgM3: fluid.densityKgM3,
      kinematicViscosityM2s: fluid.kinematicViscosityM2s,
    }];
    commitHydraulicEdit([hydraulicChange(state.model, 'fluidZones', next)]);
    renderZoneList();
    renderInspector();
  });
  presetRow.append(presetSelect, addPresetBtn);
  list.append(presetRow);
  for (const zone of zones) {
    const group = element('fieldset', 'fluid-zone-card');
    const legend = element('legend', '', zoneName(zone.id));
    legend.style.color = zoneColor(zone.id);
    group.append(legend);
    for (const [key, title] of [['name', 'Name'], ['densityKgM3', 'Density (kg/m³)'],
      ['kinematicViscosityM2s', 'Kinematic viscosity (m²/s)']]) {
      const label = element('label', 'component-control', title);
      const input = element('input');
      input.required = true;
      input.value = zone[key] ?? '';
      if (key === 'name') input.maxLength = 80;
      else {
        input.type = 'number';
        input.step = 'any';
        input.min = key === 'densityKgM3' ? '1' : '0';
      }
      input.addEventListener('input', () => {
        const value = key === 'name' ? input.value : (Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : null);
        editHydraulicInput(input, zone, key, value);
        if (key === 'name') {
          legend.textContent = zoneName(zone.id);
          renderInspector();
        }
      });
      label.append(input);
      group.append(label);
    }
    const remove = element('button', 'quiet-button danger', 'Delete fluid zone');
    remove.type = 'button';
    remove.addEventListener('click', () => {
      const model = state.model;
      const assigned = [...model.nodes, ...networkLinks()].filter((item) => item.fluidZoneId === zone.id);
      if (assigned.length && !confirm(`Delete ${zoneName(zone.id)} and use default water for its ${assigned.length} assigned elements?`)) return;
      commitHydraulicEdit([
        hydraulicChange(model, 'fluidZones', zones.filter(({ id }) => id !== zone.id)),
        ...assigned.map((item) => hydraulicChange(item, 'fluidZoneId', missingField)),
      ]);
      renderZoneList();
      renderInspector();
    });
    group.append(remove);
    list.append(group);
  }
}

function zoneSelector(item) {
  const field = element('div', 'component-control link-zone');
  const label = element('label', '', 'Fluid zone');
  const select = element('select');
  select.id = 'element-fluid-zone';
  label.htmlFor = select.id;
  select.append(new Option('Default water', ''));
  for (const { id } of state.model.fluidZones ?? []) select.append(new Option(zoneName(id), id));
  select.value = item.fluidZoneId ?? '';
  select.addEventListener('change', () => {
    commitHydraulicEdit([hydraulicChange(item, 'fluidZoneId', select.value || missingField)]);
    renderInspector();
    byId('element-fluid-zone')?.focus({ preventScroll: true });
  });
  field.append(label, select);
  return field;
}

function setStatus(label, message, tone = '') {
  statusChip.textContent = label;
  statusChip.className = `status-chip ${tone}`;
  solveStatus.textContent = message;
  solveStatus.className = `solve-status ${tone}`;
  byId('results-empty').textContent = message;
  byId('results-stale-detail').textContent = tone === 'error' ? `The latest solve failed. ${message}`
    : label === 'Solving' ? 'Showing the last successful solve while the solver runs.'
      : 'Showing the last successful solve. Run the solver to update.';
}

function display(value, unit, digits = 2, signDisplay = 'negative') {
  return formatDisplay(state.units, value, unit, digits, signDisplay);
}

function unitLabel(name) {
  return units[state.units][name][0];
}

function bindInputDisplay(input, readValue, unit, scale) {
  const format = () => {
    input.value = formatInputReading(readValue(), unit, scale);
  };
  format();
  if (!twoDecimalInputs.has(unit)) return;
  input.addEventListener('focus', () => {
    const value = readValue();
    if (!input.validity.valid || !Number.isFinite(value)) return;
    input.value = String(value * scale);
    input.select();
  });
  input.addEventListener('blur', () => {
    if (input.validity.valid) format();
  });
}

function rgbColor(channels) {
  return `rgb(${channels.join(', ')})`;
}

function applyResultColor(element, quantity, value) {
  const active = colorOptions[quantity].checked && Number.isFinite(value);
  element.toggleAttribute(`data-${quantity}-scale`, active);
  if (!active) {
    element.style.removeProperty('--hydraulic-color');
    return;
  }
  const { stops } = hydraulicScales[quantity];
  const clamped = Math.max(stops[0][0], Math.min(value, stops.at(-1)[0]));
  const index = stops.findIndex(([limit], i) => i > 0 && clamped <= limit);
  const [start, low] = stops[index - 1];
  const [end, high] = stops[index];
  const fraction = (clamped - start) / (end - start);
  const channels = low.map((channel, i) => Math.round(channel + fraction * (high[i] - channel)));
  element.style.setProperty('--hydraulic-color', rgbColor(channels));
}

function renderColorLegends() {
  const result = state.result;
  const available = {
    pressure: result?.nodes.some(({ type, pressureGaugePa }) => type === 'junction' && Number.isFinite(pressureGaugePa)),
    velocity: result?.pipes.some(({ velocityMs }) => Number.isFinite(velocityMs)),
  };
  let visible = false;
  for (const [quantity, legend] of Object.entries(colorLegends)) {
    legend.hidden = !colorOptions[quantity].checked || !available[quantity];
    if (legend.hidden) continue;
    visible = true;
    const { title, stops } = hydraulicScales[quantity];
    const min = stops[0][0];
    const max = stops.at(-1)[0];
    const name = `${title} (${unitLabel(quantity)})`;
    legend.setAttribute('aria-label', name);
    legend.querySelector('.scale-title').textContent = name;
    const gradient = stops.map(([value, channels]) => `${rgbColor(channels)} ${100 * (value - min) / (max - min)}%`);
    legend.querySelector('.scale-ramp').style.background = `linear-gradient(90deg in srgb, ${gradient.join(', ')})`;
    const [lower, upper] = legend.querySelectorAll('.scale-endpoints span');
    const digits = state.units === 'si' ? (quantity === 'pressure' ? 1 : 2) : 0;
    lower.textContent = `${quantity === 'pressure' ? '≤' : ''}${display(min, quantity, digits)}`;
    upper.textContent = `≥${display(max, quantity, digits)}`;
  }
  colorTools.toggleAttribute('data-active-scale', Object.values(colorOptions).some((option) => option.checked));
  byId('map-color-legends').hidden = !visible;
}

function displayPercentChange(original, difference, unit, digits = 2) {
  // A reading that rounds to zero at this precision has no useful percentage change.
  if (display(original, unit, digits, 'exceptZero') === display(0, unit, digits)) return 'n/a';
  return `${display(100 * difference / Math.abs(original), 'coefficient', 2, 'exceptZero')} %`;
}

function place(button, x, y) {
  button.style.left = `${x}px`;
  button.style.top = `${y}px`;
}

function addMapButton(id, text, className, symbol) {
  const button = element('button', `map-button ${className}`);
  const caption = element('span', 'map-caption', id);
  if (symbol !== 'pipe') {
    const marker = element('span', 'map-symbol');
    if (symbol !== 'junction') marker.append(icon(symbol));
    button.append(marker);
  }
  button.append(caption);
  button.type = 'button';
  button.dataset.element = id;
  button.setAttribute('aria-label', text);
  button.addEventListener('click', () => chooseElement(id, true));
  mapButtons.set(id, button);
  mapLabels.append(button);
}

function buildMap() {
  const { nodes } = state.model;
  mapLabels.replaceChildren();
  mapButtons.clear();
  byId('map-empty').hidden = nodes.length !== 0;
  for (const node of nodes) {
    addMapButton(node.id, `${nodeNames[node.type]} ${node.id}`, `node-label ${node.type}`, node.type);
  }
  for (const link of networkLinks()) {
    const type = linkType(link);
    const label = link.column ? 'Vertical submerged pump' : isSubmerged(link) ? 'Submerged pump' : linkNames[type];
    const symbol = link.column ? 'vertical-pump' : isSubmerged(link) ? 'submerged-pump'
      : Object.hasOwn(link, 'massFlowKgS') ? 'fixed-rate-pump' : type;
    addMapButton(link.id, `${label} ${link.id}, ${link.from} to ${link.to}`, `pipe-label ${type}-label`, symbol);
  }
}

function schematicViewport() {
  const { width, height } = map.getBoundingClientRect();
  const nodeCount = state.model?.nodes.length ?? 0;
  const minWidth = Math.min(780, 490 + Math.max(0, nodeCount - 9) * 32);
  return drawingViewport(width, height, Math.max(minWidth, width));
}

function drawingViewport(width, height, worldWidth) {
  if (state.drawingType !== 'isometric') return { width, height, worldWidth, worldHeight: height };
  const elevations = new Map(state.model.nodes.map(({ id, elevationM }) =>
    [id, Number.isFinite(elevationM) ? elevationM : 0]));
  const datum = elevations.size ? Math.min(...elevations.values()) : 0;
  // Approximate plan span using typical pipe length and network size. This keeps the
  // elevation scale stable while nodes are repositioned on the schematic.
  const lengths = state.model.pipes.map(({ lengthM }) => lengthM)
    .filter((length) => Number.isFinite(length) && length >= 0.2).sort((a, b) => a - b);
  const typicalRun = lengths[Math.floor(lengths.length / 2)];
  const spanM = Math.max(2, typicalRun === undefined ? 20 : typicalRun * Math.sqrt(lengths.length));
  const riseById = new Map([...elevations].map(([id, elevation]) => [id, (elevation - datum) / spanM]));
  return { width, height, worldWidth, worldHeight: worldWidth, riseById };
}

function canvasPoint([x, y], { width, height, worldWidth, worldHeight }, camera = view) {
  return [width / 2 + (x - camera.x) * worldWidth * camera.zoom,
    height / 2 + (y - camera.y) * worldHeight * camera.zoom];
}

function projectPoint(position, viewport, camera = view, id) {
  const rise = viewport.riseById?.get(id) ?? 0;
  return canvasPoint(viewport.riseById ? isometricPoint(position, rise) : position, viewport, camera);
}

function canvasCoordinates([x, y], { width, height, worldWidth, worldHeight }) {
  return [view.x + (x - width / 2) / (worldWidth * view.zoom),
    view.y + (y - height / 2) / (worldHeight * view.zoom)];
}

function modelPoint(position, viewport, id) {
  const xy = canvasCoordinates(position, viewport);
  return viewport.riseById ? planPoint(xy, viewport.riseById.get(id) ?? 0) : xy;
}

function snapNodePoint(point, viewport, minimum = [0, 0], maximum = [1, 1]) {
  if (!view.snap) return point;
  const lower = viewport.riseById ? minimum : modelPoint([0, 0], viewport);
  const upper = viewport.riseById ? maximum : modelPoint([viewport.width, viewport.height], viewport);
  return point.map((value, axis) => {
    const divisions = viewport.riseById ? gridDivisions[0] : gridDivisions[axis];
    const first = Math.ceil(minimum[axis] * divisions);
    const last = Math.floor(maximum[axis] * divisions);
    if (first > last) return value;
    const low = Math.max(first, Math.ceil(lower[axis] * divisions));
    const high = Math.min(last, Math.floor(upper[axis] * divisions));
    const nearest = Math.round(value * divisions);
    return (low <= high ? Math.max(low, Math.min(high, nearest))
      : Math.max(first, Math.min(last, nearest))) / divisions;
  });
}

function drawSnapGrid(viewport) {
  if (viewport.riseById) {
    const [x, y] = projectPoint([0, 0], viewport);
    const [nextX, nextY] = projectPoint([1 / gridDivisions[0], 0], viewport);
    const width = 2 * (nextX - x);
    const height = 2 * (nextY - y);
    const pattern = svgElement('pattern', { id: 'snap-grid-pattern', patternUnits: 'userSpaceOnUse',
      x, y, width, height });
    pattern.append(svgElement('path', { d: `M0 0L${width} ${height}M0 ${height}L${width} 0`,
      fill: 'none', stroke: '#d8e6e8', 'stroke-width': 0.8 }));
    if (view.snap) {
      pattern.append(svgElement('circle', { cx: width / 2, cy: height / 2, r: 1, class: 'isometric-grid-dot' }));
    }
    const definitions = svgElement('defs');
    definitions.append(pattern);
    const grid = svgElement('rect', { width: viewport.width, height: viewport.height, fill: 'url(#snap-grid-pattern)' });
    return [definitions, grid];
  }
  const [x, y] = projectPoint([0, 0], viewport);
  const [nextX, nextY] = projectPoint(gridDivisions.map((divisions) => 1 / divisions), viewport);
  const radius = 1;
  const pattern = svgElement('pattern', { id: 'snap-grid-pattern', patternUnits: 'userSpaceOnUse',
    x: x - radius, y: y - radius, width: nextX - x, height: nextY - y });
  pattern.append(svgElement('circle', { cx: radius, cy: radius, r: radius, class: 'snap-grid-dot' }));
  const definitions = svgElement('defs');
  definitions.append(pattern);
  const grid = svgElement('rect', { width: viewport.width, height: viewport.height, fill: 'url(#snap-grid-pattern)' });
  return [definitions, grid];
}

function inViewport([x, y], width, height) {
  return x >= 0 && x <= width && y >= 0 && y <= height;
}

function sharePlanPosition(from, to) {
  return Boolean(from && to && from.every((value, axis) => Math.abs(value - to[axis]) < 1e-9));
}

function fitSchematic({ width, height, worldWidth, worldHeight, riseById }, camera = view) {
  const positions = Object.entries(state.layout).map(([id, position]) =>
    riseById ? isometricPoint(position, riseById.get(id)) : position);
  if (!positions.length) {
    Object.assign(camera, { x: 0.5, y: 0.5, zoom: Math.min(1, width / worldWidth) });
    return;
  }
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const [x, y] of positions) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const pad = Math.min(74, width * 0.15, height * 0.20);
  const zoomX = right > left ? (width - 2 * pad) / ((right - left) * worldWidth) : Infinity;
  const zoomY = bottom > top ? (height - 2 * pad) / ((bottom - top) * worldHeight) : Infinity;
  Object.assign(camera, { x: (left + right) / 2, y: (top + bottom) / 2,
    zoom: Math.max(minZoom, Math.min(1.5, zoomX, zoomY)) });
}

function updateViewControls() {
  zoomReadout.textContent = `${Math.round(view.zoom * 100)}%`;
  zoomOutButton.disabled = view.zoom <= minZoom;
  zoomInButton.disabled = view.zoom >= maxZoom;
  panButton.setAttribute('aria-pressed', String(view.pan));
  map.classList.toggle('pan-active', view.pan);
  snapButton.setAttribute('aria-pressed', String(view.snap));
  map.classList.toggle('snap-enabled', view.snap);
  updateScaleBar();
  undoButton.disabled = Boolean(drag?.moved) || !history.canUndo();
  redoButton.disabled = Boolean(drag?.moved) || !history.canRedo();
  copyButton.disabled = Boolean(drag?.moved) || !selectedNodeIds().size;
  pasteButton.disabled = Boolean(drag?.moved) || !branchClipboard;
  deleteSelectedNodesButton.disabled = Boolean(drag) || state.selectedNodes.size < 2;
  deleteSelectedLinksButton.disabled = Boolean(drag) || state.selectedLinks.size < 2;
  for (const button of layoutButtons) {
    const action = button.dataset.layoutAction;
    const available = action === 'riser' ? Boolean(selectedRiserNodes())
      : state.selectedNodes.size >= (action === 'align' ? 2 : 3);
    button.disabled = Boolean(drag?.moved) || !available;
  }
}

function zoomSchematic(multiplier, origin) {
  const viewport = schematicViewport();
  if (!(viewport.width && viewport.height)) return;
  const zoom = Math.max(minZoom, Math.min(maxZoom, view.zoom * multiplier));
  if (zoom === view.zoom) return;
  const point = origin ?? [viewport.width / 2, viewport.height / 2];
  const before = canvasCoordinates(point, viewport);
  view.fit = false;
  view.zoom = zoom;
  const after = canvasCoordinates(point, viewport);
  view.x += before[0] - after[0];
  view.y += before[1] - after[1];
  storeSchematicView();
  scheduleMapDraw();
}

function panSchematic(dx, dy) {
  const { worldWidth, worldHeight } = schematicViewport();
  view.fit = false;
  view.x -= dx / (worldWidth * view.zoom);
  view.y -= dy / (worldHeight * view.zoom);
  if (!drag) storeSchematicView();
  scheduleMapDraw();
}

function scheduleMapDraw() {
  if (viewFrame !== null) return;
  viewFrame = requestAnimationFrame(() => {
    viewFrame = null;
    drawMap();
  });
}

function schematicLabelBounds(element, origin, padding = 0) {
  const box = element.getBoundingClientRect();
  return { x: box.left - origin.left - padding, y: box.top - origin.top - padding,
    width: box.width + 2 * padding, height: box.height + 2 * padding };
}

function labelOverlap(box, occupied) {
  return occupied.reduce((sum, other) => sum +
    Math.max(0, Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x)) *
    Math.max(0, Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y)), 0);
}

function labelCrossesLink(box, paths) {
  const clearance = { x: box.x - 3, y: box.y - 3, width: box.width + 6, height: box.height + 6 };
  for (const [start, mid, end] of paths.values()) {
    if (segmentIntersectsBox(start, mid, clearance) || segmentIntersectsBox(mid, end, clearance)) return true;
  }
  return false;
}

function placeSchematicCaptions(anchors, occupied, { width, height, paths }) {
  for (const { caption, point: [x, y], normal } of anchors) {
    const w = caption.offsetWidth;
    const h = caption.offsetHeight;
    const sides = normal ? [normal, [-normal[0], -normal[1]], [1, 0], [-1, 0], [0, -1], [0, 1]]
      : [[0.7, -0.7], [0.7, 0.7], [-0.7, -0.7], [-0.7, 0.7], [1, 0], [-1, 0], [0, -1], [0, 1]];
    let best;
    let overlap = Infinity;
    for (const gap of [9, 21, 36, 55]) {
      for (const [nx, ny] of sides) {
        const reach = Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2 + gap;
        const box = { x: x + nx * reach - w / 2, y: y + ny * reach - h / 2, width: w, height: h };
        if (box.x < 2 || box.y < 2 || box.x + w > width - 2 || box.y + h > height - 2 ||
            labelCrossesLink(box, paths)) continue;
        const score = labelOverlap(box, occupied);
        if (score < overlap) {
          best = box;
          overlap = score;
        }
        if (!overlap) break;
      }
      if (!overlap) break;
    }
    caption.hidden = !best || overlap > 0;
    if (caption.hidden) continue;
    caption.style.left = `${caption.parentElement.offsetWidth / 2 + best.x - x}px`;
    caption.style.top = `${caption.parentElement.offsetHeight / 2 + best.y - y}px`;
    occupied.push({ x: best.x - 2, y: best.y - 2, width: w + 4, height: h + 4 });
  }
}

function drawSchematicAnnotations(layer, annotations, mode, occupied, { width, height, paths }) {
  const placedFlows = new Set();
  for (const { id, kind, text, secondary, x, y, direction, normal, negative, trend } of annotations) {
    const labelWidth = Math.max(text.length, secondary?.length ?? 0) * 7 + 12;
    const labelHeight = secondary ? 35 : 20;
    const offsets = [[0, direction * 29], [0, -direction * 29], [0, direction * 49], [0, -direction * 49],
      [46, direction * 27], [-46, direction * 27], [46, -direction * 27], [-46, -direction * 27],
      [0, direction * 72], [0, -direction * 72], [61, direction * 47], [-61, direction * 47],
      [61, -direction * 47], [-61, -direction * 47], [0, direction * 94], [0, -direction * 94],
      [88, direction * 58], [-88, direction * 58], [88, -direction * 58], [-88, -direction * 58]];
    if (normal) {
      const [nx, ny] = normal;
      const gap = Math.abs(nx) * labelWidth / 2 + Math.abs(ny) * labelHeight / 2 + 11;
      const nearPipe = [];
      for (const extra of [0, 20, 40, 65, 93]) {
        const reach = gap + extra;
        for (const along of [0, -27, 27, -56, 56]) {
          nearPipe.push([nx * reach - ny * along, ny * reach + nx * along],
            [-nx * reach - ny * along, -ny * reach + nx * along]);
        }
      }
      offsets.unshift(...nearPipe);
    }
    let best;
    let leastOverlap = Infinity;
    for (const [dx, dy] of offsets) {
      const left = Math.max(3, Math.min(width - labelWidth - 3, x + dx - labelWidth / 2));
      const top = Math.max(3, Math.min(height - labelHeight - 3, y + dy - labelHeight / 2));
      const box = { x: left, y: top, width: labelWidth, height: labelHeight };
      const overlap = labelOverlap(box, occupied) + (labelCrossesLink(box, paths) ? labelWidth * labelHeight : 0);
      if (overlap < leastOverlap) {
        best = box;
        leastOverlap = overlap;
      }
      if (overlap === 0) break;
    }
    if (kind === 'flow' && leastOverlap > 0) continue;
    if (kind === 'flow') placedFlows.add(id);
    const { x: left, y: top, width: w, height: h } = best;
    occupied.push({ x: left - 2, y: top - 2, width: w + 4, height: h + 4 });
    const group = svgElement('g', {
      class: `result-annotation ${kind}${negative ? ' negative' : ''}${kind === 'flow' && isSelected(id) ? ' selected-annotation' : ''}`,
      ...(kind === 'riser' ? { 'data-elevation-label': 'riser', 'data-elevation-element': id }
        : { 'data-result-element': id, 'data-result-kind': kind, 'data-result-mode': mode }),
    });
    if (trend) group.setAttribute('data-change-trend', trend);
    const center = left + w / 2;
    const edge = y < top ? top : top + h;
    const length = Math.hypot(center - x, edge - y);
    if (length > 14) {
      const fraction = Math.min(0.75, (kind === 'flow' ? 3 : 15) / length);
      group.append(svgElement('line', { x1: x + (center - x) * fraction, y1: y + (edge - y) * fraction,
        x2: center, y2: edge, class: 'annotation-leader' }));
    }
    group.append(svgElement('rect', { x: left, y: top, width: w, height: h, rx: 4 }));
    const reading = svgElement('text', { x: center, y: top + 14, 'text-anchor': 'middle', class: 'map-reading' });
    reading.textContent = text;
    group.append(reading);
    if (secondary) {
      const detail = svgElement('text', { x: center, y: top + 29, 'text-anchor': 'middle',
        class: 'map-reading annotation-secondary' });
      detail.textContent = secondary;
      group.append(detail);
    }
    layer.append(group);
  }
  return placedFlows;
}

function schematicFlow(flow) {
  const [unit, scale] = units[state.units].flow;
  const converted = flow * scale;
  const value = Math.abs(flow) < 1e-9 ? '0.00'
    : Math.abs(converted) < 0.005 ? converted.toExponential(1) : display(flow, 'flow');
  return `${value} ${unit}`;
}

function mapChangesAvailable() {
  return Boolean(state.workedExample?.original && state.workedExample.whatIf);
}

function activeLabelMode() {
  return state.showMapChanges && mapChangesAvailable() ? 'change' : state.labelPreset;
}

function schematicChange(original, difference, unit) {
  const unitDifference = () => display(difference, unit, 2, 'exceptZero');
  const text = mapChangeFormat.value === 'percent' ? displayPercentChange(original, difference, unit)
    : `${unitDifference()} ${unitLabel(unit)}`;
  const sign = (text === 'n/a' ? unitDifference() : text)[0];
  const trend = sign === '+' ? 'increase' : sign === '-' ? 'decrease' : 'unchanged';
  return { text, trend };
}

function drawMap() {
  const viewport = schematicViewport();
  const { width, height } = viewport;
  if (!width || !height || !state.model) return;
  hideMapTooltip();
  mapLinkPaths.clear();
  if (view.fit) fitSchematic(viewport);
  updateViewControls();
  drawSchematic({
    ...viewport, surface: map, svg: diagram, buttons: mapButtons, camera: view,
    paths: mapLinkPaths, gesture: drag, hovered: state.hovered,
  });
  if (!drag) storeSchematicView();
}

function drawSchematic(scene) {
  const { width, height, svg, buttons, camera, gesture, surface } = scene;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const tanks = svgElement('g');
  const lines = svgElement('g');
  const readings = svgElement('g');
  const mode = activeLabelMode();
  const showChanges = mode === 'change';
  const annotations = state.result && mode !== 'ids' ? [] : null;
  const occupied = [];
  const anchors = [];
  const riserAnnotations = [];
  const riserEndpoints = new Set();
  const riserNodeCaptions = [];
  const nodeElevations = new Map();
  const riserHeights = new Map();
  const originalPipes = showChanges
    ? new Map(state.workedExample.original.pipes.map((pipe) => [pipe.id, pipe])) : null;
  const originalPressures = showChanges
    ? new Map(state.workedExample.original.nodes.filter(isPressureNode)
      .map(({ id, pressureGaugePa }) => [id, pressureGaugePa])) : null;
  const solvedPressures = new Map((colorOptions.pressure.checked ? state.result?.nodes ?? [] : [])
    .filter(isPressureNode).map(({ id, pressureGaugePa }) => [id, pressureGaugePa]));

  const planPositions = new Map();
  const points = new Map(state.model.nodes.map((node) => {
    const { id } = node;
    const elevationM = riserSourceElevation(node);
    if (elevationLabels.checked && Number.isFinite(elevationM)) nodeElevations.set(id, elevationM);
    const dragging = gesture?.members?.has(id) && gesture.moved;
    const position = dragging ? gesture.preview?.get(id) ?? state.layout[id] : state.layout[id];
    planPositions.set(id, position);
    const point = projectPoint(position, scene, camera, id);
    const button = buttons.get(id);
    applyResultColor(button, 'pressure', solvedPressures.get(id));
    button.classList.toggle('drag-target', Boolean(dragging));
    button.classList.toggle('drop-blocked', Boolean(dragging && gesture.blocked));
    button.classList.toggle('box-preview', Boolean(gesture?.boxMembers?.has(id)));
    button.classList.toggle('flowing', node.type === 'hydrant' && node.hydrantStatus === 'flowing');
    button.hidden = !inViewport(point, width, height);
    place(button, ...point);
    return [id, point];
  }));
  const solvedLinks = state.result ? new Map(networkLinks(state.result).map(
    (link) => [link.id, link],
  )) : new Map();
  if (annotations && nodeLabels.checked && (showChanges || mode === 'hgl' || mode === 'flow-pressure')) {
    const showHead = mode === 'hgl';
    const unit = showHead ? 'length' : 'pressure';
    for (const { id, type, pressureGaugePa, headM } of state.result.nodes) {
      if (!showHead && !isPressureNode({ type })) continue;
      const originalPressure = originalPressures?.get(id);
      const value = showChanges ? pressureGaugePa - originalPressure : showHead ? headM : pressureGaugePa;
      const [x, y] = points.get(id);
      if (!Number.isFinite(value) || !inViewport([x, y], width, height)) continue;
      const reading = showChanges ? schematicChange(originalPressure, value, 'pressure')
        : { text: `${display(value, unit)} ${unitLabel(unit)}`, negative: !showHead && value < 0 };
      annotations.push({ id, kind: showHead ? 'head' : 'pressure', ...reading, x, y, direction: y < height / 2 ? 1 : -1 });
    }
  }
  const submergedPositions = new Map();
  const submergedByTank = Map.groupBy((state.model.pumps ?? []).filter(isSubmerged), (pump) => pump.from);
  for (const [tank, pumps] of submergedByTank) {
    const [x, y] = points.get(tank);
    const boxWidth = Math.min(width - 4, Math.max(58, pumps.length * 46 + 12));
    const tankVisible = inViewport([x, y], width, height);
    const center = tankVisible ? Math.max(boxWidth / 2 + 2, Math.min(width - boxWidth / 2 - 2, x)) : x;
    const markerXs = pumps.map((_, i) =>
      center + (i - (pumps.length - 1) / 2) * Math.min(46, (boxWidth - 12) / pumps.length));
    const clearance = (markerY) => {
      if (markerY < 20 || markerY > height - 20) return -1;
      let nearest = Infinity;
      for (const [id, [otherX, otherY]] of points) {
        if (id === tank) continue;
        for (const markerX of markerXs) nearest = Math.min(nearest, Math.hypot(otherX - markerX, otherY - markerY));
      }
      return nearest;
    };
    const below = y + 34;
    const above = y - 34;
    const markerY = clearance(below) >= Math.min(40, clearance(above)) ? below : above;
    const top = Math.min(y, markerY) - 20;
    tanks.append(svgElement('rect', { x: center - boxWidth / 2, y: top, width: boxWidth,
      height: 74, rx: 7, class: 'tank-envelope' }));
    for (const [i, pump] of pumps.entries()) {
      const point = [markerXs[i], markerY];
      const button = buttons.get(pump.id);
      button.hidden = !inViewport(point, width, height);
      place(button, ...point);
      submergedPositions.set(pump.id, point);
    }
  }
  const groups = new Map();
  for (const pipe of networkLinks()) {
    const key = [pipe.from, pipe.to].sort().join('/');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(pipe);
  }
  for (const pipes of groups.values()) {
    for (const [index, pipe] of pipes.entries()) {
      const bend = (index - (pipes.length - 1) / 2) * 34;
      const submergedPosition = submergedPositions.get(pipe.id);
      const solved = solvedLinks.get(pipe.id);
      const baseline = originalPipes?.get(pipe.id);
      const originalFlow = baseline && baseline.from === pipe.from && baseline.to === pipe.to
        ? baseline.flowM3s : undefined;
      const from = planPositions.get(pipe.from);
      const to = planPositions.get(pipe.to);
      const stacked = !submergedPosition && sharePlanPosition(from, to);
      if (elevationLabels.checked && stacked && linkType(pipe) === 'pipe') {
        const height = nodeElevations.get(pipe.to) - nodeElevations.get(pipe.from);
        if (Number.isFinite(height) && height !== 0) {
          riserHeights.set(pipe.id, height);
          riserEndpoints.add(pipe.from);
          riserEndpoints.add(pipe.to);
        }
      }
      drawPipe(lines, annotations, occupied, pipe, submergedPosition ?? points.get(pipe.from), points.get(pipe.to),
        stacked ? 0 : bend, { solved, mode, originalFlow, stacked }, scene);
    }
  }
  const origin = surface.getBoundingClientRect();
  const flowIds = new Set(annotations?.filter(({ kind }) => kind === 'flow').map(({ id }) => id));
  const flowCaptions = [];
  for (const button of buttons.values()) {
    const isNode = button.classList.contains('node-label');
    const id = button.dataset.element;
    const caption = button.querySelector('.map-caption');
    const showId = isNode ? nodeLabels.checked : linkLabels.checked;
    const elevation = nodeElevations.get(id);
    const hasElevation = Number.isFinite(elevation);
    const elevationText = hasElevation ? `z ${display(elevation, 'length')} ${unitLabel('length')}` : '';
    caption.textContent = [showId ? id : '', elevationText].filter(Boolean).join(' · ');
    if (hasElevation) caption.dataset.elevationLabel = 'node';
    else delete caption.dataset.elevationLabel;
    const riserHeight = riserHeights.get(id);
    caption.hidden = button.hidden || Number.isFinite(riserHeight) || (!showId && !hasElevation);
    if (button.hidden) continue;
    const point = [parseFloat(button.style.left), parseFloat(button.style.top)];
    const symbol = button.querySelector('.map-symbol');
    if (symbol) occupied.push(schematicLabelBounds(symbol, origin, 3));
    const path = scene.paths.get(id);
    const normal = path && pipeLabelNormal(path[0], path[2]);
    if (Number.isFinite(riserHeight)) {
      const [x, y] = path[1];
      const delta = display(riserHeight, 'length', 2, 'exceptZero');
      riserAnnotations.push({ id, kind: 'riser', text: `${showId ? `${id} · ` : ''}Δz ${delta} ${unitLabel('length')}`,
        x, y, direction: y < height / 2 ? 1 : -1, normal });
    }
    if (caption.hidden) continue;
    const placement = { caption, point, normal };
    if (riserEndpoints.has(id)) riserNodeCaptions.push(placement);
    else if (flowIds.has(id)) flowCaptions.push(placement);
    else anchors.push(placement);
  }
  if (riserAnnotations.length) drawSchematicAnnotations(readings, riserAnnotations, mode, occupied, scene);
  placeSchematicCaptions(riserNodeCaptions, occupied, scene);
  placeSchematicCaptions(anchors, occupied, scene);
  if (annotations) {
    const placedFlows = drawSchematicAnnotations(readings, annotations, mode, occupied, scene);
    const fallback = flowCaptions.filter(({ caption }) => {
      caption.hidden = placedFlows.has(caption.parentElement.dataset.element);
      return !caption.hidden;
    });
    placeSchematicCaptions(fallback, occupied, scene);
  }
  svg.replaceChildren(tanks, lines, readings);
  if (svg === diagram && (camera.snap || state.drawingType === 'isometric')) svg.prepend(...drawSnapGrid(scene));
  if (svg === diagram && blueprint.url) svg.prepend(drawBlueprintOverlay(scene));
  if (gesture?.box) svg.append(svgElement('rect', { ...gesture.box, class: 'selection-box' }));
}

function drawBlueprintOverlay(scene) {
  const half = 0.5 * blueprint.scale;
  const [x1, y1] = projectPoint([0.5 - half, 0.5 - half], scene, scene.camera);
  const [x2, y2] = projectPoint([0.5 + half, 0.5 + half], scene, scene.camera);
  return svgElement('image', {
    href: blueprint.url,
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.max(1, Math.abs(x2 - x1)),
    height: Math.max(1, Math.abs(y2 - y1)),
    opacity: blueprint.opacity,
    preserveAspectRatio: 'xMidYMid meet',
    class: 'blueprint-image',
  });
}

function syncBlueprintControls() {
  const hasImage = Boolean(blueprint.url);
  if (blueprintStatus) blueprintStatus.textContent = hasImage ? blueprint.name : 'No image loaded';
  if (blueprintOpacity) blueprintOpacity.disabled = !hasImage;
  if (blueprintScale) blueprintScale.disabled = !hasImage;
  if (blueprintClear) blueprintClear.disabled = !hasImage;
  if (blueprintOpacityVal) blueprintOpacityVal.textContent = `${Math.round(blueprint.opacity * 100)}%`;
  if (blueprintScaleVal) blueprintScaleVal.textContent = `${Math.round(blueprint.scale * 100)}%`;
}

function pipeLabelNormal(start, end) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const distance = Math.hypot(dx, dy);
  return distance ? [dy / distance, -dx / distance] : [0, -1];
}

function drawPipe(layer, annotations, arrowBounds, link, start, end, bend, { solved, mode, originalFlow, stacked }, scene) {
  const { width, height, buttons, paths, gesture, hovered } = scene;
  const { id, from, to } = link;
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const distance = Math.hypot(dx, dy) || 1;
  const offset = bend * (from < to ? 1 : -1);
  const mid = [(start[0] + end[0]) / 2 - dy / distance * offset,
    (start[1] + end[1]) / 2 + dx / distance * offset];
  paths.set(id, [start, mid, end]);
  const labelOffset = mid[1] > height * 0.55 ? 18 : -18;
  const visible = inViewport(mid, width, height);
  const button = buttons.get(id);
  const boxPreview = gesture?.boxKind === 'links' && gesture.boxMembers?.has(id);
  button.classList.toggle('box-preview', Boolean(boxPreview));
  if (!isSubmerged(link)) {
    button.hidden = !visible;
    place(button, ...mid);
  }
  const selected = isSelected(id);
  const type = linkType(link);
  const linkColor = { pipe: '#527681', pump: '#665084', prv: '#8b591b', bpv: '#315381', fcv: '#4f712b',
    orifice: '#943d56' };
  const group = svgElement('g', { 'data-link-id': id, class: selected ? 'link selected-link' : 'link' });
  const isRiser = stacked && scene.riseById && Math.abs(dy) > 1e-6;
  if (isRiser) group.setAttribute('data-vertical-riser', '');
  group.classList.toggle('hovered-link', hovered === id);
  group.style.color = selected ? '#006457' : zoneColor(link.fluidZoneId) ?? linkColor[type];
  if (type === 'pipe') applyResultColor(group, 'velocity', Math.abs(solved?.velocityMs));
  const collapsed = stacked && !isRiser;
  const d = collapsed
    ? `M${mid[0] - 10},${mid[1]} a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0`
    : `M${start[0]},${start[1]} L${mid[0]},${mid[1]} L${end[0]},${end[1]}`;
  if (collapsed) group.setAttribute('data-stacked-link', '');
  if (selected || boxPreview) {
    group.append(svgElement('path', { d, class: boxPreview ? 'link-halo box-preview-halo' : 'link-halo' }));
  }
  group.append(svgElement('path', { d, class: 'link-line' }), svgElement('path', { d, class: 'link-hit' }));
  layer.append(group);
  const flow = solved?.flowM3s;
  const showChanges = mode === 'change';
  const annotationFlow = showChanges ? flow - originalFlow : flow;
  if (visible && annotations && linkLabels.checked && mode !== 'hgl' && Number.isFinite(annotationFlow) &&
      (type === 'pipe' || (mode === 'flow-pressure' && selected))) {
    const reading = showChanges ? schematicChange(originalFlow, annotationFlow, 'flow') : { text: schematicFlow(flow) };
    if (mode === 'flow-velocity' && Number.isFinite(solved.velocityMs)) {
      reading.secondary = `${display(Math.abs(solved.velocityMs), 'velocity', 3)} ${unitLabel('velocity')}`;
    }
    if (mode === 'flow-head-loss' && Number.isFinite(solved.headLossM)) {
      reading.secondary = `${display(solved.headLossM, 'length', 3)} ${unitLabel('length')}`;
    }
    annotations.push({ id, kind: 'flow', ...reading, text: `${id} · ${reading.text}`,
      x: mid[0], y: mid[1], direction: -Math.sign(labelOffset), normal: pipeLabelNormal(start, end) });
  }
  if (!Number.isFinite(flow) || Math.abs(flow) < 1e-9) return;
  group.setAttribute('data-flow-direction', flow > 0 ? 'forward' : 'reverse');
  if (!state.showFlowArrows) return;

  const target = flow > 0 ? end : start;
  const length = Math.hypot(target[0] - mid[0], target[1] - mid[1]);
  if (length < 13) return;
  const fraction = Math.max(0, Math.min(0.46, 50 / length, 1 - 22 / length));
  const x = mid[0] + (target[0] - mid[0]) * fraction;
  const y = mid[1] + (target[1] - mid[1]) * fraction;
  const angle = Math.atan2(target[1] - mid[1], target[0] - mid[0]);
  arrowBounds.push({ x: x - 9, y: y - 9, width: 18, height: 18 });
  group.append(svgElement('path', { d: 'M-7,-4 L0,0 L-7,4', class: 'flow-arrow',
    transform: `translate(${x} ${y}) rotate(${angle * 180 / Math.PI})` }));
}

function exportSchematicSvg(name) {
  const viewport = schematicViewport();
  const width = Math.max(960, Math.ceil(viewport.width));
  const height = Math.max(600, Math.ceil(viewport.height));
  const surface = element('div', 'network-map');
  Object.assign(surface.style, { position: 'fixed', left: '-10000px', top: '0', visibility: 'hidden',
    width: `${width}px`, height: `${height}px` });
  const svg = svgElement('svg', { class: 'schematic-geometry' });
  const buttons = new Map([...mapButtons].map(([id, button]) => [id, button.cloneNode(true)]));
  for (const button of buttons.values()) button.classList.remove('hovered', 'pipe-start');
  surface.append(svg, ...buttons.values());
  document.body.append(surface);
  try {
    const camera = {};
    const scene = { ...drawingViewport(width, height, width), surface, svg, buttons, camera, paths: new Map() };
    fitSchematic(scene, camera);
    drawSchematic(scene);
    svg.querySelectorAll('.link-hit').forEach((hit) => hit.remove());
    // Resolve the editor's stylesheet and hydraulic colors into native SVG attributes.
    for (const shape of svg.querySelectorAll('path, rect, line, text')) {
      const style = getComputedStyle(shape);
      const properties = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray'];
      if (shape.localName === 'text') properties.push('font-family', 'font-size', 'font-weight', 'paint-order');
      for (const property of properties) shape.setAttribute(property, style.getPropertyValue(property));
    }

    const origin = surface.getBoundingClientRect();
    const markers = svgElement('g');
    for (const button of buttons.values()) {
      if (!button.hidden) markers.append(schematicSvgMarker(button, origin));
    }
    svg.append(markers);
    const legendHeight = appendSvgColorLegends(svg, height);
    const title = svgElement('title');
    title.textContent = `${name} schematic`;
    svg.prepend(title, svgElement('rect', { width, height: height + legendHeight, fill: '#f7fafb' }));
    svg.setAttribute('viewBox', `0 0 ${width} ${height + legendHeight}`);
    svg.setAttribute('width', width);
    svg.setAttribute('height', height + legendHeight);
    return new XMLSerializer().serializeToString(svg);
  } finally {
    surface.remove();
  }
}

async function rasterizeSchematic(svg) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // Double the schematic resolution for reports, within common canvas size limits.
    const scale = Math.min(2, 4096 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = element('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is unavailable.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('The browser could not encode the PNG.');
    return new Uint8Array(await png.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

function schematicSvgMarker(button, origin) {
  const group = svgElement('g', { 'data-element': button.dataset.element });
  const marker = button.querySelector('.map-symbol');
  if (marker) {
    const style = getComputedStyle(marker);
    const position = schematicLabelBounds(marker, origin);
    const rx = Math.min(position.height / 2, parseFloat(style.borderTopLeftRadius) || 0);
    if (button.hasAttribute('data-pressure-scale')) {
      group.setAttribute('data-pressure-scale', '');
      group.append(svgElement('rect', { ...position, rx, fill: 'none',
        stroke: button.style.getPropertyValue('--hydraulic-color'), 'stroke-width': 5 }));
    }
    group.append(svgElement('rect', { ...position, rx, fill: style.backgroundColor,
      stroke: style.borderTopColor, 'stroke-width': style.borderTopWidth }));
    const iconSvg = marker.querySelector('svg');
    if (iconSvg) {
      const symbol = iconSvg.cloneNode(true);
      for (const [key, value] of Object.entries(schematicLabelBounds(iconSvg, origin))) symbol.setAttribute(key, value);
      symbol.setAttribute('stroke', style.color);
      group.append(symbol);
    }
  }
  const caption = button.querySelector('.map-caption');
  if (caption.hidden) return group;
  const { x, y, width, height } = schematicLabelBounds(caption, origin);
  const captionStyle = getComputedStyle(caption);
  group.append(svgElement('rect', { x, y, width, height, rx: 3, fill: captionStyle.backgroundColor }));
  const label = svgElement('text', { x: x + width / 2, y: y + height / 2, 'text-anchor': 'middle',
    'dominant-baseline': 'central', fill: captionStyle.color, 'font-family': captionStyle.fontFamily,
    'font-size': captionStyle.fontSize, 'font-weight': captionStyle.fontWeight });
  label.textContent = caption.textContent;
  if (caption.dataset.elevationLabel) label.setAttribute('data-elevation-label', caption.dataset.elevationLabel);
  group.append(label);
  return group;
}

function appendSvgColorLegends(svg, top) {
  const active = Object.entries(colorLegends).filter(([, legend]) => !legend.hidden);
  for (const [index, [quantity, legend]] of active.entries()) {
    const { stops } = hydraulicScales[quantity];
    const min = stops[0][0];
    const max = stops.at(-1)[0];
    const gradientId = `scale-${quantity}`;
    const gradient = svgElement('linearGradient', { id: gradientId });
    for (const [value, channels] of stops) {
      gradient.append(svgElement('stop', { offset: (value - min) / (max - min), 'stop-color': rgbColor(channels) }));
    }
    const definitions = svgElement('defs');
    definitions.append(gradient);
    svg.append(definitions);
    const x = 24 + index * 228;
    const group = svgElement('g', { 'data-color-legend': quantity, fill: '#25454b',
      'font-family': 'system-ui, sans-serif', 'font-size': 12 });
    const title = svgElement('text', { x, y: top + 15, 'font-weight': 650 });
    title.textContent = legend.querySelector('.scale-title').textContent;
    group.append(title, svgElement('rect', { x, y: top + 22, width: 200, height: 7, rx: 3,
      fill: `url(#${gradientId})` }));
    const endpoints = legend.querySelectorAll('.scale-endpoints span');
    for (const [end, text] of endpoints.entries()) {
      const label = svgElement('text', { x: x + end * 200, y: top + 45, 'text-anchor': end ? 'end' : 'start' });
      label.textContent = text.textContent;
      group.append(label);
    }
    svg.append(group);
  }
  return active.length ? 60 : 0;
}

function updateSelection() {
  if (!state.model) return;
  for (const button of mapLabels.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(isSelected(button.dataset.element)));
    button.classList.toggle('pipe-start', button.dataset.element === state.linkStart);
    button.classList.toggle('negative',
      state.result?.diagnostics.negativePressureNodes.includes(button.dataset.element) ?? false);
  }
  for (const row of resultData.querySelectorAll('tr[data-element]')) {
    row.classList.toggle('selected', isSelected(row.dataset.element));
    row.querySelector('button').disabled = !mapButtons.has(row.dataset.element);
  }
  for (const tableView of resultTables.values()) {
    const { kind, rows } = tableView;
    const eligible = new Set((kind === 'node'
      ? state.model.nodes.filter(({ type }) => type === 'junction') : state.model.pipes).map(({ id }) => id));
    const group = kind === 'node' ? state.selectedNodes : state.selectedLinks;
    for (const { id, checkbox } of rows) {
      if (!checkbox) continue;
      checkbox.disabled = !eligible.has(id);
      checkbox.checked = !checkbox.disabled && group.has(id);
    }
    updateResultSelectionActions(tableView);
  }
  const selected = state.selected && selectedModelElement();
  selectedRowJump.disabled = !selectedResultRow(selected);
  inspectSelectedButton.disabled = !selected;
  drawMap();
}

function isSelected(id) {
  return id === state.selected || state.selectedNodes.has(id) || state.selectedLinks.has(id);
}

function resultRow(id) {
  return resultData.querySelector(`tr[data-element="${CSS.escape(id)}"]`);
}

function selectedResultRow(selected = state.selected && selectedModelElement()) {
  return resultRowForElement(selected);
}

function resultRowForElement(selected) {
  if (!state.lastSolve?.elements.has(selected)) return null;
  const row = resultRow(selected.id);
  return row && !row.closest('[data-result-panel]').hidden ? row : null;
}

function setHoveredElement(id) {
  if (id === state.hovered) return;
  hideMapTooltip();
  for (const [elementId, hovered] of [[state.hovered, false], [id, true]]) {
    if (!elementId) continue;
    mapButtons.get(elementId)?.classList.toggle('hovered', hovered);
    diagram.querySelector(`[data-link-id="${CSS.escape(elementId)}"]`)?.classList.toggle('hovered-link', hovered);
    diagram.querySelector(`[data-result-element="${CSS.escape(elementId)}"][data-result-kind="flow"]`)
      ?.classList.toggle('hovered-annotation', hovered);
    diagram.querySelector(`[data-elevation-element="${CSS.escape(elementId)}"]`)
      ?.classList.toggle('hovered-annotation', hovered);
    resultRow(elementId)?.classList.toggle('hovered', hovered);
  }
  state.hovered = id;
}

function hideMapTooltip() {
  mapTooltip.hidden = true;
}

function mapResultReadings(type, solved, solver) {
  if (type === 'pump') return [
    ['Flow', solved.flowM3s, 'flow'],
    [solved.columnHeadLossM === undefined ? 'Head added' : 'Bowl head', solved.headGainM, 'length'],
    ['Discharge gauge pressure', solved.dischargePressurePa, 'pressure'],
  ];
  if (type === 'fcv') return [
    ['Actual flow', solved.flowM3s, 'flow'],
    ['Target flow', solved.setFlowM3s, 'flow'],
    ['Head difference', solved.headDropM, 'length'],
  ];
  const valve = controlValves[type];
  if (valve) return [
    [type === 'prv' ? 'Outlet gauge pressure' : 'Inlet gauge pressure', solved[valve.actual], 'pressure'],
    ['Pressure setpoint', solved.setPressurePa, 'pressure'],
    ['Flow', solved.flowM3s, 'flow', 3],
  ];
  if (type === 'orifice') return [
    ['Flow', solved.flowM3s, 'flow'],
    ['Pressure drop', solved.pressureDropPa, 'pressure', 3],
    ['Required diameter', solved.requiredDiameterM, 'diameter', 3],
    ['Head loss', solved.headLossM, 'length', 3],
  ];
  return basicResultReadings(type === 'pipe' ? null : solved, type === 'pipe' ? solved : null, solver);
}

function showMapTooltip(id, event) {
  if (!hoverTooltips.checked || !id || drag || view.pan || event.buttons ||
      !['select', 'select-links'].includes(state.tool)) {
    hideMapTooltip();
    return;
  }
  if (mapTooltip.hidden || mapTooltip.dataset.previewId !== id) {
    const input = state.model.nodes.find((node) => node.id === id) ?? networkLinks().find((link) => link.id === id);
    if (!input) return;
    const type = input.type ?? linkType(input);
    const collection = input.type ? 'nodes' : linkCollection(type);
    const snapshot = state.lastSolve;
    const result = snapshot?.elements.has(input) ? snapshot.result : null;
    const solved = result?.[collection]?.find((entry) => entry.id === id);
    const readings = solved ? mapResultReadings(type, solved, result.solver)
      .filter(([, value]) => Number.isFinite(value)).slice(0, 3) : [];
    const status = type === 'pump' ? pumpStatus[solved?.status] : controlValves[type] && valveStatus[solved?.status];
    const hasResults = readings.length > 0 || Boolean(status);
    const title = element('strong', '', id);
    const stale = hasResults && result !== state.result;
    mapTooltip.replaceChildren(title);
    if (!hasResults || stale) {
      mapTooltip.append(element('span', 'tooltip-note', stale ? 'Out of date' : 'No solved results'));
    }
    if (hasResults) {
      const values = element('dl');
      for (const [label, value, unit, digits] of readings) {
        values.append(element('dt', '', label), element('dd', '', `${display(value, unit, digits)} ${unitLabel(unit)}`));
      }
      if (status) values.append(element('dt', '', 'Status'), element('dd', 'tooltip-status', status));
      mapTooltip.append(values);
    }
    mapTooltip.toggleAttribute('data-stale', stale);
    mapTooltip.dataset.previewId = id;
    mapTooltip.hidden = false;
  }
  const bounds = map.getBoundingClientRect();
  const x = event.clientX - bounds.left;
  const y = event.clientY - bounds.top;
  const width = mapTooltip.offsetWidth;
  const height = mapTooltip.offsetHeight;
  const offset = 12;
  const left = x + offset + width <= bounds.width ? x + offset : x - width - offset;
  const top = y + offset + height <= bounds.height ? y + offset : y - height - offset;
  place(mapTooltip, Math.max(6, Math.min(bounds.width - width - 6, left)),
    Math.max(6, Math.min(bounds.height - height - 6, top)));
}

function bindHover(container, selector, preview) {
  const elementId = (target) => {
    const item = target?.closest?.(selector);
    return item && container.contains(item) ? interactiveElementId(item) : null;
  };
  container.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') return;
    const id = elementId(event.target);
    setHoveredElement(id);
    preview?.(id, event);
  });
  container.addEventListener('pointerout', (event) => {
    if (event.pointerType === 'touch') return;
    const previous = elementId(event.target);
    if (previous && previous === state.hovered && previous !== elementId(event.relatedTarget)) setHoveredElement(null);
  });
  if (preview) {
    container.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'touch') preview(elementId(event.target), event);
    });
    container.addEventListener('pointerleave', (event) => {
      if (event.pointerType !== 'touch') hideMapTooltip();
    });
  }
}

function interactiveElementId(item) {
  return item?.dataset.element ?? item?.dataset.linkId ?? item?.dataset.resultElement ?? item?.dataset.elevationElement;
}

function syncResultSelection(id) {
  if (!id || !state.lastSolve || !resultData.getClientRects().length) return;
  const row = resultRow(id);
  const panel = row?.closest('[data-result-panel]');
  if (!panel || panel.hidden) return;
  if (resultPicker.value !== panel.dataset.resultPanel) {
    resultPicker.value = panel.dataset.resultPanel;
    showResultPanel(resultPicker.value);
  }
  if (!row.hidden) row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function selectHelp() {
  if (state.tool === 'select-links') {
    const count = state.selectedLinks.size;
    return count > 1 ? `${count} links selected. Press Delete or use Layout.`
      : 'Click pipe or equipment labels or lines to select or deselect them.';
  }
  return state.selectedNodes.size > 1
    ? `${state.selectedNodes.size} nodes selected. Drag the group or use Layout.`
    : 'Select an element to edit its inputs, or drag a node to move it.';
}

function selectElement(id, keepGroup = false) {
  if (!keepGroup) {
    state.selectedNodes.clear();
    state.selectedLinks.clear();
  }
  state.selected = id;
  component.value = id ?? '';
  if (state.tool === 'select' || state.tool === 'select-links') byId('tool-help').textContent = selectHelp();
  renderInspector();
  updateSelection();
  syncResultSelection(id);
}

function buildOptions() {
  component.replaceChildren(new Option('Select an element', ''));
  const groups = [
    ['Nodes', state.model.nodes.map((node) => [node.id,
      `${node.id} · ${nodeNames[node.type]}`])],
    ['Pipes', state.model.pipes.map((pipe) => [pipe.id, `${pipe.id} · ${pipe.from} → ${pipe.to}`])],
    ['Pumps', (state.model.pumps ?? []).map((pump) => [pump.id, `${pump.id} · ${pump.from} → ${pump.to}`])],
    ['Pressure-reducing valves', (state.model.prvs ?? []).map((valve) =>
      [valve.id, `${valve.id} · ${valve.from} → ${valve.to}`])],
    ['Back-pressure valves', (state.model.bpvs ?? []).map((valve) =>
      [valve.id, `${valve.id} · ${valve.from} → ${valve.to}`])],
    ['Flow control valves', (state.model.fcvs ?? []).map((valve) =>
      [valve.id, `${valve.id} · ${valve.from} → ${valve.to}`])],
    ['Orifices', (state.model.orifices ?? []).map((orifice) =>
      [orifice.id, `${orifice.id} · ${orifice.from} → ${orifice.to}`])],
  ];
  for (const [label, options] of groups) {
    if (!options.length) continue;
    const group = element('optgroup');
    group.label = label;
    for (const [value, text] of options) group.append(new Option(text, value));
    component.append(group);
  }
  component.disabled = !state.model.nodes.length;
}

function selectedModelElement() {
  return modelElementById(state.selected);
}

function modelElementById(id) {
  return state.model.nodes.find((node) => node.id === id) ?? networkLinks().find((link) => link.id === id);
}

function renderBulkInputs(items, name, fieldDefinitions) {
  const section = element('section', 'bulk-edit');
  const heading = element('h3', 'section-label', `Bulk edit ${items.length} ${name}`);
  heading.id = `bulk-${name}-heading`;
  heading.tabIndex = -1;
  section.setAttribute('aria-labelledby', heading.id);
  const hint = element('p', 'curve-hint', 'Leave a field blank to keep its current values.');
  hint.id = `bulk-${name}-hint`;
  const fields = element('div', 'fields');
  const inputs = fieldDefinitions.map(([label, key, quantity, minimum]) => {
    const [unit, scale] = units[state.units][quantity];
    const field = element('div', 'field');
    const input = element('input');
    input.type = 'number';
    input.step = 'any';
    if (minimum !== undefined) input.min = minimum;
    input.id = `bulk-input-${key}`;
    const currentValue = items[0][key];
    if (items.some((item) => item[key] !== currentValue)) {
      input.placeholder = 'Mixed';
    } else if (Number.isFinite(currentValue)) {
      input.placeholder = formatInputReading(currentValue, quantity, scale);
    }
    const title = element('label', '', label);
    title.htmlFor = input.id;
    const suffix = element('span', 'input-unit', unit);
    suffix.id = `${input.id}-unit`;
    input.setAttribute('aria-describedby', `${hint.id} ${suffix.id}`);
    const inputBox = element('div', 'input-box');
    inputBox.append(input, suffix);
    field.append(title, inputBox);
    fields.append(field);
    return { input, key, quantity, scale, label };
  });
  const applyButton = element('button', 'button primary', `Apply to ${name}`);
  applyButton.type = 'button';
  applyButton.disabled = true;
  const pendingInputs = () => inputs.filter(({ input }) => input.value !== '' || input.validity.badInput);
  const apply = () => {
    const edits = pendingInputs();
    if (!edits.length) return;
    const changes = [];
    for (const { input, key, quantity, scale, label } of edits) {
      const value = input.valueAsNumber / scale;
      if (quantity === 'diameter' && value <= 0) {
        input.setCustomValidity('Enter a diameter greater than zero.');
      } else if (!Number.isFinite(value) && !input.validity.badInput) {
        input.setCustomValidity(`Enter a valid value for ${label.toLowerCase()}.`);
      }
      if (!input.reportValidity()) {
        return;
      }
      for (const item of items) changes.push(hydraulicChange(item, key, value));
    }
    commitHydraulicEdit(changes);
    renderInspector();
    byId(heading.id)?.focus({ preventScroll: true });
  };
  for (const { input } of inputs) {
    input.addEventListener('input', () => {
      input.setCustomValidity('');
      applyButton.disabled = !pendingInputs().length;
    });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      apply();
    });
  }
  applyButton.addEventListener('click', apply);
  section.append(heading, hint, fields, applyButton);
  return section;
}

function modelUsesFluidZones(model) {
  return [model?.nodes, model?.pipes, model?.pumps, model?.orifices].some((items) =>
    Array.isArray(items) && items.some((item) =>
      item?.fluidZoneId !== undefined || (item && Object.hasOwn(item, 'massFlowKgS'))));
}

function renderPipeCheckValve(pipe) {
  const zoned = modelUsesFluidZones(state.model);
  const field = element('div', 'field full');
  const label = element('label', 'color-option');
  label.htmlFor = 'input-checkValve';
  const input = element('input');
  input.id = label.htmlFor;
  input.type = 'checkbox';
  input.checked = Boolean(pipe.checkValve);
  input.disabled = zoned && !pipe.checkValve;
  input.setAttribute('aria-describedby', 'check-valve-help');
  label.append(input, `One-way check valve (${pipe.from} → ${pipe.to})`);
  const helpText = zoned
    ? (pipe.checkValve
      ? 'Check valves require the EPANET solver. Uncheck or clear fluid zone assignments to solve.'
      : 'Check valves require the EPANET solver. Clear fluid zone assignments and fixed-rate pumps to enable.')
    : `Permits flow only from ${pipe.from} to ${pipe.to} and blocks reverse flow.`;
  const help = element('p', 'element-detail', helpText);
  help.id = 'check-valve-help';
  input.addEventListener('change', () => {
    commitHydraulicEdit([hydraulicChange(pipe, 'checkValve', input.checked ? true : missingField)]);
    renderInspector();
    byId('input-checkValve')?.focus({ preventScroll: true });
  });
  field.append(label, help);
  return field;
}

function formatK(value) {
  return Number.isFinite(value) ? value.toFixed(2) : '0.00';
}

function renderPipeMaterialPreset(pipe) {
  const section = element('div', 'field full fittings-editor');
  const heading = element('h3', '', 'Pipe material & nominal size');
  const controls = element('div', 'fittings-add');
  const matSelect = element('select');
  matSelect.id = 'pipe-material-preset';
  matSelect.setAttribute('aria-label', 'Pipe material preset');
  for (const mat of pipeMaterials) matSelect.append(new Option(mat.name, mat.id));
  const matchedMat = pipeMaterials.find((m) => Math.abs(m.roughnessM - pipe.roughnessM) <= Math.max(1e-6, m.roughnessM * 0.15));
  if (matchedMat) matSelect.value = matchedMat.id;

  const sizeSelect = element('select');
  sizeSelect.id = 'pipe-size-preset';
  sizeSelect.setAttribute('aria-label', 'Nominal pipe size');
  const populateSizes = () => {
    const mat = pipeMaterialById.get(matSelect.value) ?? pipeMaterials[0];
    const matchIdx = mat.sizes.findIndex((s) => Math.abs(s.diameterM - pipe.diameterM) <= 0.002);
    const options = mat.sizes.map((s, i) => new Option(s.label, String(i)));
    if (matchIdx >= 0) {
      sizeSelect.replaceChildren(...options);
      sizeSelect.value = String(matchIdx);
    } else {
      const customLabel = `Custom (${display(pipe.diameterM, 'diameter')} ${unitLabel('diameter')})`;
      sizeSelect.replaceChildren(new Option(customLabel, ''), ...options);
      sizeSelect.value = '';
    }
  };
  populateSizes();
  matSelect.addEventListener('change', populateSizes);

  const applyBtn = element('button', 'quiet-button', 'Apply');
  applyBtn.id = 'apply-pipe-preset';
  applyBtn.type = 'button';
  applyBtn.addEventListener('click', () => {
    const mat = pipeMaterialById.get(matSelect.value);
    const size = mat?.sizes[Number(sizeSelect.value)];
    if (!mat || !size) return;
    commitHydraulicEdit([
      hydraulicChange(pipe, 'diameterM', size.diameterM),
      hydraulicChange(pipe, 'roughnessM', mat.roughnessM),
    ]);
    renderInspector();
  });
  controls.append(matSelect, sizeSelect, applyBtn);
  section.append(heading, controls);
  return section;
}

function renderPipeFittings(pipe, minorLossInput) {
  const section = element('div', 'field full fittings-editor');
  const heading = element('h3', '', 'Fittings (Constant K, 2K, 3K)');
  const summary = element('p', 'element-detail');
  summary.id = 'pipe-combined-k';
  const solvedPipe = (state.result ?? state.lastSolve?.result)?.pipes?.find(({ id }) => id === pipe.id);
  const kContext = () => ({ diameterM: pipe.diameterM, reynolds: solvedPipe?.reynolds ?? 0 });
  const updateSummary = () => {
    const manual = Number.isFinite(pipe.minorLossK) ? pipe.minorLossK : 0;
    const fitK = fittingsMinorLossK(pipe.fittings, kContext());
    const totalK = effectiveMinorLossK(pipe, kContext());
    summary.textContent = `Combined minor loss K: ${formatK(totalK)} (manual ${formatK(manual)} + fittings ${formatK(fitK)})`;
  };
  updateSummary();
  minorLossInput?.addEventListener('input', updateSummary);

  const addRow = element('div', 'fittings-add');
  const select = element('select');
  select.id = 'fitting-type-select';
  select.setAttribute('aria-label', 'Fitting type');
  for (const entry of fittingCatalog) {
    const unitK = fittingLossK(entry, kContext());
    select.append(new Option(`${entry.name} (K = ${formatK(unitK)})`, entry.id));
  }
  const addButton = element('button', 'quiet-button', 'Add fitting');
  addButton.id = 'add-fitting';
  addButton.type = 'button';
  addButton.addEventListener('click', () => {
    const chosen = select.value;
    const next = (pipe.fittings ?? []).map((entry) => ({ ...entry }));
    const existing = next.find(({ type }) => type === chosen);
    if (existing) existing.count += 1;
    else next.push({ type: chosen, count: 1 });
    commitHydraulicEdit([hydraulicChange(pipe, 'fittings', next)]);
    renderInspector();
    byId('add-fitting')?.focus({ preventScroll: true });
  });
  addRow.append(select, addButton);

  const list = element('div', 'fittings-list');
  list.id = 'pipe-fittings-list';
  const currentFittings = pipe.fittings ?? [];
  if (!currentFittings.length) {
    list.append(element('p', 'element-detail', 'No counted fittings. Manual minor loss K applies alone.'));
  } else {
    for (const { type, count } of currentFittings) {
      const catalogEntry = fittingById.get(type);
      const unitK = fittingLossK(catalogEntry, kContext());
      const row = element('div', 'fitting-row');
      const name = element('span', 'fitting-name',
        catalogEntry ? `${catalogEntry.name} (K ${formatK(unitK)})` : type);
      const countInput = element('input', 'fitting-count');
      countInput.type = 'number';
      countInput.min = '1';
      countInput.max = '10000';
      countInput.step = '1';
      countInput.value = String(count);
      countInput.dataset.fittingCount = type;
      countInput.setAttribute('aria-label', `${catalogEntry?.name ?? type} count`);
      const subtotal = element('span', 'fitting-subtotal',
        `= ${formatK(unitK * count)}`);
      countInput.addEventListener('input', () => {
        const parsed = Number(countInput.value);
        const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= 10000;
        countInput.setAttribute('aria-invalid', String(!valid));
        if (!valid) return;
        const next = (pipe.fittings ?? []).map((entry) => (
          entry.type === type ? { ...entry, count: parsed } : { ...entry }
        ));
        editHydraulicInputs(countInput, [hydraulicChange(pipe, 'fittings', next)]);
        subtotal.textContent = `= ${formatK(unitK * parsed)}`;
        updateSummary();
      });
      const removeBtn = element('button', 'quiet-button danger', 'Remove');
      removeBtn.type = 'button';
      removeBtn.dataset.removeFitting = type;
      removeBtn.setAttribute('aria-label', `Remove ${catalogEntry?.name ?? type}`);
      removeBtn.addEventListener('click', () => {
        const next = (pipe.fittings ?? []).filter((entry) => entry.type !== type).map((entry) => ({ ...entry }));
        commitHydraulicEdit([hydraulicChange(pipe, 'fittings', next.length ? next : missingField)]);
        renderInspector();
      });
      row.append(name, countInput, subtotal, removeBtn);
      list.append(row);
    }
  }

  section.append(heading, summary, addRow, list);
  return section;
}

function renderPumpEfficiencyInput(pump) {
  const field = element('div', 'field full');
  const title = element('label', '', 'Pump efficiency');
  title.htmlFor = 'input-efficiency';
  const input = element('input');
  input.id = title.htmlFor;
  input.type = 'number';
  input.min = '0.1';
  input.max = '100';
  input.step = 'any';
  input.placeholder = 'Optional';
  if (Number.isFinite(pump.efficiency)) {
    input.value = String(Number((pump.efficiency * 100).toFixed(2)));
  }
  input.addEventListener('input', () => {
    const raw = input.value.trim();
    if (!raw) {
      input.setAttribute('aria-invalid', 'false');
      editHydraulicInputs(input, [hydraulicChange(pump, 'efficiency', missingField)]);
      return;
    }
    const numeric = input.valueAsNumber;
    const valid = Number.isFinite(numeric) && numeric > 0 && numeric <= 100;
    input.setAttribute('aria-invalid', String(!valid));
    editHydraulicInputs(input, [hydraulicChange(pump, 'efficiency', valid ? numeric / 100 : null)],
      valid ? undefined : 'Enter a pump efficiency between 0 and 100%.');
  });
  const suffix = element('span', 'input-unit', '%');
  suffix.id = 'input-efficiency-unit';
  input.setAttribute('aria-describedby', 'input-efficiency-unit efficiency-help');
  const inputBox = element('div', 'input-box');
  inputBox.append(input, suffix);
  const help = element('p', 'element-detail',
    'Optional constant efficiency for shaft power (P_shaft = P_hyd / η). Leave blank to report hydraulic power only.');
  help.id = 'efficiency-help';
  field.append(title, inputBox, help);
  return field;
}

function renderPumpAffinityScaler(pump) {
  if (!Array.isArray(pump.curve)) return null;
  const section = element('div', 'field full fittings-editor');
  const heading = element('h3', '', 'Scale curve (Affinity laws)');
  const row = element('div', 'fittings-add');
  const ratioInput = element('input');
  ratioInput.id = 'input-pump-scale';
  ratioInput.type = 'number';
  ratioInput.min = '0.2';
  ratioInput.max = '3';
  ratioInput.step = '0.05';
  ratioInput.value = '1.0';
  ratioInput.setAttribute('aria-label', 'Speed or impeller ratio');
  const applyBtn = element('button', 'quiet-button', 'Apply ratio');
  applyBtn.id = 'apply-pump-scale';
  applyBtn.type = 'button';
  applyBtn.addEventListener('click', () => {
    const r = Number(ratioInput.value);
    if (!Number.isFinite(r) || r <= 0 || r === 1) return;
    const scaled = pump.curve.map(({ flowM3s, headM }) => ({
      flowM3s: flowM3s * r,
      headM: headM * r * r,
    }));
    commitHydraulicEdit([hydraulicChange(pump, 'curve', scaled)]);
    renderInspector();
  });
  row.append(ratioInput, applyBtn);
  section.append(heading, row, element('p', 'element-detail',
    'Scales flow by r and head by r² (e.g. 0.9 for 90% speed).'));
  return section;
}

function renderRiserInput(pipe, lengthInput) {
  if (!sharePlanPosition(state.layout[pipe.from], state.layout[pipe.to])) return null;
  const from = state.model.nodes.find(({ id }) => id === pipe.from);
  const to = state.model.nodes.find(({ id }) => id === pipe.to);
  const start = riserSourceElevation(from);
  const rise = () => riserSourceElevation(to) - start;
  if (!Number.isFinite(start) || !Number.isFinite(riserSourceElevation(to)) || rise() === 0) return null;

  const [unit, scale] = units[state.units].length;
  const field = element('div', 'field full');
  const label = element('label', '', 'Rise or drop');
  label.htmlFor = 'input-riser-rise';
  const input = element('input');
  input.id = label.htmlFor;
  input.type = 'number';
  input.step = 'any';
  input.required = true;
  input.setAttribute('aria-describedby', 'input-riser-rise-unit riser-rise-help');
  const suffix = element('span', 'input-unit', unit);
  suffix.id = 'input-riser-rise-unit';
  const inputBox = element('div', 'input-box');
  inputBox.append(input, suffix);
  const guidance = `Positive for a rise, negative for a drop. Updates ${to.id} and the pipe length.`;
  const help = element('p', 'element-detail', guidance);
  help.id = 'riser-rise-help';
  help.setAttribute('aria-live', 'polite');
  field.append(label, inputBox, help);
  bindInputDisplay(input, rise, 'length', scale);

  input.addEventListener('input', () => {
    const height = input.valueAsNumber / scale;
    const elevation = start + height;
    const valid = Number.isFinite(elevation) && elevation !== start;
    input.setCustomValidity(valid ? '' : 'Enter a nonzero rise or drop.');
    input.setAttribute('aria-invalid', String(!valid));
    help.textContent = valid ? guidance : input.validationMessage;
    if (!valid) return;

    const original = history.activeEdit?.input === input ? history.activeEdit.entry.changes : [];
    const oldElevation = original.length ? original[0].before : to.elevationM;
    const originalElevation = oldElevation === missingField ? 0 : oldElevation;
    const originalRise = Math.abs(elevation - originalElevation) <=
      Number.EPSILON * Math.max(1, Math.abs(elevation), Math.abs(originalElevation)) * 2;
    const length = originalRise ? original[1]?.before ?? pipe.lengthM : Math.abs(height);
    editHydraulicInputs(input, [
      hydraulicChange(to, 'elevationM', originalRise ? oldElevation : elevation),
      hydraulicChange(pipe, 'lengthM', length),
    ]);
    lengthInput.value = formatInputReading(pipe.lengthM, 'length', scale);
    lengthInput.removeAttribute('aria-invalid');
  });
  return field;
}

function renderInspector() {
  const { model } = state;
  const item = selectedModelElement();
  if (!item) {
    properties.replaceChildren(element('p', 'inspector-empty',
      'Select a network element to see its inputs.'));
    return;
  }
  const type = item.type ?? linkType(item);
  const autoOrifice = type === 'orifice' && isAutoSizedOrifice(item);
  const fixedRate = type === 'pump' && Object.hasOwn(item, 'massFlowKgS');
  const submerged = type === 'pump' && isSubmerged(item);
  const vertical = submerged && Boolean(item.column);
  const zonesAvailable = Boolean(model.fluidZones?.length);
  const valveKind = controlValves[type];
  const description = {
    reservoir: 'Fixed-head boundary',
    'top-up-tank': 'Steady-state pressure reference',
    'pressurized-tank': 'Steady-state tank with a pressurized gas space',
    'fire-sprinkler': 'Atmospheric discharge varies with gauge pressure',
    junction: 'Demand junction',
    hydrant: item.hydrantStatus === 'flowing' ? 'Fire hydrant · Flowing' : 'Fire hydrant · Closed',
    pipe: `${item.from} → ${item.to}${item.checkValve ? ' · Check valve' : ''}`,
    orifice: `${item.from} → ${item.to}`,
    pump: `${vertical ? 'Vertical submerged' : submerged ? 'Submerged' : fixedRate ? 'Fixed mass flow' : 'Fixed speed'} · ${item.from} → ${item.to}`,
  }[type] ?? `${valveKind.label} · ${item.from} → ${item.to}`;
  const fields = element('div', 'fields');
  const inputFields = fixedRate ? [['Target mass flow', 'massFlowKgS', 'massFlow', 0]] : [...(fieldLists[type] ?? [])];
  if (autoOrifice) {
    inputFields.splice(0, 1,
      ['Target flow', 'targetFlowM3s', 'flow', 0],
      ['Target pressure drop', 'targetPressureDropPa', 'pressure', 0]);
  }
  if (submerged) {
    const discharge = model.nodes.find(({ id }) => id === item.to);
    inputFields.push(
      ['Pump inlet elevation', 'inletElevationM', 'length'],
      ['Pump discharge elevation', 'elevationM', 'length', undefined, discharge, 'dischargeElevationM'],
    );
  }
  if (vertical) {
    inputFields.push(
      ['Column length', 'lengthM', 'length', 0, item.column],
      ['Column internal diameter', 'diameterM', 'diameter', 0, item.column],
      ['Column wall roughness', 'roughnessM', 'roughness', 0, item.column],
      ['Column minor-loss K', 'minorLossK', 'coefficient', 0, item.column],
    );
  }
  if (type === 'reservoir' && (zonesAvailable || Object.hasOwn(item, 'elevationM') ||
      model.pumps?.some((pump) => Object.hasOwn(pump, 'massFlowKgS')))) {
    inputFields.push(['Connection elevation', 'elevationM', 'length']);
  }
  for (const [label, key, unit, minimum, target = item, id = key] of inputFields) {
    const [suffix, scale] = units[state.units][unit];
    const field = element('div', type === 'pipe' || type === 'junction' || (valveKind && key !== valveKind.setting)
      ? 'field' : 'field full');
    const title = element('label', '', label);
    title.htmlFor = `input-${id}`;
    const input = element('input');
    input.id = title.htmlFor;
    input.type = 'number';
    input.step = 'any';
    if (minimum !== undefined) input.min = minimum;
    input.required = true;
    const current = () => target[key] === undefined && ['minorLossK', 'elevationM'].includes(key) ? 0 : target[key];
    const value = current();
    bindInputDisplay(input, current, unit, scale);
    if (value === null || !input.validity.valid) input.setAttribute('aria-invalid', 'true');
    input.addEventListener('input', () => {
      const numeric = input.valueAsNumber;
      const valid = input.validity.valid && Number.isFinite(numeric);
      input.setAttribute('aria-invalid', String(!valid));
      editHydraulicInput(input, target, key, Number.isFinite(numeric) ? numeric / scale : null,
        valid ? undefined : `Enter a valid value for ${label.toLowerCase()}.`);
    });
    const inputBox = element('div', 'input-box');
    inputBox.append(input);
    if (suffix) {
      const unitNode = element('span', 'input-unit', suffix);
      unitNode.id = `${input.id}-unit`;
      input.setAttribute('aria-describedby', unitNode.id);
      inputBox.append(unitNode);
    }
    field.append(title, inputBox);
    fields.append(field);
  }
  if (type === 'pipe') {
    const riserInput = renderRiserInput(item, fields.querySelector('#input-lengthM'));
    if (riserInput) fields.prepend(riserInput);
    fields.append(renderPipeMaterialPreset(item));
    fields.append(renderPipeCheckValve(item));
    fields.append(renderPipeFittings(item, fields.querySelector('#input-minorLossK')));
  }
  if (type === 'pump') {
    fields.append(renderPumpEfficiencyInput(item));
    const affinity = renderPumpAffinityScaler(item);
    if (affinity) fields.append(affinity);
  }
  const actions = element('div', 'element-actions');
  if (type === 'pipe') {
    const flip = element('button', 'quiet-button', `Flip direction (${item.to} → ${item.from})`);
    flip.id = 'flip-pipe-direction';
    flip.type = 'button';
    flip.addEventListener('click', () => {
      commitHydraulicEdit([
        hydraulicChange(item, 'from', item.to),
        hydraulicChange(item, 'to', item.from),
      ]);
      drawMap();
      renderInspector();
    });
    actions.append(flip);
  }
  if (item.type) {
    const move = element('button', 'quiet-button', 'Move node');
    move.type = 'button';
    move.addEventListener('click', () => {
      setTool('move');
      map.focus({ preventScroll: true });
    });
    actions.append(move);
    if (state.selectedNodes.size <= 1) {
      const riser = element('button', 'quiet-button', 'Add Riser');
      riser.type = 'button';
      riser.setAttribute('aria-haspopup', 'dialog');
      riser.addEventListener('click', () => openRiserDialog(item));
      actions.append(riser);
    }
  }
  const selectedNodeGroup = item.type && state.selectedNodes.size > 1;
  const selectedLinkGroup = !item.type && state.selectedLinks.size > 1;
  const removeLabel = selectedNodeGroup ? 'selected nodes' : selectedLinkGroup ? 'selected links'
    : item.type ? 'node' : valveKind ? linkNames[type] : type;
  const remove = element('button', 'quiet-button danger', `Delete ${removeLabel}`);
  remove.type = 'button';
  remove.addEventListener('click', selectedNodeGroup ? deleteSelectedNodes : selectedLinkGroup ? deleteSelectedLinks
    : () => deleteElement(item, type));
  actions.append(remove);
  const title = element('div', 'element-title');
  const symbol = vertical ? 'vertical-pump' : submerged ? 'submerged-pump' : fixedRate ? 'fixed-rate-pump' : type;
  const titleIcon = element('span', 'element-icon');
  titleIcon.append(icon(symbol));
  const titleText = element('div');
  const typeLabel = item.type ? nodeNames[type] : valveKind?.label ?? linkNames[type];
  const titleHeading = element('h3', '', `${typeLabel} ${item.id}`);
  titleHeading.id = 'selected-element-heading';
  titleHeading.tabIndex = -1;
  titleText.append(titleHeading, element('p', 'element-detail', description));
  title.append(titleIcon, titleText);
  properties.replaceChildren(title,
    type === 'pump' && !fixedRate ? renderCurveEditor(item) : fields, actions);
  if (type === 'pump' && !fixedRate) {
    const curveEditor = properties.querySelector('.curve-editor');
    properties.insertBefore(fields, curveEditor);
    if (submerged && zonesAvailable) {
      const tank = model.nodes.find(({ id }) => id === item.from);
      properties.insertBefore(element('p', 'element-detail', `Tank fluid · ${zoneName(tank.fluidZoneId)}`), curveEditor);
    }
  } else if (zonesAvailable && !valveKind && type !== 'fire-sprinkler') {
    properties.insertBefore(zoneSelector(item), actions);
  }
  if (type === 'pump' && !fixedRate && !submerged && zonesAvailable) {
    properties.insertBefore(zoneSelector(item), actions);
  }
  if (fixedRate) {
    const panel = element('div', 'pump-point');
    panel.id = 'selected-pump-point';
    properties.insertBefore(panel, actions);
  }
  if (valveKind) {
    const panel = element('div', 'pump-point');
    panel.id = `selected-${type}-point`;
    panel.dataset.valveType = type;
    properties.insertBefore(panel, actions);
  }
  if (type === 'hydrant') {
    const statusControl = element('div', 'component-control hydrant-switch-wrap');
    statusControl.append(element('span', '', 'Hydrant position'));
    const switchGroup = element('div', 'hydrant-switch');
    switchGroup.setAttribute('role', 'group');
    switchGroup.setAttribute('aria-label', 'Hydrant open or closed');
    const isOpen = item.hydrantStatus === 'flowing';
    for (const [val, label] of [['closed', 'Closed'], ['flowing', 'Open (Flowing)']]) {
      const btn = element('button', 'hydrant-switch-btn', label);
      btn.type = 'button';
      btn.id = val === 'flowing' ? 'hydrant-open-btn' : 'hydrant-closed-btn';
      btn.setAttribute('aria-pressed', String((val === 'flowing') === isOpen));
      btn.addEventListener('click', () => {
        if ((item.hydrantStatus ?? 'closed') === val) return;
        commitHydraulicEdit([hydraulicChange(item, 'hydrantStatus', val)]);
        renderInspector();
        solve();
      });
      switchGroup.append(btn);
    }
    statusControl.append(switchGroup);
    properties.insertBefore(statusControl, fields);
  }
  if (type === 'orifice') {
    const modeField = element('div', 'component-control');
    const modeLabel = element('label', '', 'Orifice sizing');
    modeLabel.htmlFor = 'orifice-sizing-mode';
    const mode = element('select');
    mode.id = modeLabel.htmlFor;
    mode.append(new Option('Fixed diameter', 'fixed'), new Option('Auto-size diameter', 'auto'));
    mode.value = autoOrifice ? 'auto' : 'fixed';
    mode.addEventListener('change', () => {
      const previous = orificeDrafts.get(item) ?? {};
      orificeDrafts.set(item, previous);
      if (mode.value === 'auto') {
        const solved = state.result?.orifices?.find(({ id }) => id === item.id);
        const actualFlow = Math.abs(solved?.flowM3s ?? 0);
        const actualDrop = Math.abs(solved?.pressureDropPa ?? 0);
        commitHydraulicEdit([
          hydraulicChange(previous, 'diameterM', item.diameterM),
          hydraulicChange(item, 'targetFlowM3s', Object.hasOwn(previous, 'targetFlowM3s') ? previous.targetFlowM3s : actualFlow || null),
          hydraulicChange(item, 'targetPressureDropPa', Object.hasOwn(previous, 'targetPressureDropPa') ? previous.targetPressureDropPa : actualDrop || null),
          hydraulicChange(item, 'diameterM', missingField),
        ]);
      } else {
        const { targetFlowM3s, targetPressureDropPa } = item;
        commitHydraulicEdit([
          hydraulicChange(previous, 'targetFlowM3s', targetFlowM3s),
          hydraulicChange(previous, 'targetPressureDropPa', targetPressureDropPa),
          hydraulicChange(item, 'diameterM', previewOrificeDiameter(item) ?? previous.diameterM ?? null),
          hydraulicChange(item, 'targetFlowM3s', missingField),
          hydraulicChange(item, 'targetPressureDropPa', missingField),
        ]);
      }
      renderInspector();
      byId(mode.id).focus();
    });
    modeField.append(modeLabel, mode);
    properties.insertBefore(modeField, fields);
    const hint = element('p', 'curve-hint', 'Use the coefficient for permanent pressure loss.');
    hint.id = 'orifice-coefficient-hint';
    properties.querySelector('#input-dischargeCoefficient').setAttribute('aria-describedby', hint.id);
    const panel = element('div', 'pump-point');
    panel.id = 'selected-orifice-result';
    properties.insertBefore(hint, actions);
    if (autoOrifice) {
      const preview = element('output', 'pump-point');
      preview.id = 'orifice-sizing-preview';
      preview.setAttribute('aria-label', 'Required orifice diameter');
      properties.insertBefore(preview, actions);
    }
    properties.insertBefore(panel, actions);
  }
  const solvedPanel = properties.querySelector('#selected-pump-point, #selected-orifice-result, [data-valve-type]')
    ?? element('div', 'selected-values');
  if (!solvedPanel.id) solvedPanel.id = 'selected-basic-result';
  const sizingPreview = byId('orifice-sizing-preview');
  solvedPanel.remove();
  sizingPreview?.remove();
  const inputs = element('section', 'selected-inputs');
  inputs.append(element('h3', 'section-label', 'Inputs'));
  for (const child of [...properties.children]) {
    if (child !== title && child !== actions) inputs.append(child);
  }
  const outputs = element('section', 'selected-output');
  const outputHeading = element('div', 'selected-output-heading');
  const resultsHeading = element('h3', 'section-label', 'Calculated results');
  resultsHeading.id = 'selected-results-heading';
  resultsHeading.tabIndex = -1;
  outputs.setAttribute('aria-labelledby', resultsHeading.id);
  if (type === 'pump' && !fixedRate) {
    const reveal = element('button', 'quiet-button', 'View calculated results');
    reveal.type = 'button';
    reveal.addEventListener('click', () => resultsHeading.focus());
    title.append(reveal);
  }
  const refreshActions = element('div', 'selected-result-actions');
  refreshActions.id = 'selected-result-actions';
  refreshActions.hidden = true;
  const stale = element('span', 'status-chip warning', 'Out of date');
  stale.id = 'selected-result-stale';
  stale.setAttribute('role', 'status');
  const refresh = element('button', 'button primary', 'Run solver');
  refresh.id = 'properties-solve';
  refresh.type = 'button';
  refresh.disabled = runButton.disabled;
  refresh.prepend(icon('run'));
  refresh.addEventListener('click', () => {
    resultsHeading.focus({ preventScroll: true });
    solve();
  });
  refreshActions.append(stale, refresh);
  outputHeading.append(resultsHeading, refreshActions);
  outputs.append(outputHeading);
  if (sizingPreview) inputs.append(sizingPreview);
  const waiting = element('p', 'result-waiting', 'Run the solver to calculate results for this element.');
  waiting.id = 'selected-result-waiting';
  outputs.append(waiting, solvedPanel);
  const selectedPipes = state.selectedLinks.size > 1
    ? model.pipes.filter(({ id }) => state.selectedLinks.has(id)) : [];
  const selectedJunctions = state.selectedNodes.size > 1
    ? model.nodes.filter(({ id, type }) => type === 'junction' && state.selectedNodes.has(id)) : [];
  const bulkInputs = [];
  if (selectedPipes.length > 1) {
    bulkInputs.push(renderBulkInputs(selectedPipes, 'pipes', [
      ['Diameter', 'diameterM', 'diameter', 0],
      ['Roughness', 'roughnessM', 'roughness', 0],
    ]));
  }
  if (selectedJunctions.length > 1) {
    bulkInputs.push(renderBulkInputs(selectedJunctions, 'junctions', fieldLists.junction));
  }
  properties.replaceChildren(title, ...bulkInputs, inputs, outputs, actions);
  renderSelectedLinkResult();
}

function blankCurvePoint() {
  return { flowM3s: null, headM: null };
}

function renderCurveEditor(pump) {
  const section = element('section', 'curve-editor');
  section.append(element('h3', '', pump.column ? 'Bowl head–flow curve' : 'Head–flow curve'), element('p', 'curve-hint',
    'Enter at least two points in rising flow and falling head order.'));
  const rows = element('div', 'curve-rows');
  const columns = [
    ['flowM3s', 'flow', 'Flow'], ['headM', 'length', 'Head'],
  ];
  const headings = element('div', 'curve-row curve-headings');
  for (const [, unit, label] of columns) {
    headings.append(element('span', '', `${label} (${unitLabel(unit)})`));
  }
  rows.append(headings);
  for (const [index, point] of pump.curve.entries()) {
    const row = element('div', 'curve-row');
    for (const [key, unit, label] of columns) {
      const [, scale] = units[state.units][unit];
      const input = element('input', 'curve-input');
      input.type = 'number';
      input.step = 'any';
      input.min = '0';
      input.required = true;
      input.setAttribute('aria-label', `Point ${index + 1} ${label.toLowerCase()} (${unitLabel(unit)})`);
      bindInputDisplay(input, () => point[key], unit, scale);
      input.setAttribute('aria-invalid', String(!input.validity.valid && point[key] !== null));
      input.addEventListener('input', () => {
        const numeric = input.valueAsNumber;
        input.setAttribute('aria-invalid', String(!input.validity.valid));
        editHydraulicInput(input, point, key, Number.isFinite(numeric) ? numeric / scale : null);
      });
      row.append(input);
    }
    const remove = element('button', 'quiet-button curve-remove', '×');
    remove.type = 'button';
    remove.disabled = pump.curve.length <= 2;
    remove.setAttribute('aria-label', `Remove curve point ${index + 1}`);
    remove.addEventListener('click', () => {
      commitHydraulicEdit([hydraulicChange(pump, 'curve', pump.curve.filter((_, i) => i !== index))]);
      renderInspector();
      properties.querySelector('[data-add-point]')?.focus();
    });
    row.append(remove);
    rows.append(row);
  }
  if (pump.curve.length > 6) {
    rows.classList.add('curve-rows-scroll');
    rows.tabIndex = 0;
    rows.setAttribute('role', 'region');
    rows.setAttribute('aria-label', 'Curve data points');
  }
  const add = element('button', 'quiet-button', 'Add curve point');
  add.type = 'button';
  add.dataset.addPoint = '';
  add.addEventListener('click', () => {
    commitHydraulicEdit([hydraulicChange(pump, 'curve', [...pump.curve, blankCurvePoint()])]);
    renderInspector();
    properties.querySelector('.curve-row:last-child input')?.focus();
  });
  const operatingPoint = element('div', 'pump-point');
  operatingPoint.id = 'selected-pump-point';
  section.append(rows, add, operatingPoint);
  return section;
}

function renderPumpPoint(point, curve) {
  const panel = byId('selected-pump-point');
  if (!panel) return;
  panel.replaceChildren();
  panel.hidden = !point;
  if (!point) return;
  const heading = element('strong', '', 'Operating point');
  const text = point.headGainM === null ? pumpStatus[point.status]
    : `${display(point.flowM3s, 'flow')} ${unitLabel('flow')} · ${display(point.headGainM, 'length')} ${unitLabel('length')} ${point.columnHeadLossM === undefined ? 'head added' : 'bowl head'}`;
  panel.append(heading, element('p', '', text));
  if (Number.isFinite(point.hydraulicPowerW)) {
    const powerW = Number.isFinite(point.shaftPowerW) ? point.shaftPowerW : point.hydraulicPowerW;
    const annualKwh = Math.round((powerW / 1000) * 8760).toLocaleString('en-US');
    const npshPart = Number.isFinite(point.npshAvailableM)
      ? ` · NPSHa ${display(point.npshAvailableM, 'length')} ${unitLabel('length')}` : '';
    const powerText = Number.isFinite(point.shaftPowerW)
      ? `Hydraulic power ${display(point.hydraulicPowerW, 'power')} ${unitLabel('power')} · Shaft power ${display(point.shaftPowerW, 'power')} ${unitLabel('power')} (${display(point.efficiency, 'percent', 1)}%)${npshPart} · Est. ${annualKwh} kWh/yr`
      : `Hydraulic power ${display(point.hydraulicPowerW, 'power')} ${unitLabel('power')}${npshPart} · Est. ${annualKwh} kWh/yr`;
    const powerLine = element('p', 'element-detail', powerText);
    powerLine.id = 'pump-power-readout';
    panel.append(powerLine);
  }
  if (point.dischargePressurePa !== undefined) {
    panel.append(
      element('p', '', `Discharge gauge pressure ${display(point.dischargePressurePa, 'pressure')} ${unitLabel('pressure')}`),
      element('p', '', `Inlet gauge pressure ${display(point.inletPressurePa, 'pressure')} ${unitLabel('pressure')}`),
      element('p', '', `Submergence ${display(point.submergenceM, 'length')} ${unitLabel('length')}`),
    );
  }
  if (point.columnHeadLossM !== undefined) {
    panel.append(
      element('p', '', `Static lift ${display(point.staticLiftM, 'length')} ${unitLabel('length')}`),
      element('p', '', `Column head loss ${display(point.columnHeadLossM, 'length', 3)} ${unitLabel('length')}`),
    );
  }
  if (point.headGainM !== null && point.status !== 'operating') {
    panel.append(element('p', 'pump-warning', pumpStatus[point.status]));
  }
  if (point.headGainM === null) return;
  if (!curve) {
    panel.append(element('p', '', `${point.massFlowKgS.toFixed(3)} kg/s`));
    return;
  }
  const chart = svgElement('svg', {
    viewBox: '0 0 320 166', class: 'pump-chart', role: 'img',
    'aria-label': 'Pump head versus flow with the operating point marked',
  });
  panel.append(chart);
  const minFlow = Math.min(point.flowM3s, curve[0].flowM3s);
  const flowRange = Math.max(point.flowM3s, curve.at(-1).flowM3s) - minFlow;
  const minHead = Math.min(point.headGainM, curve.at(-1).headM);
  const headRange = Math.max(point.headGainM, curve[0].headM) - minHead;
  const x = (flow) => 44 + 260 * (flow - minFlow) / flowRange;
  const y = (head) => 120 - 89 * (head - minHead) / headRange;
  const addLabel = (text, x, y, anchor = 'start') => {
    const label = svgElement('text', { x, y, 'text-anchor': anchor });
    label.textContent = text;
    chart.append(label);
  };
  for (const fraction of [0, 0.5, 1]) {
    const head = minHead + fraction * headRange;
    chart.append(svgElement('path', { d: `M44,${y(head)} H304`, class: 'chart-grid' }));
    addLabel(display(head, 'length', 1), 39, y(head) + 4, 'end');
    const flow = minFlow + fraction * flowRange;
    addLabel(display(flow, 'flow', 0), x(flow), 138, 'middle');
  }
  chart.append(
    svgElement('path', { d: 'M44 28V120H304', class: 'chart-axes' }),
    svgElement('polyline', {
      points: curve.map(({ flowM3s, headM }) => `${x(flowM3s)},${y(headM)}`).join(' '),
      class: 'chart-curve',
    }),
    svgElement('circle', { cx: x(point.flowM3s), cy: y(point.headGainM), r: 5,
      class: point.status === 'operating' ? 'chart-point' : 'chart-point warning' }),
  );
  addLabel(`Head (${unitLabel('length')})`, 44, 17);
  addLabel(`Flow (${unitLabel('flow')})`, 303, 157, 'end');
}

function previewOrificeDiameter(orifice) {
  const { targetFlowM3s, targetPressureDropPa, dischargeCoefficient, fluidZoneId } = orifice;
  const fluid = state.model.fluidZones?.find(({ id }) => id === fluidZoneId) ?? state.model.water;
  try {
    return sizeOrificeDiameter(targetFlowM3s, targetPressureDropPa, dischargeCoefficient, fluid.densityKgM3);
  } catch {
    return null;
  }
}

function basicResultReadings(node, pipe, solver) {
  return node ? [
    ['Gauge pressure', node.pressureGaugePa, 'pressure'],
    [solver === 'fluid-zones' ? 'Head in node fluid' : 'Hydraulic grade', node.headM, 'length'],
    ['Demand', node.demandM3s, 'flow'],
    ['Sprinkler discharge', node.dischargeM3s, 'flow'],
    ['Net supply', node.supplyM3s, 'flow'],
    [node.type === 'pressurized-tank' ? 'Net tank outflow' : 'Make-up flow', node.makeupFlowM3s, 'flow'],
  ] : [
    ['Flow', pipe?.flowM3s, 'flow'],
    ['Velocity', pipe?.velocityMs, 'velocity', 3],
    ['Head loss', pipe?.headLossM, 'length', 3],
    ['Reynolds number', pipe?.reynolds, 'coefficient', 0],
    ['Friction factor f', pipe?.frictionFactor, 'coefficient', 4],
    ['Pressure loss', pipe?.pressureLossPa, 'pressure', 3],
  ];
}

function renderSelectedLinkResult() {
  const waiting = byId('selected-result-waiting');
  if (!waiting) return;
  const { lastSolve, selected } = state;
  const result = lastSolve?.elements.has(selectedModelElement()) ? lastSolve.result : null;
  const node = result?.nodes.find(({ id }) => id === selected);
  const pipe = result?.pipes.find(({ id }) => id === selected);
  const pump = result?.pumps?.find(({ id }) => id === selected);
  const orifice = result?.orifices?.find(({ id }) => id === selected);
  const valvePanel = properties.querySelector('[data-valve-type]');
  const valveKind = controlValves[valvePanel?.dataset.valveType];
  const valve = valveKind && result?.[valveKind.collection]?.find(({ id }) => id === selected);
  const hasReading = Boolean(node || pipe || pump || orifice || valve);
  waiting.hidden = hasReading;
  byId('selected-result-actions').hidden = !hasReading || state.result === result;
  const basic = byId('selected-basic-result');
  if (basic) {
    basic.hidden = !node && !pipe;
    const readings = basicResultReadings(node, pipe, result?.solver);
    const values = element('dl', 'selected-metrics');
    for (const [label, value, unit, digits] of readings) {
      if (!Number.isFinite(value)) continue;
      const entry = metric(label, display(value, unit, digits), unitLabel(unit));
      if (label === 'Gauge pressure' && value < 0) entry.classList.add('negative');
      values.append(entry);
    }
    basic.replaceChildren(values);
  }
  renderPumpPoint(pump, lastSolve?.pumpCurves.get(selected));
  const sizing = byId('orifice-sizing-preview');
  if (sizing) {
    const input = state.model.orifices.find(({ id }) => id === state.selected);
    const diameterM = previewOrificeDiameter(input);
    sizing.textContent = diameterM === null ? 'Enter positive sizing inputs to calculate the diameter.'
      : `Required diameter ${display(diameterM, 'diameter', 3)} ${unitLabel('diameter')}`;
  }
  const orificePanel = byId('selected-orifice-result');
  if (orificePanel) {
    orificePanel.replaceChildren();
    orificePanel.hidden = !orifice;
    if (orifice) {
      const sized = orifice.requiredDiameterM !== undefined;
      orificePanel.append(
        element('p', '', `${sized ? 'Solved flow' : 'Flow'} ${display(orifice.flowM3s, 'flow')} ${unitLabel('flow')}`),
        element('p', '', `${sized ? 'Solved pressure drop' : 'Pressure drop'} ${display(orifice.pressureDropPa, 'pressure', 3)} ${unitLabel('pressure')}`),
      );
    }
  }
  if (!valvePanel) return;
  valvePanel.replaceChildren();
  valvePanel.hidden = !valve;
  if (!valve) return;
  const { actual, actualLabel } = valveKind;
  const flowControlled = valvePanel.dataset.valveType === 'fcv';
  const unitsKey = flowControlled ? 'flow' : 'pressure';
  const value = `${display(valve[actual], unitsKey)} ${unitLabel(unitsKey)}`;
  valvePanel.append(element('strong', '', valveStatus[valve.status]),
    element('p', '', `${actualLabel} ${value}`));
  if (flowControlled) {
    valvePanel.append(element('p', '', `Head difference ${display(valve.headDropM, 'length')} ${unitLabel('length')}`));
  } else {
    valvePanel.append(element('p', '', `Flow ${display(valve.flowM3s, 'flow')} ${unitLabel('flow')}`));
  }
}

function updateModelHeader() {
  const { model, dirty, exampleOpen, solving } = state;
  const count = (number, label) => `${number} ${label}${number === 1 ? '' : 's'}`;
  const counts = [model.fluidZones?.length ? 'Steady-state liquid' : 'Steady-state water'];
  for (const type of Object.keys(nodeNames)) {
    const total = model.nodes.filter((node) => node.type === type).length;
    if (total || type === 'reservoir' || type === 'junction') counts.push(count(total, nodeNames[type].toLowerCase()));
  }
  counts.push(count(model.pipes.length, 'pipe'));
  if (model.pumps?.length) counts.push(count(model.pumps.length, 'pump'));
  if (model.orifices?.length) counts.push(count(model.orifices.length, 'orifice'));
  for (const [type, { collection }] of Object.entries(controlValves)) {
    if (model[collection]?.length) counts.push(count(model[collection].length, linkNames[type]));
  }
  byId('model-meta').textContent = counts.join(' · ');
  byId('model-status').textContent = dirty ? 'Unsaved changes' : exampleOpen ? 'Example model' : 'Network model';
  resetButton.textContent = exampleOpen ? 'Reset six-pipe loop' : 'Six-pipe loop';
  resetButton.disabled = solving || state.loadingReference || !state.example;
  for (const button of workedButtons) button.disabled = solving || state.loadingReference;
  const cannotSolve = solving || !networkLinks(model).length;
  runButton.disabled = cannotSolve;
  resultsRunButton.disabled = cannotSolve;
  const propertiesRunButton = byId('properties-solve');
  if (propertiesRunButton) propertiesRunButton.disabled = cannotSolve;
}

function setFileStatus(message, error = false) {
  const node = byId('file-status');
  node.hidden = !message;
  node.textContent = message;
  node.classList.toggle('error', error);
}

function updateDirtyState(inputs = hydraulicKey(state.model)) {
  if (!state.dirty) setFileStatus('');
  const positions = Object.entries(state.layout);
  state.dirty = inputs !== savedInputs || state.name !== savedName || state.drawingType !== savedDrawingType ||
    positions.length !== Object.keys(savedLayout).length ||
    positions.some(([id, [x, y]]) => x !== savedLayout[id]?.[0] || y !== savedLayout[id]?.[1]);
  updateModelHeader();
}

function commitHydraulicEdit(changes) {
  if (!history.commitHydraulic(changes)) return;
  invalidateResults();
}

function editHydraulicInput(input, target, key, value, message) {
  editHydraulicInputs(input, [hydraulicChange(target, key, value)], message);
}

function editHydraulicInputs(input, changes, message) {
  if (!history.editHydraulic(input, changes)) return;
  invalidateResults(message);
}

function scaledPipeLengthM(fromId, toId) {
  const a = state.layout[fromId];
  const b = state.layout[toId];
  if (!a || !b) return 30.48;
  const dx = (b[0] - a[0]) * gridDivisions[0] * view.gridStepM;
  const dy = (b[1] - a[1]) * gridDivisions[1] * view.gridStepM;
  const nFrom = state.model?.nodes?.find(({ id }) => id === fromId);
  const nTo = state.model?.nodes?.find(({ id }) => id === toId);
  const dz = (nTo?.elevationM ?? 0) - (nFrom?.elevationM ?? 0);
  return Math.max(0.01, Math.hypot(dx, dy, dz));
}

function updateScaleBar() {
  if (!mapScaleBar) return;
  const [unit, scale] = units[state.units].length;
  if (gridStepUnit) gridStepUnit.textContent = unit;
  if (gridStepInput && document.activeElement !== gridStepInput) {
    gridStepInput.value = String(Number((view.gridStepM * scale).toFixed(2)));
  }
  drawToScaleButton?.setAttribute('aria-pressed', String(view.drawToScale));
  mapScaleBar.hidden = !view.drawToScale;
  if (!view.drawToScale) return;
  const rect = map.getBoundingClientRect();
  const gridPx = Math.max(12, (rect.width * view.zoom) / gridDivisions[0]);
  const grids = gridPx < 36 ? Math.ceil(60 / gridPx) : 1;
  const barPx = Math.min(180, Math.round(gridPx * grids));
  const barLen = (grids * view.gridStepM * scale).toFixed(1);
  const ruler = element('div', 'map-scale-ruler');
  ruler.style.width = `${barPx}px`;
  mapScaleBar.replaceChildren(
    element('span', '', `Scale: ${barLen} ${unit} (${grids} grid${grids > 1 ? 's' : ''})`),
    ruler,
  );
}

drawToScaleButton?.addEventListener('click', () => {
  view.drawToScale = !view.drawToScale;
  if (view.drawToScale && !view.snap) {
    view.snap = true;
    drawMap();
  }
  updateScaleBar();
});

gridStepInput?.addEventListener('change', () => {
  const val = Number(gridStepInput.value);
  const [, scale] = units[state.units].length;
  if (Number.isFinite(val) && val > 0) {
    view.gridStepM = val / scale;
    updateScaleBar();
  }
});

function commitLayoutMove(positions) {
  const changes = [];
  for (const [id, after] of positions) {
    const before = state.layout[id];
    if (before[0] !== after[0] || before[1] !== after[1]) changes.push({ id, before, after });
  }
  if (!changes.length) return false;
  for (const { id, after } of changes) state.layout[id] = after;
  history.push({ type: 'move', changes });
  if (view.drawToScale && state.model?.pipes) {
    const moved = new Set(changes.map(({ id }) => id));
    const lengthChanges = state.model.pipes
      .filter((p) => moved.has(p.from) || moved.has(p.to))
      .map((p) => hydraulicChange(p, 'lengthM', scaledPipeLengthM(p.from, p.to)));
    if (lengthChanges.length) {
      applyHydraulicChanges(lengthChanges, true);
      invalidateResults('Scaled pipe lengths updated from drawing. Run the solver to recalculate.');
      renderInspector();
    }
  }
  updateDirtyState();
  return true;
}

function selectedRiserNodes() {
  if (state.selectedNodes.size !== 2) return null;
  const ids = [...state.selectedNodes];
  if (!state.model.pipes.some(({ from, to }) => ids.includes(from) && ids.includes(to))) return null;
  const elevations = ids.map((id) => state.model.nodes.find((node) => node.id === id)?.elevationM ?? 0);
  return elevations.every(Number.isFinite) && elevations[0] !== elevations[1] ? ids : null;
}

function arrangeNodes(action, axis) {
  if (action === 'riser') {
    const ids = selectedRiserNodes();
    if (drag || !ids) return;
    const [first, second] = ids;
    const anchor = ids.includes(state.selected) ? state.selected : first;
    if (commitLayoutMove([[anchor === first ? second : first, [...state.layout[anchor]]]])) drawMap();
    return;
  }
  const ids = [...state.selectedNodes];
  const align = action === 'align';
  if (drag || ids.length < (align ? 2 : 3)) return;
  const changes = new Map();
  if (align) {
    const average = ids.reduce((sum, id) => sum + state.layout[id][axis], 0) / ids.length;
    const divisions = gridDivisions[axis];
    const coordinate = view.snap ? Math.round(average * divisions) / divisions : average;
    for (const id of ids) {
      const point = [...state.layout[id]];
      point[axis] = coordinate;
      changes.set(id, point);
    }
  } else {
    ids.sort((a, b) => state.layout[a][axis] - state.layout[b][axis]);
    const start = state.layout[ids[0]][axis];
    const end = state.layout[ids.at(-1)][axis];
    for (const [index, id] of ids.slice(1, -1).entries()) {
      const point = [...state.layout[id]];
      point[axis] = start + (end - start) * (index + 1) / (ids.length - 1);
      changes.set(id, point);
    }
  }
  for (const [id, point] of changes) {
    if (Math.abs(point[axis] - state.layout[id][axis]) < 1e-12) changes.delete(id);
  }
  const { worldWidth, height } = schematicViewport();
  const distance = (a, b) => Math.hypot((a[0] - b[0]) * worldWidth, (a[1] - b[1]) * height);
  for (const [id, point] of changes) {
    for (const [other, before] of Object.entries(state.layout)) {
      if (id === other) continue;
      const gap = distance(point, changes.get(other) ?? before);
      if (gap < 40 && gap + 1e-8 < distance(state.layout[id], before)) {
        setTool('select', 'That arrangement would put nodes too close together.');
        return;
      }
    }
  }
  if (commitLayoutMove(changes)) {
    view.fit = false;
    setTool('select', align ? 'Selected nodes aligned.' : 'Selected nodes spaced evenly.');
  } else {
    setTool('select', align ? 'The selected nodes are already aligned on that axis.'
      : 'The selected nodes are already evenly spaced on that axis.');
  }
}

function replayLayoutMove(redo = false) {
  if (drag) return;
  const entry = history.take(redo);
  if (!entry) return;
  if (entry.type === 'hydraulic') {
    applyHydraulicChanges(entry.changes, redo);
    invalidateResults(redo ? 'Hydraulic edit redone. Run the solver to recalculate.'
      : 'Hydraulic edit undone. Run the solver to recalculate.');
    renderZoneList();
    renderInspector();
    return;
  }
  if (entry.type === 'paste') {
    applyBranchPaste(entry, redo);
    return;
  }
  if (entry.type === 'link') {
    applyLinkEdit(entry, redo ? entry.added : !entry.added);
    return;
  }
  if (entry.type === 'node') {
    applyNodeEdit(entry, redo ? entry.added : !entry.added);
    return;
  }
  for (const { id, before, after } of entry.changes) state.layout[id] = redo ? after : before;
  view.fit = false;
  updateDirtyState();
  drawMap();
}

function clearMoveHistory() {
  history.clear();
}

function commitLinkEdit(kind, link, added) {
  const collection = linkCollection(kind);
  const items = state.model[collection];
  recordLinkEdit([{ kind, link, collection, hadCollection: Boolean(items),
    index: added ? items?.length ?? 0 : items.indexOf(link) }], added, link.id);
}

function recordLinkEdit(links, added, primary) {
  const entry = { type: 'link', links, added, primary };
  history.push(entry);
  applyLinkEdit(entry, added);
}

function removeMissingFluidZones(items) {
  const zones = new Set((state.model.fluidZones ?? []).map(({ id }) => id));
  for (const item of items) {
    if (item.fluidZoneId !== undefined && !zones.has(item.fluidZoneId)) delete item.fluidZoneId;
  }
}

function rebuildAfterTopologyEdit(selected) {
  state.result = null;
  rebuildModelView(selected);
}

function applyLinkEdit({ links, primary }, insert) {
  const { model } = state;
  const ids = new Set(links.map(({ link }) => link.id));
  if (insert) {
    removeMissingFluidZones(links.map(({ link }) => link));
    for (const { link, collection, index } of links) {
      model[collection] ??= [];
      model[collection].splice(index, 0, link);
    }
  } else {
    for (const [collection, entries] of Map.groupBy(links, ({ collection }) => collection)) {
      const removed = new Set(entries.map(({ link }) => link));
      const remaining = model[collection].filter((link) => !removed.has(link));
      if (!entries[0].hadCollection && !remaining.length) delete model[collection];
      else model[collection] = remaining;
    }
  }
  const selected = insert ? (links.length === 1 ? primary : null) : ids.has(state.selected) ? null : state.selected;
  rebuildAfterTopologyEdit(selected);
  if (insert && links.length > 1) {
    setTool('select-links');
    state.selectedLinks = ids;
    selectElement(primary, true);
  }
  const { kind } = links[0];
  const label = links.length === 1 ? linkNames[kind] : `${links.length} links`;
  const action = insert ? (links.length > 1 ? 'restored' : kind === 'pipe' ? 'connected' : 'added') : 'removed';
  invalidateResults(`${label} ${action}. Run the solver to recalculate.`);
}

function deleteSelectedLinks() {
  if (drag || state.selectedLinks.size < 2) return;
  const links = linkCollections.flatMap((collection) => (state.model[collection] ?? []).flatMap((link, index) =>
    state.selectedLinks.has(link.id) ? [{ link, collection, index, kind: linkType(link), hadCollection: true }] : []));
  if (links.length < 2 || !confirm(`Delete ${links.length} selected links?`)) return;
  const primary = state.selectedLinks.has(state.selected) ? state.selected : links[0].link.id;
  recordLinkEdit(links, false, primary);
  map.focus({ preventScroll: true });
}

function commitNodeEdit(nodes, added, primary, newLinks = [], source = null) {
  const { model } = state;
  const ids = new Set(nodes.map(({ node }) => node.id));
  const links = added ? newLinks : linkCollections.flatMap((collection) =>
    (model[collection] ?? []).flatMap((link, index) =>
      ids.has(link.from) || ids.has(link.to) ? [{ collection, link, index }] : []));
  if (!added && (nodes.length > 1 || links.length)) {
    const description = nodes.length > 1 ? `${nodes.length} selected nodes` : nodes[0].node.id;
    const connected = links.length ? ` and ${links.length} connected ${links.length === 1 ? 'link' : 'links'}` : '';
    if (!confirm(`Delete ${description}${connected}?`)) return false;
  }
  const entry = { type: 'node', nodes, added, primary, links, source };
  history.push(entry);
  applyNodeEdit(entry, added);
  return true;
}

function applyNodeEdit({ nodes, primary, links, source }, insert) {
  const { model } = state;
  const ids = new Set(nodes.map(({ node }) => node.id));
  if (insert) {
    removeMissingFluidZones([...nodes.map(({ node }) => node), ...links.map(({ link }) => link)]);
    for (const { node, index, position } of nodes) {
      model.nodes.splice(index, 0, node);
      state.layout[node.id] = position;
    }
    for (const { collection, link, index } of links) model[collection].splice(index, 0, link);
  } else {
    for (const [collection, entries] of Map.groupBy(links, ({ collection }) => collection)) {
      const removed = new Set(entries.map(({ link }) => link));
      model[collection] = model[collection].filter((link) => !removed.has(link));
    }
    model.nodes = model.nodes.filter(({ id }) => !ids.has(id));
    for (const id of ids) delete state.layout[id];
  }
  if (insert && source) view.fit = true;
  rebuildAfterTopologyEdit(insert ? (nodes.length === 1 ? primary : null) : source);
  if (insert && nodes.length > 1) {
    state.selectedNodes = ids;
    selectElement(primary, true);
  }
  const label = source ? 'Riser' : nodes.length === 1 ? 'Node' : `${nodes.length} nodes`;
  const action = insert ? (nodes.length === 1 ? 'placed' : 'restored') : 'removed';
  invalidateResults(`${label} ${action}. Run the solver to recalculate.`);
}

function deleteNodes(ids) {
  const nodes = state.model.nodes.flatMap((node, index) =>
    ids.has(node.id) ? [{ node, index, position: state.layout[node.id] }] : []);
  if (!nodes.length) return;
  const primary = ids.has(state.selected) ? state.selected : nodes[0].node.id;
  if (commitNodeEdit(nodes, false, primary)) map.focus({ preventScroll: true });
}

function deleteSelectedNodes() {
  if (!drag && state.selectedNodes.size > 1) deleteNodes(state.selectedNodes);
}

function selectedNodeIds() {
  if (state.selectedNodes.size) return state.selectedNodes;
  return Object.hasOwn(state.layout, state.selected) ? new Set([state.selected]) : new Set();
}

function copyBranch() {
  const ids = selectedNodeIds();
  if (drag || !ids.size) return;
  const { model } = state;
  const links = linkCollections.flatMap((collection) => (model[collection] ?? [])
    .filter(({ from, to }) => ids.has(from) && ids.has(to))
    .map((link) => ({ collection, link, draft: orificeDrafts.get(link) })));
  branchClipboard = structuredClone({
    nodes: model.nodes.filter(({ id }) => ids.has(id)),
    links,
    layout: Object.fromEntries([...ids].map((id) => [id, state.layout[id]])),
  });
  updateViewControls();
  const help = byId('tool-help');
  help.textContent = `Copied ${ids.size} ${ids.size === 1 ? 'node' : 'nodes'} and ${links.length} ${links.length === 1 ? 'link' : 'links'}.`;
  help.hidden = false;
}

function findPasteOffset(layout, viewport) {
  const points = Object.values(layout);
  const [columns, rows] = gridDivisions;
  const candidates = [];
  for (let x = -columns; x <= columns; x += 1) {
    for (let y = -rows; y <= rows; y += 1) candidates.push([x / columns, y / rows]);
  }
  const { width, height } = viewport;
  const fits = ([dx, dy], visible) => points.every(([x, y]) => {
    const point = [x + dx, y + dy];
    const [screenX, screenY] = projectPoint(point, viewport);
    return inViewport(point, 1, 1) && (!visible || inViewport([screenX - 18, screenY - 18],
      width - 36, height - 36)) && hasRoom(point, null, viewport);
  });
  candidates.sort(([ax, ay], [bx, by]) => Math.hypot(ax - 0.09, ay - 0.12) - Math.hypot(bx - 0.09, by - 0.12));
  return candidates.find((offset) => fits(offset, true)) ?? candidates.find((offset) => fits(offset, false));
}

function pasteBranch() {
  if (drag || !branchClipboard) return;
  const offset = findPasteOffset(branchClipboard.layout, schematicViewport());
  if (!offset) {
    const help = byId('tool-help');
    help.textContent = 'There is no open space for this branch at its current spacing.';
    help.hidden = false;
    return;
  }
  // Each paste needs independent nested settings, including pump curves and columns.
  const clipboard = structuredClone(branchClipboard);
  const used = [...state.model.nodes, ...networkLinks()];
  const ids = new Map();
  const layout = {};
  const nodes = clipboard.nodes.map((node) => {
    const id = nextId(used, 'N');
    const copy = { ...node, id };
    ids.set(node.id, id);
    layout[id] = clipboard.layout[node.id].map((value, axis) => value + offset[axis]);
    used.push(copy);
    return copy;
  });
  const groups = [...Map.groupBy(clipboard.links, ({ collection }) => collection)]
    .map(([collection, entries]) => ({
      collection,
      hadCollection: Object.hasOwn(state.model, collection),
      links: entries.map(({ link, draft }) => {
        const copy = { ...link, id: nextId(used, linkIdPrefixes[collection]), from: ids.get(link.from), to: ids.get(link.to) };
        if (draft) orificeDrafts.set(copy, draft);
        used.push(copy);
        return copy;
      }),
    }));
  const entry = { type: 'paste', nodes, groups, layout };
  history.push(entry);
  applyBranchPaste(entry, true);
}

function applyBranchPaste({ nodes, groups, layout }, insert) {
  const { model } = state;
  const nodeIds = new Set(nodes.map(({ id }) => id));
  if (insert) {
    removeMissingFluidZones([...nodes, ...groups.flatMap(({ links }) => links)]);
    model.nodes.push(...nodes);
    for (const { collection, links } of groups) {
      model[collection] ??= [];
      model[collection].push(...links);
    }
    Object.assign(state.layout, layout);
    const viewport = schematicViewport();
    if (Object.entries(layout).some(([id, position]) =>
      !inViewport(projectPoint(position, viewport, view, id), viewport.width, viewport.height))) {
      view.fit = true;
    }
  } else {
    model.nodes = model.nodes.filter(({ id }) => !nodeIds.has(id));
    for (const { collection, links, hadCollection } of groups) {
      const pasted = new Set(links);
      const remaining = model[collection].filter((link) => !pasted.has(link));
      if (!hadCollection && !remaining.length) delete model[collection];
      else model[collection] = remaining;
    }
    for (const id of nodeIds) delete state.layout[id];
  }
  rebuildAfterTopologyEdit(null);
  if (insert) {
    state.selectedNodes = nodeIds;
    selectElement(nodes[0].id, true);
  }
  invalidateResults(insert ? 'Branch pasted. Connect it to the network as needed, then solve.'
    : 'Paste undone. Run the solver to recalculate.');
}

function invalidateResults(message = 'Run the solver to recalculate.') {
  state.revision += 1;
  const inputs = hydraulicKey(state.model);
  updateDirtyState(inputs);
  const { lastSolve, workedExample } = state;
  if (lastSolve?.inputs === inputs &&
      [...state.model.nodes, ...networkLinks()].every((item) => lastSolve.elements.has(item))) {
    state.result = lastSolve.result;
    if (workedExample) workedExample.whatIf = inputs === workedExample.originalInputs ? null : state.result;
    showSuccessfulSolveStatus(state.result);
    renderResults();
    return;
  }
  clearResults();
  if (networkLinks().length) {
    setStatus('Inputs changed', message);
  } else {
    setStatus('Model incomplete', 'Add a reservoir or tank and connect your network.');
  }
}

function setTool(tool, message) {
  if (tool !== state.tool) state.linkStart = null;
  if (tool !== 'select' && tool !== 'box-select') state.selectedNodes.clear();
  const selectingLinks = linkSelectionTools.includes(tool);
  const leavingLinkGroup = !selectingLinks && state.selectedLinks.size > 1;
  if (!selectingLinks) state.selectedLinks.clear();
  const enteringLinkSelection = selectingLinks && !linkSelectionTools.includes(state.tool);
  state.tool = tool;
  map.dataset.tool = tool;
  if (enteringLinkSelection) selectElement(null);
  else if (leavingLinkGroup) renderInspector();
  const hints = {
    select: selectHelp(),
    'select-links': selectHelp(),
    'box-select': 'Drag a box around the nodes you want to move together.',
    'box-select-links': 'Drag a box across the link lines you want to select.',
    reservoir: 'Click the schematic to place a reservoir, or press Enter on the schematic.',
    'top-up-tank': 'Click the schematic to place a top-up tank, or press Enter on the schematic.',
    'pressurized-tank': 'Click the schematic to place a pressurized tank, or press Enter on the schematic.',
    'fire-sprinkler': 'Click the schematic to place a fire sprinkler, then connect a supply pipe.',
    hydrant: 'Click the schematic to place a fire hydrant, then connect a supply pipe.',
    'add-riser': 'Select the node where the riser starts.',
    junction: 'Click the schematic to place a junction, or press Enter on the schematic.',
    pipe: state.linkStart ? `From ${state.linkStart}. Select the destination node.`
      : 'Select the starting node, then select the destination node.',
    orifice: state.linkStart ? `From ${state.linkStart}. Select the other orifice endpoint.`
      : 'Select the two endpoints of the orifice.',
    pump: state.linkStart ? `Suction at ${state.linkStart}. Select the discharge node.`
      : 'Select the suction node, then select the discharge node.',
    'submerged-pump': state.linkStart ? `Source tank ${state.linkStart}. Select the discharge junction.`
      : 'Select the source tank, then select the junction at the pump discharge.',
    move: 'Click the schematic to choose the new node position.',
  };
  const valveHint = state.linkStart ? `Upstream at ${state.linkStart}. Select the downstream junction.`
    : 'Select the upstream junction, then select the downstream junction.';
  byId('tool-help').textContent = message ?? hints[tool] ??
    (tool === 'vertical-pump' ? hints['submerged-pump'] : tool === 'fixed-rate-pump' ? hints.pump : valveHint);
  byId('tool-help').hidden = tool === 'select' && !message;
  for (const button of toolButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
    const toolName = button.dataset.tool;
    if (toolName === 'add-riser') {
      button.disabled = !state.model.nodes.length;
    } else if (submergedTools.includes(toolName)) {
      button.disabled = !state.model.nodes.some(isTank) ||
        !state.model.nodes.some(({ type }) => type === 'junction');
    } else {
      button.disabled = controlValves[toolName] ? state.model.nodes.filter(({ type }) => type === 'junction').length < 2
        : (Object.hasOwn(linkNames, toolName) || pumpLinkTools.includes(toolName)) && state.model.nodes.length < 2;
    }
  }
  for (const menu of toolbarMenus) {
    menu.toggleAttribute('data-active-tool', Boolean(menu.querySelector('[data-tool][aria-pressed="true"]')));
  }
  updateSelection();
}

function rebuildModelView(selected) {
  buildMap();
  buildOptions();
  selectElement(selected);
  setTool('select');
  updateModelHeader();
}

function chooseElement(id, fromMap = false) {
  if (state.tool === 'add-riser') {
    const node = state.model.nodes.find((node) => node.id === id);
    if (node) {
      selectElement(id);
      openRiserDialog(node);
    }
    return;
  }
  if (state.tool === 'select-links') {
    if (Object.hasOwn(state.layout, id) || !mapButtons.has(id)) {
      component.value = state.selected ?? '';
      return;
    }
    const group = state.selectedLinks;
    if (group.has(id)) {
      group.delete(id);
      selectElement(group.has(state.selected) ? state.selected : [...group].at(-1) ?? null, true);
    } else {
      group.add(id);
      selectElement(id, true);
    }
    return;
  }
  if (state.tool === 'select') {
    selectElement(id, state.selectedNodes.has(id));
    if (fromMap) openSelectedProperties();
    return;
  }
  if (state.tool === 'box-select' || state.tool === 'box-select-links') return;
  if (!Object.hasOwn(linkNames, state.tool) && !pumpLinkTools.includes(state.tool)) {
    setTool(state.tool, 'Choose an open spot on the schematic.');
    return;
  }
  component.value = state.selected ?? '';
  const node = state.model.nodes.find((node) => node.id === id);
  if (!node) return;
  if (submergedTools.includes(state.tool)) {
    if (state.linkStart ? node.type !== 'junction' : !isTank(node)) {
      setTool(state.tool, state.linkStart ? 'Select a junction at the pump discharge.' : 'Select a tank as the pump source.');
      return;
    }
  }
  const valveKind = controlValves[state.tool];
  if (valveKind && node.type !== 'junction') {
    const article = state.tool === 'fcv' ? 'An' : 'A';
    setTool(state.tool, `${article} ${linkNames[state.tool]} must connect two junctions. Use a pipe to connect a reservoir or tank.`);
    return;
  }
  if (!state.linkStart) {
    state.linkStart = id;
    setTool(state.tool);
    return;
  }
  if (state.linkStart === id) {
    setTool(state.tool, 'Choose a different node as the destination.');
    return;
  }
  const { model } = state;
  const kind = pumpLinkTools.includes(state.tool) ? 'pump' : state.tool;
  const prefix = linkIdPrefixes[linkCollection(kind)];
  const linkId = nextId([...networkLinks(), ...model.nodes], prefix);
  const endpoints = { id: linkId, from: state.linkStart, to: id };
  if (pumpLinkTools.includes(state.tool)) {
    const settings = state.tool === 'fixed-rate-pump' ? { massFlowKgS: null }
      : { curve: [blankCurvePoint(), blankCurvePoint()] };
    if (submergedTools.includes(state.tool)) {
      settings.inletElevationM = model.nodes.find(({ id }) => id === endpoints.from).elevationM;
    }
    if (state.tool === 'vertical-pump') {
      settings.column = { lengthM: Math.max(1, node.elevationM - settings.inletElevationM),
        diameterM: 0.1524, roughnessM: 0.000127 };
    }
    commitLinkEdit('pump', { ...endpoints, ...settings }, true);
  } else if (state.tool === 'orifice') {
    commitLinkEdit('orifice', { ...endpoints, diameterM: null, dischargeCoefficient: null }, true);
  } else if (valveKind) {
    commitLinkEdit(state.tool, { ...endpoints, diameterM: 0.1524, [valveKind.setting]: null }, true);
  } else {
    commitLinkEdit('pipe', {
      ...endpoints,
      lengthM: view.drawToScale ? scaledPipeLengthM(endpoints.from, endpoints.to) : 30.48,
      ...pipeDefaults,
    }, true);
  }
  properties.querySelector('input')?.focus();
}

function riserSourceElevation(node) {
  return node.type === 'reservoir' && node.elevationM === undefined ? 0 : node.elevationM;
}

function openRiserDialog(node) {
  const elevation = riserSourceElevation(node);
  if (!Number.isFinite(elevation)) {
    setTool('select', 'Enter a valid starting node elevation before adding a riser.');
    openSelectedProperties();
    return;
  }
  riserDialog.dataset.source = node.id;
  riserHeightInput.value = '';
  riserHeightInput.setCustomValidity('');
  byId('riser-unit').textContent = unitLabel('length');
  byId('riser-source').textContent = `From ${node.id} at ${display(elevation, 'length')} ${unitLabel('length')}`;
  riserDialog.showModal();
}

byId('riser-cancel').addEventListener('click', () => riserDialog.close());
riserDialog.addEventListener('close', () => {
  if (state.tool === 'add-riser') {
    setTool('select');
    map.focus({ preventScroll: true });
  }
});
riserHeightInput.addEventListener('input', () => riserHeightInput.setCustomValidity(''));
byId('riser-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const { model } = state;
  const source = model.nodes.find(({ id }) => id === riserDialog.dataset.source);
  const start = source && riserSourceElevation(source);
  const heightM = riserHeightInput.valueAsNumber / units[state.units].length[1];
  const elevationM = start + heightM;
  if (!Number.isFinite(elevationM) || elevationM === start) {
    riserHeightInput.setCustomValidity('Enter a nonzero rise or drop.');
    riserHeightInput.reportValidity();
    return;
  }
  const elements = [...model.nodes, ...networkLinks()];
  const id = nextId(elements, 'N');
  const zone = source.fluidZoneId === undefined ? {} : { fluidZoneId: source.fluidZoneId };
  const node = { id, type: 'junction', elevationM, demandM3s: 0, ...zone };
  const pipe = { id: nextId(elements, 'P'), from: source.id, to: id, lengthM: Math.abs(heightM), ...pipeDefaults, ...zone };
  const newNode = { node, index: model.nodes.length, position: [...state.layout[source.id]] };
  const newPipe = { collection: 'pipes', link: pipe, index: model.pipes.length };
  riserDialog.close();
  view.pan = false;
  commitNodeEdit([newNode], true, pipe.id, [newPipe], source.id);
  openSelectedProperties();
});

function hasRoom([x, y], excluded = null, { worldWidth, height } = schematicViewport()) {
  return Object.entries(state.layout).every(([id, [nodeX, nodeY]]) =>
    excluded?.has(id) || Math.hypot((x - nodeX) * worldWidth, (y - nodeY) * height) >= 40);
}

function placeNode(point) {
  const { tool, model, selected } = state;
  if (tool !== 'move' && !Object.hasOwn(nodeDefaults, tool)) return;
  if (!point || !hasRoom(point, tool === 'move' ? new Set([selected]) : null)) {
    setTool(tool, 'Choose an open spot farther from the other nodes.');
    return;
  }
  view.fit = false;
  if (tool === 'move') {
    commitLayoutMove([[selected, point]]);
    setTool('select');
    mapButtons.get(selected)?.focus({ preventScroll: true });
    return;
  }
  const id = nextId([...model.nodes, ...networkLinks(model)], 'N');
  const node = { id, type: tool, ...nodeDefaults[tool] };
  commitNodeEdit([{ node, index: model.nodes.length, position: point }], true, id);
  properties.querySelector('input')?.focus();
}

function deleteElement(item, type) {
  if (Object.hasOwn(linkNames, type)) {
    commitLinkEdit(type, item, false);
    map.focus({ preventScroll: true });
  } else {
    deleteNodes(new Set([item.id]));
  }
}

function deleteCurrentSelection() {
  if (drag) return;
  if (state.selectedLinks.size > 1) deleteSelectedLinks();
  else if (state.selectedNodes.size > 1) deleteSelectedNodes();
  else if (state.selected) {
    const item = selectedModelElement();
    if (item) deleteElement(item, item.type ?? linkType(item));
  }
}

function clearResults() {
  setHoveredElement(null);
  state.result = null;
  if (state.workedExample) state.workedExample.whatIf = null;
  if (!state.lastSolve) byId('result-method').textContent = 'Darcy–Weisbach';
  updateResultsDockStatus();
  updateMapResultsControl();
  renderWorkedValues();
  updateSelection();
  renderSelectedLinkResult();
}

function updateResultsDockStatus() {
  const hasSnapshot = Boolean(state.lastSolve);
  const stale = hasSnapshot && state.lastSolve.result !== state.result;
  resultData.hidden = !hasSnapshot;
  backToResultsButton.disabled = !hasSnapshot;
  byId('results-empty').hidden = hasSnapshot;
  byId('results-stale').hidden = !stale;
  resultData.toggleAttribute('data-stale', stale);
  for (const jump of resultData.querySelectorAll('.metric-jump[data-node]')) {
    jump.disabled = !resultNodeAvailable(jump.dataset.node);
  }
}

function selectResultElement(id, keepGroup = false) {
  if (!keepGroup && state.tool !== 'select') setTool('select');
  selectElement(id, keepGroup);
  if (mapButtons.get(id)?.hidden) viewSchematicToFit();
}

function resultNodeAvailable(id) {
  return state.model.nodes.some((node) => node.id === id && state.lastSolve?.elements.has(node));
}

function jumpToResultNode(id) {
  if (!resultNodeAvailable(id)) return;
  const row = resultRow(id);
  if (!row) return;
  revealResultRow(row, true);
  selectResultElement(id);
  row.querySelector('button').focus({ preventScroll: true });
}

function revealResultRow(row, clearSelectedOnly = false) {
  const table = row.closest('table');
  const view = resultTables.get(table);
  if (!view || (!row.hidden && !clearSelectedOnly)) return;
  const entry = view.rows.find(({ tr }) => tr === row);
  // Reveal the target without changing the search when it already matches.
  if (!entry.searchMatches) view.search.value = '';
  if (clearSelectedOnly || !entry.checkbox?.checked) view.selectedOnly.checked = false;
  updateTableRows(table, view);
}

function nodeJumpMetric(label, value, unit, id, buttonId) {
  const card = metric(label, value, unit, id);
  if (!id) return card;
  const jump = addMetricJump(card, buttonId, `Show ${id} in Nodes`, () => jumpToResultNode(id));
  jump.dataset.node = id;
  return card;
}

function addMetricJump(card, buttonId, label, activate) {
  const jump = element('button', 'metric-jump');
  jump.id = buttonId;
  jump.type = 'button';
  jump.title = label;
  jump.setAttribute('aria-label', label);
  jump.addEventListener('click', activate);
  card.querySelector('dd').append(jump);
  return jump;
}

function iterationsMetric(iterations) {
  const card = metric('Solver iterations', String(iterations), '', 'View diagnostics');
  const jump = addMetricJump(card, 'solver-diagnostics-jump', 'View solver diagnostics', () => {
    const diagnostics = byId('diagnostics');
    diagnostics.focus({ preventScroll: true });
    diagnostics.scrollIntoView({ block: 'nearest' });
  });
  jump.setAttribute('aria-controls', 'diagnostics');
  return card;
}

function toggleResultRow(view, id, checked) {
  const group = new Set(view.kind === 'node' ? state.selectedNodes : state.selectedLinks);
  if (checked) group.add(id);
  else group.delete(id);
  selectResultGroup(view, group, checked ? id : state.selected);
  if (checked && mapButtons.get(id)?.hidden) viewSchematicToFit();
}

function selectResultGroup(view, group, preferred) {
  const nodes = view.kind === 'node';
  const tool = nodes ? 'select' : 'select-links';
  const primary = group.has(preferred) ? preferred : group.values().next().value ?? null;
  if (state.tool !== tool) setTool(tool);
  if (nodes) state.selectedNodes = group;
  else state.selectedLinks = group;
  selectElement(primary, true);
}

function isSelectableResultMatch({ searchMatches, checkbox }) {
  return searchMatches && checkbox && !checkbox.disabled;
}

function isVisibleSelectableResultRow({ tr, checkbox }) {
  return !tr.hidden && checkbox && !checkbox.disabled;
}

function selectMatchingResultRows(view, matches, preferred) {
  const group = new Set(view.rows.filter(matches).map(({ id }) => id));
  if (!group.size) return;
  view.keyboardRange = null;
  selectResultGroup(view, group, preferred);
  if ([...group].some((id) => mapButtons.get(id)?.hidden)) viewSchematicToFit();
}

function clearResultSelection(view) {
  if (view) view.keyboardRange = null;
  selectElement(null);
}

function isFilteredExportRow({ searchMatches, checkbox }) {
  return searchMatches && Boolean(checkbox);
}

function updateResultSelectionActions({ kind, rows, status, edit, selectAll, clear, selectedOnly, exportSelected, exportFiltered }) {
  let visible = 0;
  let selected = 0;
  for (const { id, tr, searchMatches, checkbox } of rows) {
    if (checkbox?.checked) selected += 1;
    tr.hidden = !searchMatches || (selectedOnly.checked && !checkbox?.checked);
    if (!tr.hidden) visible += 1;
    else if (state.hovered === id) setHoveredElement(null);
  }
  const noun = selectedOnly.checked ? `selected ${kind}s` : `${kind}s`;
  const total = selectedOnly.checked ? selected : rows.length;
  const matchingText = visible || (selectedOnly.checked && selected)
    ? `${visible} of ${total} ${noun}` : `No matching ${noun}`;
  const message = selected && !selectedOnly.checked ? `${matchingText} · ${selected} selected` : matchingText;
  if (status.textContent !== message) status.textContent = message;
  selectAll.disabled = !rows.some(isSelectableResultMatch);
  clear.disabled = !rows.some(({ id }) => isSelected(id));
  edit.disabled = selected < 2;
  exportSelected.disabled = selected === 0;
  exportFiltered.disabled = !rows.some(isFilteredExportRow);
}

function csvText(value) {
  // A quoted CSV cell can still be interpreted as a formula by a spreadsheet.
  if (/^\s*[=+@-]|^[\t\r\n]/.test(value)) value = "'" + value;
  return /[",\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
}

function resultsCsv(headings, rows) {
  const lines = [headings.map(csvText).join(',')];
  for (const { id, values, sortValues } of rows) {
    const cells = values.map((value, index) => {
      const original = sortValues[index + 1];
      if (original == null) return '';
      // Keep the table's displayed precision and write valid, ungrouped CSV numbers.
      return typeof original === 'number' ? value.replaceAll(',', '') : csvText(value);
    });
    lines.push([csvText(id), ...cells].join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

function downloadResults({ kind, headings, rows }, scope) {
  const matches = rows.filter(scope === 'filtered' ? isFilteredExportRow : ({ checkbox }) => checkbox?.checked);
  if (!matches.length) return;
  const file = new Blob([resultsCsv(headings, matches)], { type: 'text/csv;charset=utf-8' });
  const type = kind === 'node' ? 'junctions' : 'pipes';
  const filename = `${modelFilename(state.name)}-${scope}-${type}.csv`;
  downloadFile(file, filename);
}

function zipCrc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function storedZip(files) {
  const encoder = new TextEncoder();
  const entries = [];
  const directory = [];
  let entryOffset = 0;
  let directorySize = 0;
  for (const { name, content } of files) {
    const filename = encoder.encode(name);
    const data = typeof content === 'string' ? encoder.encode(content) : content;
    const local = new Uint8Array(30);
    const header = new DataView(local.buffer);
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true); // ZIP version needed to extract.
    header.setUint16(6, 0x0800, true); // UTF-8 filenames. Method 0 stores bytes unchanged.
    header.setUint16(12, 0x0021, true); // DOS date for 1980-01-01.
    header.setUint32(14, zipCrc32(data), true);
    header.setUint32(18, data.length, true);
    header.setUint32(22, data.length, true);
    header.setUint16(26, filename.length, true);
    entries.push(local, filename, data);

    const central = new Uint8Array(46);
    const record = new DataView(central.buffer);
    record.setUint32(0, 0x02014b50, true);
    record.setUint16(4, 20, true); // ZIP version used to write the entry.
    // The central header repeats the local fields from version needed through extra length.
    central.set(local.subarray(4), 6);
    record.setUint32(42, entryOffset, true);
    directory.push(central, filename);
    entryOffset += local.length + filename.length + data.length;
    directorySize += central.length + filename.length;
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, entryOffset, true);
  return new Blob([...entries, ...directory, end.buffer], { type: 'application/zip' });
}

function resultsArchiveData(result, name) {
  const tables = [
    ...[...resultTables.values()].map(({ kind, headings, rows }) => ({
      filename: kind === 'node' ? 'nodes.csv' : 'pipes.csv', headings, rows,
    })),
    ...[...equipmentExportTables].map(([filename, table]) => ({ filename, ...table })),
  ];
  const files = tables.map(({ filename, headings, rows }) => ({ name: filename, content: resultsCsv(headings, rows) }));
  const { warnings } = solveWarnings(result);
  const displayUnits = unitSystem.selectedOptions[0].textContent;
  const freshness = result === state.result ? 'Current' : 'Out of date';
  files.push({
    name: 'summary.txt',
    content: [
      'Results summary',
      '',
      `Model name — ${name}`,
      `Display units — ${displayUnits}`,
      `Results status — ${freshness}`,
      '',
      'Solver warnings',
      ...(warnings.length ? warnings.map((warning) => `- ${warning}`) : ['None']),
      '',
    ].join('\r\n'),
  });
  return { files, report: { name, displayUnits, freshness, warnings, tables } };
}

async function downloadAllResults() {
  const result = state.lastSolve?.result;
  if (!result || exportAllResults.disabled) return;
  const name = state.name.trim() || 'Untitled network';
  const filename = modelFilename(state.name) + '-results.zip';
  const label = exportAllResults.textContent;
  exportAllResults.disabled = true;
  exportAllResults.textContent = 'Preparing ZIP…';
  try {
    const { files, report } = resultsArchiveData(result, name);
    const svg = exportSchematicSvg(name);
    const reportModule = import('./results-report.mjs');
    const [png, { buildResultsPdf }] = await Promise.all([rasterizeSchematic(svg), reportModule]);
    const pdf = await buildResultsPdf(report, png);
    files.push({ name: 'schematic.svg', content: svg }, { name: 'schematic.png', content: png });
    files.push({ name: 'results-report.pdf', content: pdf });
    downloadFile(storedZip(files), filename);
    setFileStatus('');
  } catch {
    setFileStatus('Could not export the Results ZIP. Try Export All Results again.', true);
  } finally {
    exportAllResults.textContent = label;
    exportAllResults.disabled = false;
  }
}

function focusResultRowByKey(row, key) {
  const sibling = key === 'ArrowUp' || key === 'End' ? 'previousElementSibling' : 'nextElementSibling';
  const first = key === 'Home' ? row.parentElement.firstElementChild
    : key === 'End' ? row.parentElement.lastElementChild : row[sibling];
  for (let next = first; next; next = next[sibling]) {
    const button = next.querySelector('button:enabled');
    if (next.hidden || !button) continue;
    focusResultRow(next, button);
    return true;
  }
  return false;
}

function focusResultRow(row, button) {
  row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  button.focus({ preventScroll: true });
}

function extendResultSelection(view, id, key) {
  const visible = view.rows.filter(isVisibleSelectableResultRow);
  const start = visible.findIndex((entry) => entry.id === id);
  const end = key === 'Home' ? 0 : key === 'End' ? visible.length - 1
    : start + (key === 'ArrowUp' ? -1 : 1);
  if (start < 0 || !visible[end]) return;

  const previous = view.kind === 'node' ? state.selectedNodes : state.selectedLinks;
  const lastRange = view.keyboardRange;
  const anchor = lastRange?.group === previous && lastRange.end === id && state.selected === id
    ? visible.findIndex((entry) => entry.id === lastRange.anchor) : -1;
  const anchorIndex = anchor < 0 ? start : anchor;
  const base = anchor < 0 ? new Set(previous) : lastRange.base;
  const range = visible.slice(Math.min(anchorIndex, end), Math.max(anchorIndex, end) + 1);
  const group = new Set([...base, ...range.map((entry) => entry.id)]);
  const destination = visible[end];
  selectResultGroup(view, group, destination.id);
  view.keyboardRange = { anchor: visible[anchorIndex].id, end: destination.id, base, group };
  if (mapButtons.get(destination.id)?.hidden) viewSchematicToFit();
  focusResultRow(destination.tr, destination.tr.querySelector('button'));
}

function populateTable(table, headings, rows, archiveName) {
  const view = resultTables.get(table);
  const header = element('thead');
  const headerRow = header.insertRow();
  for (const [column, heading] of headings.entries()) {
    const cell = element('th');
    cell.scope = 'col';
    if (view) {
      const sort = element('button', 'result-sort', heading);
      sort.type = 'button';
      sort.addEventListener('click', () => {
        view.ascending = view.column !== column || !view.ascending;
        view.column = column;
        updateTableRows(table, view);
      });
      cell.append(sort);
    } else cell.textContent = heading;
    headerRow.append(cell);
  }
  const body = element('tbody');
  const rendered = rows.map(({ id, values, negativePressure, sortValues, searchText, bulkKind }) => {
    const tr = body.insertRow();
    tr.dataset.element = id;
    tr.classList.toggle('hovered', state.hovered === id);
    const button = element('button', '', id);
    button.type = 'button';
    button.setAttribute('aria-keyshortcuts',
      `ArrowUp ArrowDown Home End Enter Escape Delete${view ? ' Control+A Meta+A' : ''}${bulkKind ? ' Space Shift+ArrowUp Shift+ArrowDown Shift+Home Shift+End' : ''}`);
    const idCell = tr.insertCell();
    let checkbox;
    if (bulkKind) {
      const controls = element('div', 'result-row-controls');
      checkbox = element('input');
      checkbox.type = 'checkbox';
      checkbox.setAttribute('aria-label', `Select ${bulkKind} ${id}`);
      checkbox.setAttribute('aria-keyshortcuts', 'Control+A Meta+A Escape');
      checkbox.addEventListener('change', () => {
        const hadFocus = document.activeElement === checkbox;
        toggleResultRow(view, id, checkbox.checked);
        if (hadFocus && tr.hidden) {
          const next = table.tBodies[0].querySelector('tr:not([hidden]) input:not(:disabled)');
          (next ?? view.selectedOnly).focus();
        }
      });
      controls.append(checkbox, button);
      idCell.append(controls);
    } else idCell.append(button);
    tr.addEventListener('click', (event) => {
      if (event.detail > 1 || event.target === checkbox || !mapButtons.has(id)) return;
      selectResultElement(id, checkbox?.checked);
    });
    const inspectRow = () => {
      if (!mapButtons.has(id)) return;
      if (state.selected !== id) selectResultElement(id, checkbox?.checked);
      openSelectedProperties();
    };
    tr.addEventListener('dblclick', (event) => {
      if (event.target === checkbox) return;
      event.preventDefault();
      inspectRow();
    });
    tr.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && table.querySelector('tr.selected')) {
        event.preventDefault();
        event.stopPropagation();
        clearResultSelection(view);
        if (tr.hidden) view.selectedOnly.focus();
        return;
      }
      if (!view || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'a') return;
      event.preventDefault();
      if (!event.repeat) selectMatchingResultRows(view, isVisibleSelectableResultRow, id);
    });
    button.addEventListener('keydown', (event) => {
      if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        if (event.shiftKey && checkbox && !checkbox.disabled) {
          extendResultSelection(view, id, event.key);
          return;
        }
        if (view) view.keyboardRange = null;
        focusResultRowByKey(tr, event.key);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        if (!event.repeat) inspectRow();
      } else if (event.key === 'Delete' && isSelected(id)) {
        event.preventDefault();
        if (event.repeat) return;
        deleteCurrentSelection();
        if (!mapButtons.has(id)) resultPicker.focus({ preventScroll: true });
      } else if (event.key === ' ' && checkbox) {
        event.preventDefault();
        if (event.repeat || checkbox.disabled) return;
        checkbox.click();
        if (tr.hidden && !focusResultRowByKey(tr, 'ArrowDown') && !focusResultRowByKey(tr, 'ArrowUp')) {
          view.selectedOnly.focus();
        }
      }
    });
    for (const [index, value] of values.entries()) {
      const cell = tr.insertCell();
      cell.textContent = value;
      cell.classList.toggle('result-number', typeof sortValues?.[index + 1] === 'number');
      if (index === 1 && negativePressure) cell.classList.add('negative');
    }
    return { id, tr, values, sortValues, searchText, checkbox };
  });
  table.replaceChildren(header, body);
  if (archiveName) equipmentExportTables.set(archiveName, { headings, rows });
  if (view) {
    view.headings = headings;
    view.rows = rendered;
    if (view.column >= headings.length) {
      view.column = 0;
      view.ascending = true;
    }
    updateTableRows(table, view);
  }
}

function compareTableValues(left, right, direction) {
  if (left == null) return right == null ? 0 : 1;
  if (right == null) return -1;
  const order = typeof left === 'number' && typeof right === 'number'
    ? left - right : resultCollator.compare(left, right);
  return direction * order;
}

function updateTableRows(table, view) {
  const { column, ascending, search, rows } = view;
  view.keyboardRange = null;
  setHoveredElement(null);
  const query = search.value.trim().toLowerCase();
  const terms = query ? query.split(/\s+/) : [];
  const direction = ascending ? 1 : -1;
  const sorted = [...rows].sort((left, right) =>
    compareTableValues(left.sortValues[column], right.sortValues[column], direction) ||
    resultCollator.compare(left.id, right.id));
  for (const row of sorted) {
    row.searchMatches = terms.every((term) => row.searchText.includes(term));
  }
  table.tBodies[0].append(...sorted.map(({ tr }) => tr));
  view.rows = sorted;
  for (const [index, header] of [...table.tHead.rows[0].cells].entries()) {
    if (index === column) header.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
    else header.removeAttribute('aria-sort');
  }
  updateResultSelectionActions(view);
}

function metric(label, value, unit, detail) {
  const block = element('div', 'metric');
  const title = element('dt', '', label);
  if (detail) title.append(element('span', 'metric-detail', detail));
  const data = element('dd', '', value);
  if (unit) data.append(element('small', '', ` ${unit}`));
  block.append(title, data);
  return block;
}

function workedReadings(result, readings) {
  const values = new Map();
  if (!result) return values;
  for (const [label, value, unit, digits] of readings(result)) {
    if (typeof value === 'string' || Number.isFinite(value)) values.set(label, { value, unit, digits });
  }
  return values;
}

function formatWorkedReading(reading) {
  if (!reading) return '—';
  const { value, unit, digits } = reading;
  if (typeof value === 'string') return value;
  return `${display(value, unit ?? 'coefficient', digits)} ${unit ? unitLabel(unit) : '%'}`;
}

function workedChangeCell(before, after) {
  if (!Number.isFinite(before?.value) || !Number.isFinite(after?.value)) return element('td', '', '—');
  const { value, unit, digits } = before;
  const difference = after.value - value;
  const displayUnit = unit ?? 'coefficient';
  const suffix = unit ? unitLabel(unit) : 'pp';
  const cell = element('td', '', `${display(difference, displayUnit, digits, 'exceptZero')} ${suffix}`);
  const percent = displayPercentChange(value, difference, displayUnit, digits);
  const rate = element('span', 'change-rate', percent);
  if (percent === 'n/a') rate.title = 'Percent change is unavailable when the original displays as zero.';
  cell.append(rate);
  return cell;
}

function renderWorkedValues() {
  const table = byId('worked-values');
  const { readings, original, whatIf } = state.workedExample ?? {};
  const originalValues = workedReadings(original, readings);
  const whatIfValues = workedReadings(whatIf, readings);
  const labels = new Set([...originalValues.keys(), ...whatIfValues.keys()]);
  const body = table.tBodies[0];
  body.replaceChildren();
  for (const label of labels) {
    const before = originalValues.get(label);
    const after = whatIfValues.get(label);
    const beforeText = formatWorkedReading(before);
    const afterText = formatWorkedReading(after);
    const heading = element('th', '', label);
    heading.scope = 'row';
    const row = body.insertRow();
    row.append(heading, element('td', '', beforeText),
      element('td', before && after && beforeText !== afterText ? 'changed' : '', afterText),
      workedChangeCell(before, after));
  }
  table.hidden = !labels.size;
}

function renderProfilePanel(result) {
  const section = byId('profile-section');
  const startSel = byId('profile-start');
  const endSel = byId('profile-end');
  const host = byId('profile-chart-host');
  const nodes = state.model?.nodes ?? [];
  section.hidden = nodes.length < 2;
  if (section.hidden) return;
  const prevStart = startSel.value;
  const prevEnd = endSel.value;
  startSel.replaceChildren(...nodes.map((n) => new Option(n.id, n.id)));
  endSel.replaceChildren(...nodes.map((n) => new Option(n.id, n.id)));
  const defaultStart = nodes.find((n) => n.type === 'reservoir' || isTank(n))?.id ?? nodes[0].id;
  const defaultEnd = [...nodes].reverse().find((n) => n.id !== defaultStart)?.id ?? nodes[0].id;
  startSel.value = nodes.some((n) => n.id === prevStart) ? prevStart : defaultStart;
  endSel.value = nodes.some((n) => n.id === prevEnd) ? prevEnd : defaultEnd;

  const draw = () => {
    const activeResult = state.result ?? state.lastSolve?.result;
    const pts = findHydraulicPath(state.model, activeResult, startSel.value, endSel.value);
    if (!pts || pts.length < 2) {
      host.replaceChildren(element('p', 'element-detail', 'Select two distinct connected nodes to plot HGL and EGL.'));
      return;
    }
    const [lengthUnit, lengthScale] = units[state.units].length;
    host.replaceChildren(renderProfileSvg(pts, { lengthUnit, lengthScale }));
  };
  startSel.onchange = draw;
  endSel.onchange = draw;
  draw();
}

let epsData = null;
let epsTimer = null;

function renderEpsChart(steps, nodeId) {
  const host = byId('eps-chart-host');
  const [pUnit, pScale] = units[state.units].pressure;
  const pts = steps.map((s) => ({
    t: s.timeHours,
    p: (s.nodes.find((n) => n.id === nodeId)?.pressureGaugePa ?? 0) * pScale,
  }));
  const W = 540;
  const H = 190;
  const pad = { top: 20, right: 18, bottom: 30, left: 52 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const maxT = Math.max(1, pts.at(-1)?.t ?? 24);
  const ys = pts.map((p) => p.p);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const span = Math.max(1e-3, maxY - minY);
  const lo = minY - span * 0.12;
  const hi = maxY + span * 0.12;
  const x = (t) => pad.left + (t / maxT) * plotW;
  const y = (v) => pad.top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const svg = svgElement('svg', { viewBox: `0 0 ${W} ${H}`, class: 'profile-chart-svg', role: 'img', 'aria-label': `24-hour pressure profile for ${nodeId}` });
  for (let i = 0; i <= 4; i += 1) {
    const val = lo + (hi - lo) * (i / 4);
    const py = y(val);
    svg.append(svgElement('line', { x1: pad.left, y1: py, x2: W - pad.right, y2: py, stroke: '#dce5e6', 'stroke-width': 1 }));
    const label = svgElement('text', { x: pad.left - 6, y: py + 4, 'text-anchor': 'end', fill: '#52666d', 'font-size': 10 });
    label.textContent = val.toFixed(1);
    svg.append(label);
  }
  const d = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${x(pt.t).toFixed(1)},${y(pt.p).toFixed(1)}`).join(' ');
  svg.append(svgElement('path', { d, fill: 'none', stroke: '#006457', 'stroke-width': 2.2, 'data-eps-line': nodeId }));
  const curIdx = Number(byId('eps-slider').value);
  const curPt = pts[curIdx] ?? pts[0];
  if (curPt) {
    svg.append(svgElement('circle', { cx: x(curPt.t), cy: y(curPt.p), r: 4, fill: '#b14e2d', stroke: '#fff', 'stroke-width': 1.5 }));
  }
  const title = svgElement('text', { x: pad.left, y: 13, fill: '#006457', 'font-size': 10, 'font-weight': 600 });
  title.textContent = `${nodeId} gauge pressure (${pUnit}) over 24 hr`;
  svg.append(title);
  host.replaceChildren(svg);
}

function updateEpsSlice() {
  if (!epsData?.steps?.length) return;
  const slider = byId('eps-slider');
  const idx = Math.max(0, Math.min(epsData.steps.length - 1, Number(slider.value)));
  const step = epsData.steps[idx];
  byId('eps-hour-label').textContent = `${String(Math.round(step.timeHours)).padStart(2, '0')}:00`;
  const nodeId = byId('eps-node-select').value;
  const node = step.nodes.find((n) => n.id === nodeId);
  const junctions = step.nodes.filter((n) => n.type === 'junction');
  const minP = junctions.reduce((best, n) => (n.pressureGaugePa < best.pressureGaugePa ? n : best), junctions[0] ?? node);
  byId('eps-summary').textContent = node
    ? `At ${String(Math.round(step.timeHours)).padStart(2, '0')}:00 — ${node.id}: ${display(node.pressureGaugePa, 'pressure')} ${unitLabel('pressure')} · Min junction pressure (${minP.id}): ${display(minP.pressureGaugePa, 'pressure')} ${unitLabel('pressure')}`
    : '';
  renderEpsChart(epsData.steps, nodeId);
}

function renderEpsPanel() {
  const section = byId('eps-section');
  const nodes = (state.model?.nodes ?? []).filter((n) => n.type === 'junction');
  section.hidden = !nodes.length;
  if (section.hidden) return;
  const nodeSel = byId('eps-node-select');
  const prev = nodeSel.value;
  nodeSel.replaceChildren(...nodes.map((n) => new Option(n.id, n.id)));
  nodeSel.value = nodes.some((n) => n.id === prev) ? prev : nodes.at(-1).id;
  nodeSel.onchange = updateEpsSlice;
  byId('eps-slider').oninput = updateEpsSlice;
  byId('eps-back').onclick = () => {
    const s = byId('eps-slider');
    s.value = String(Math.max(0, Number(s.value) - 1));
    updateEpsSlice();
  };
  byId('eps-step').onclick = () => {
    const s = byId('eps-slider');
    s.value = String(Math.min(Number(s.max), Number(s.value) + 1));
    updateEpsSlice();
  };
  byId('eps-play').onclick = () => {
    const btn = byId('eps-play');
    if (epsTimer) {
      clearInterval(epsTimer);
      epsTimer = null;
      btn.textContent = 'Play';
      return;
    }
    btn.textContent = 'Pause';
    epsTimer = setInterval(() => {
      const s = byId('eps-slider');
      s.value = String((Number(s.value) + 1) % (Number(s.max) + 1));
      updateEpsSlice();
    }, 350);
  };
  byId('run-eps').onclick = async () => {
    byId('eps-summary').textContent = 'Running 24-hour extended-period simulation…';
    try {
      const res = await fetch('/api/solve-eps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state.model),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'EPS solve failed');
      epsData = data;
      const s = byId('eps-slider');
      s.max = String(data.steps.length - 1);
      s.value = '0';
      s.disabled = false;
      byId('eps-play').disabled = false;
      byId('eps-back').disabled = false;
      byId('eps-step').disabled = false;
      updateEpsSlice();
    } catch (err) {
      byId('eps-summary').textContent = err.message;
    }
  };
}

let fireFlowData = null;

function renderFireFlowTable() {
  const table = byId('fire-flow-table');
  if (!fireFlowData?.results?.length) {
    table.replaceChildren();
    return;
  }
  const pUnit = unitLabel('pressure');
  const qUnit = unitLabel('flow');
  const thead = element('thead');
  const headRow = element('tr');
  for (const h of ['Node', `Baseline (${pUnit})`, `Available (${qUnit})`, `Residual (${pUnit})`, `Min sys (${pUnit})`, 'Status']) {
    headRow.append(element('th', '', h));
  }
  thead.append(headRow);
  const tbody = element('tbody');
  for (const r of fireFlowData.results) {
    const tr = element('tr');
    for (const text of [
      r.id,
      display(r.baselinePressurePa, 'pressure'),
      display(r.availableFlowM3s, 'flow'),
      display(r.residualPressurePa, 'pressure'),
      `${display(r.minSystemPressurePa, 'pressure')} (${r.minSystemNodeId})`,
      r.pass ? 'Pass' : 'Fail',
    ]) {
      tr.append(element('td', '', text));
    }
    tbody.append(tr);
  }
  table.replaceChildren(thead, tbody);
}

function renderFireFlowPanel() {
  const section = byId('fire-flow-section');
  const junctions = (state.model?.nodes ?? []).filter((n) => n.type === 'junction');
  section.hidden = !junctions.length;
  if (section.hidden) return;
  byId('ff-pressure-unit').textContent = unitLabel('pressure');
  byId('ff-flow-unit').textContent = unitLabel('flow');
  const targetSelect = byId('ff-target-node');
  if (targetSelect && state.model) {
    const prev = targetSelect.value;
    const hydrants = state.model.nodes.filter((n) => n.type === 'hydrant');
    const junctions = state.model.nodes.filter((n) => n.type === 'junction');
    const opts = [];
    if (hydrants.length) opts.push(['__hydrants__', `All Hydrants (${hydrants.length})`]);
    opts.push(['__all__', `All Hydrants & Junctions (${hydrants.length + junctions.length})`]);
    for (const h of hydrants) opts.push([h.id, `${h.id} (Hydrant)`]);
    for (const j of junctions) opts.push([j.id, `${j.id} (Junction)`]);
    targetSelect.replaceChildren(...opts.map(([v, label]) => {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = label;
      return o;
    }));
    if (opts.some(([v]) => v === prev)) targetSelect.value = prev;
  }
  renderFireFlowTable();
  byId('run-fire-flow').onclick = async () => {
    const [, pScale] = units[state.units].pressure;
    const [, qScale] = units[state.units].flow;
    const minResidualPa = Number(byId('ff-min-pressure').value) / pScale;
    const requiredFlowM3s = Number(byId('ff-req-flow').value) / qScale;
    const sel = targetSelect?.value || '__all__';
    const excludeNodeIds = (byId('ff-exclude-nodes')?.value || '').split(',').map((s) => s.trim()).filter(Boolean);
    const options = { minResidualPa, requiredFlowM3s, excludeNodeIds };
    if (sel === '__hydrants__') options.scope = 'hydrants';
    else if (sel === '__all__') options.scope = 'all';
    else options.targetNodeId = sel;
    byId('fire-flow-status').textContent = sel.startsWith('__') ? 'Running batch fire flow analysis…' : `Computing NFPA 291 rating curve for ${sel}…`;
    try {
      const res = await fetch('/api/fire-flow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: state.model, options }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Fire flow analysis failed');
      fireFlowData = data;
      const passed = data.results.filter((r) => r.pass).length;
      const single = !sel.startsWith('__') && data.results.length === 1 ? data.results[0] : null;
      byId('fire-flow-status').textContent = single
        ? `${single.id}: ${display(single.availableFlowM3s, 'flow')} ${unitLabel('flow')} (${single.nfpaClass?.label ?? ''}) · Limiting node ${single.minSystemNodeId}`
        : `${passed} of ${data.results.length} nodes meet the required fire flow.`;
      byId('export-fire-flow-csv').disabled = false;
      const chartWrap = byId('fire-flow-chart');
      const applyBtn = byId('ff-apply-canvas');
      if (single?.ratingCurve?.length >= 2) {
        const w = 440; const h = 150; const pad = 34;
        const maxQ = Math.max(...single.ratingCurve.map((p) => p.flowM3s), 1e-6);
        const maxP = Math.max(...single.ratingCurve.map((p) => p.residualPressurePa), minResidualPa, 1);
        const sx = (q) => pad + (q / maxQ) * (w - pad - 12);
        const sy = (p) => h - 22 - (p / maxP) * (h - 34);
        const pts = single.ratingCurve.map((p) => `${sx(p.flowM3s).toFixed(1)},${sy(p.residualPressurePa).toFixed(1)}`).join(' ');
        const minY = sy(minResidualPa).toFixed(1);
        chartWrap.innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="pump-chart" role="img" aria-label="NFPA 291 Hydrant Rating Curve">
          <line x1="${pad}" y1="${minY}" x2="${w - 12}" y2="${minY}" stroke="#b83227" stroke-dasharray="4 3" stroke-width="1.2"/>
          <polyline points="${pts}" fill="none" stroke="#006d5b" stroke-width="2.2"/>
          ${single.ratingCurve.map((p) => `<circle cx="${sx(p.flowM3s).toFixed(1)}" cy="${sy(p.residualPressurePa).toFixed(1)}" r="3" fill="#006d5b"/>`).join('')}
          <text x="${pad + 4}" y="${Math.max(12, Number(minY) - 4)}" fill="#b83227" font-size="10">Min ${display(minResidualPa, 'pressure')} ${unitLabel('pressure')}</text>
          <text x="${w / 2}" y="${h - 4}" text-anchor="middle" font-size="10">Flow (${unitLabel('flow')}) — Max ${display(single.availableFlowM3s, 'flow')}</text>
        </svg>`;
        chartWrap.hidden = false;
        if (applyBtn) {
          applyBtn.hidden = false;
          applyBtn.onclick = () => {
            const node = state.model.nodes.find((n) => n.id === single.id);
            if (!node) return;
            if (node.type === 'hydrant') {
              node.fireFlowM3s = single.availableFlowM3s;
              node.hydrantStatus = 'flowing';
            } else {
              node.demandM3s += single.availableFlowM3s;
            }
            markEdited();
            drawMap();
            solve();
          };
        }
      } else {
        if (chartWrap) { chartWrap.hidden = true; chartWrap.innerHTML = ''; }
        if (applyBtn) applyBtn.hidden = true;
      }
      renderFireFlowTable();
    } catch (err) {
      byId('fire-flow-status').textContent = err.message;
    }
  };
  byId('export-fire-flow-csv').onclick = () => {
    if (!fireFlowData?.results?.length) return;
    const pUnit = unitLabel('pressure');
    const qUnit = unitLabel('flow');
    const rows = [
      ['Node', `Baseline (${pUnit})`, `Available (${qUnit})`, `Residual (${pUnit})`, `Min System (${pUnit})`, 'Limiting Node', 'Status'],
      ...fireFlowData.results.map((r) => [
        r.id, display(r.baselinePressurePa, 'pressure'), display(r.availableFlowM3s, 'flow'),
        display(r.residualPressurePa, 'pressure'), display(r.minSystemPressurePa, 'pressure'),
        r.minSystemNodeId, r.pass ? 'Pass' : 'Fail',
      ]),
    ];
    const csv = rows.map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\n') + '\n';
    downloadFile(new Blob([csv], { type: 'text/csv; charset=utf-8' }), `${modelFilename(state.name || 'network')}-fire-flow.csv`);
  };
}

let pdaData = null;

function renderPdaTable() {
  const table = byId('pda-table');
  if (!pdaData?.nodes?.length) {
    table.replaceChildren();
    return;
  }
  const pUnit = unitLabel('pressure');
  const qUnit = unitLabel('flow');
  const thead = element('thead');
  const headRow = element('tr');
  for (const h of ['Node', `Requested (${qUnit})`, `Delivered (${qUnit})`, 'Fulfillment', `DDA (${pUnit})`, `PDA (${pUnit})`]) {
    headRow.append(element('th', '', h));
  }
  thead.append(headRow);
  const tbody = element('tbody');
  for (const n of pdaData.nodes) {
    const tr = element('tr');
    for (const text of [
      n.id,
      display(n.requestedDemandM3s, 'flow'),
      display(n.deliveredDemandM3s, 'flow'),
      `${n.fulfillmentPct.toFixed(1)}%`,
      display(n.ddaPressurePa, 'pressure'),
      display(n.pdaPressurePa, 'pressure'),
    ]) {
      tr.append(element('td', '', text));
    }
    tbody.append(tr);
  }
  table.replaceChildren(thead, tbody);
}

function renderPdaPanel() {
  const section = byId('pda-section');
  const junctions = (state.model?.nodes ?? []).filter((n) => n.type === 'junction');
  section.hidden = !junctions.length;
  if (section.hidden) return;
  const pUnit = unitLabel('pressure');
  byId('pda-min-unit').textContent = pUnit;
  byId('pda-req-unit').textContent = pUnit;
  renderPdaTable();
  byId('run-pda').onclick = async () => {
    const [, pScale] = units[state.units].pressure;
    const demandMultiplier = Number(byId('pda-multiplier').value);
    const minPressurePa = Number(byId('pda-min-p').value) / pScale;
    const reqPressurePa = Number(byId('pda-req-p').value) / pScale;
    const pressureExponent = Number(byId('pda-exp').value);
    byId('pda-status').textContent = 'Running DDA vs. PDA comparison…';
    try {
      const res = await fetch('/api/pda-compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: state.model, options: { demandMultiplier, minPressurePa, reqPressurePa, pressureExponent } }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'PDA comparison failed');
      pdaData = data;
      const suppressed = data.nodes.filter((n) => n.fulfillmentPct < 99.9).length;
      byId('pda-status').textContent = suppressed
        ? `${suppressed} of ${data.nodes.length} junctions experienced demand suppression under ${demandMultiplier}× demand.`
        : `All ${data.nodes.length} junctions met 100% demand under ${demandMultiplier}× stress.`;
      renderPdaTable();
    } catch (err) {
      byId('pda-status').textContent = err.message;
    }
  };
}

function renderResults() {
  if (!state.lastSolve) return;
  equipmentExportTables.clear();
  const { result, zones } = state.lastSolve;
  renderWorkedValues();
  const { nodes, pipes, diagnostics } = result;
  const zoned = result.solver === 'fluid-zones';
  byId('result-method').textContent = zoned ? 'Fluid zones · Mass balance · Darcy–Weisbach' : 'EPANET 2.2 · Darcy–Weisbach';
  let lowestJunction;
  for (const node of nodes) {
    if (node.type === 'junction' && Number.isFinite(node.pressureGaugePa) &&
        (!lowestJunction || node.pressureGaugePa < lowestJunction.pressureGaugePa)) lowestJunction = node;
  }
  const reservoirs = nodes.filter((node) => node.type === 'reservoir');
  const tanks = nodes.filter(isTank);
  const hasPressurizedTank = tanks.some(({ type }) => type === 'pressurized-tank');
  const hasSprinklers = nodes.some(({ type }) => type === 'fire-sprinkler');
  let supply = 0;
  let mainSupplier;
  for (const reservoir of reservoirs) {
    if (!Number.isFinite(reservoir.supplyM3s) || reservoir.supplyM3s <= 0) continue;
    supply += reservoir.supplyM3s;
    if (!mainSupplier || reservoir.supplyM3s > mainSupplier.supplyM3s) mainSupplier = reservoir;
  }
  const makeup = tanks.reduce((sum, node) => sum + node.makeupFlowM3s, 0);
  byId('metrics').replaceChildren(
    tanks.length && !reservoirs.length
      ? metric(hasPressurizedTank ? 'Net tank outflow' : 'Net tank make-up flow', display(makeup, 'flow'), unitLabel('flow'))
      : nodeJumpMetric('Reservoir outflow', display(supply, 'flow', 3), unitLabel('flow'),
        mainSupplier?.id, 'reservoir-outflow-jump'),
    nodeJumpMetric('Lowest junction pressure', lowestJunction ? display(lowestJunction.pressureGaugePa, 'pressure') : '—',
      lowestJunction ? unitLabel('pressure') : '', lowestJunction?.id, 'lowest-pressure-jump'),
    iterationsMetric(diagnostics.iterations),
  );
  populateTable(byId('node-results'), [
    'Node', `${zoned ? 'Head in node fluid' : 'Hydraulic grade'} (${unitLabel('length')})`, `Gauge pressure (${unitLabel('pressure')})`,
    `Demand (${unitLabel('flow')})`,
    ...(tanks.length ? [`${hasPressurizedTank ? 'Net tank outflow' : 'Tank make-up flow'} (${unitLabel('flow')})`] : []),
    ...(hasSprinklers ? [`Sprinkler discharge (${unitLabel('flow')})`] : []),
  ], nodes.map((node) => {
    const pressure = Number.isFinite(node.pressureGaugePa) && (zoned || node.type !== 'reservoir')
      ? node.pressureGaugePa : null;
    const demand = node.type === 'junction' ? node.demandM3s : null;
    const makeup = isTank(node) ? node.makeupFlowM3s : null;
    const discharge = node.dischargeM3s ?? null;
    return {
      id: node.id,
      values: [display(node.headM, 'length'), pressure === null ? '—' : display(pressure, 'pressure'),
        demand === null ? '—' : display(demand, 'flow', 3),
        ...(tanks.length ? [makeup === null ? '—' : display(makeup, 'flow')] : []),
        ...(hasSprinklers ? [discharge === null ? '—' : display(discharge, 'flow', 3)] : [])],
      sortValues: [node.id, node.headM, pressure, demand, ...(tanks.length ? [makeup] : []),
        ...(hasSprinklers ? [discharge] : [])],
      searchText: `${node.id} ${nodeNames[node.type]} ${zoned ? zoneName(node.fluidZoneId, zones) : ''}`.toLowerCase(),
      negativePressure: pressure < 0,
      bulkKind: node.type === 'junction' ? 'junction' : undefined,
    };
  }));
  populateTable(byId('pipe-results'), [
    'Pipe', 'From → To', ...(zoned ? ['Fluid zone', 'Mass flow (kg/s)'] : []),
    `Flow (${unitLabel('flow')})`, `Velocity (${unitLabel('velocity')})`, `Head loss (${unitLabel('length')})`,
    'Reynolds', 'Friction f',
    ...(zoned ? [`Friction and minor-loss pressure (${unitLabel('pressure')})`] : []),
  ], pipes.map((pipe) => {
    const endpoints = `${pipe.from} → ${pipe.to}`;
    const zone = zoned ? zoneName(pipe.fluidZoneId, zones) : '';
    return {
      id: pipe.id,
      values: [endpoints, ...(zoned ? [zone, pipe.massFlowKgS.toFixed(3)] : []),
        display(pipe.flowM3s, 'flow', 3), display(pipe.velocityMs, 'velocity', 3),
        display(pipe.headLossM, 'length', 3),
        Number.isFinite(pipe.reynolds) ? Math.round(pipe.reynolds).toLocaleString('en-US') : '—',
        Number.isFinite(pipe.frictionFactor) ? pipe.frictionFactor.toFixed(4) : '—',
        ...(zoned ? [display(pipe.pressureLossPa, 'pressure', 3)] : [])],
      sortValues: [pipe.id, endpoints, ...(zoned ? [zone, pipe.massFlowKgS] : []),
        pipe.flowM3s, pipe.velocityMs, pipe.headLossM, pipe.reynolds ?? 0, pipe.frictionFactor ?? 0,
        ...(zoned ? [pipe.pressureLossPa] : [])],
      searchText: `${pipe.id} ${endpoints} ${zone}`.toLowerCase(),
      bulkKind: 'pipe',
    };
  }));
  const pumps = result.pumps ?? [];
  const showDischarge = pumps.some(({ dischargePressurePa }) => dischargePressurePa !== undefined);
  const showShaftPower = pumps.some(({ shaftPowerW }) => shaftPowerW !== undefined);
  byId('pump-section').hidden = !pumps.length;
  if (pumps.length) {
    populateTable(byId('pump-results'), [
      'Pump', 'Suction → Discharge', ...(zoned ? ['Fluid zone', 'Mass flow (kg/s)'] : []),
      `Flow (${unitLabel('flow')})`,
      `Head added (${unitLabel('length')})`,
      `Hydraulic power (${unitLabel('power')})`,
      ...(showShaftPower ? [`Shaft power (${unitLabel('power')})`] : []),
      ...(showDischarge ? [`Discharge gauge pressure (${unitLabel('pressure')})`] : []), 'Status',
    ], pumps.map((pump) => {
      const endpoints = `${pump.from} → ${pump.to}`;
      const zone = zoned ? zoneName(pump.fluidZoneId, zones) : '';
      const status = pumpStatus[pump.status];
      const { id, massFlowKgS, flowM3s, headGainM, hydraulicPowerW, shaftPowerW, dischargePressurePa } = pump;
      return {
        id,
        values: [endpoints, ...(zoned ? [zone, massFlowKgS.toFixed(3)] : []), display(flowM3s, 'flow'),
          headGainM === null ? '—' : display(headGainM, 'length'),
          Number.isFinite(hydraulicPowerW) ? display(hydraulicPowerW, 'power') : '—',
          ...(showShaftPower ? [Number.isFinite(shaftPowerW) ? display(shaftPowerW, 'power') : '—'] : []),
          ...(showDischarge ? [dischargePressurePa === undefined ? '—' : display(dischargePressurePa, 'pressure')] : []),
          status],
        sortValues: [id, endpoints, ...(zoned ? [zone, massFlowKgS] : []), flowM3s, headGainM,
          hydraulicPowerW, ...(showShaftPower ? [shaftPowerW] : []),
          ...(showDischarge ? [dischargePressurePa] : []), status],
      };
    }), 'pumps.csv');
  }
  for (const [type, { collection, actual, location }] of Object.entries(controlValves)) {
    const valves = result[collection] ?? [];
    byId(`${type}-section`).hidden = !valves.length;
    if (!valves.length) continue;
    if (type === 'fcv') {
      const flowUnit = unitLabel('flow');
      populateTable(byId('fcv-results'), [
        'Valve', 'Upstream → Downstream', `Target flow (${flowUnit})`, `Actual flow (${flowUnit})`,
        `Head difference (${unitLabel('length')})`, 'Status',
      ], valves.map(({ id, from, to, setFlowM3s, flowM3s, headDropM, status }) => {
        const endpoints = `${from} → ${to}`;
        return {
          id,
          values: [endpoints, display(setFlowM3s, 'flow'), display(flowM3s, 'flow'),
            display(headDropM, 'length'), valveStatus[status]],
          sortValues: [id, endpoints, setFlowM3s, flowM3s, headDropM, valveStatus[status]],
        };
      }), 'flow-control-valves.csv');
      continue;
    }
    const pressureUnit = unitLabel('pressure');
    populateTable(byId(`${type}-results`), [
      'Valve', 'Upstream → Downstream', `Setpoint (${pressureUnit} gauge)`,
      `Actual ${location} (${pressureUnit} gauge)`, `Flow (${unitLabel('flow')})`, 'Status',
    ], valves.map(({ id, from, to, setPressurePa, [actual]: actualPressurePa, flowM3s, status }) => {
      const endpoints = `${from} → ${to}`;
      return {
        id,
        values: [endpoints, display(setPressurePa, 'pressure'), display(actualPressurePa, 'pressure'),
          display(flowM3s, 'flow', 3), valveStatus[status]],
        sortValues: [id, endpoints, setPressurePa, actualPressurePa, flowM3s, valveStatus[status]],
      };
    }), type === 'prv' ? 'pressure-reducing-valves.csv' : 'back-pressure-valves.csv');
  }
  byId('diagnostics-detail').textContent = zoned
    ? `Maximum junction mass residual ${diagnostics.maxMassResidualKgS.toExponential(2)} kg/s · Maximum pipe pressure residual ${diagnostics.maxPressureResidualPa.toExponential(2)} Pa`
    : `Maximum continuity residual ${diagnostics.maxMassResidualM3s.toExponential(2)} m³/s · Maximum link energy residual ${diagnostics.maxHeadResidualM.toExponential(2)} m`;
  const orifices = result.orifices ?? [];
  const showSizedDiameter = orifices.some(({ requiredDiameterM }) => requiredDiameterM !== undefined);
  byId('orifice-section').hidden = !orifices.length;
  renderProfilePanel(result);
  renderFireFlowPanel();
  if (orifices.length) {
    populateTable(byId('orifice-results'), [
      'Orifice', 'From → To', ...(zoned ? ['Fluid zone'] : []), `Flow (${unitLabel('flow')})`,
      `Pressure drop (${unitLabel('pressure')})`, `Head loss (${unitLabel('length')})`,
      ...(showSizedDiameter ? [`Required diameter (${unitLabel('diameter')})`] : []),
    ], orifices.map(({ id, from, to, fluidZoneId, flowM3s, pressureDropPa, headLossM, requiredDiameterM }) => {
      const endpoints = `${from} → ${to}`;
      const zone = zoned ? zoneName(fluidZoneId, zones) : '';
      return {
        id,
        values: [endpoints, ...(zoned ? [zone] : []), display(flowM3s, 'flow'),
          display(pressureDropPa, 'pressure', 3), display(headLossM, 'length', 3), ...(showSizedDiameter ? [
            requiredDiameterM === undefined ? '—' : display(requiredDiameterM, 'diameter', 3),
          ] : [])],
        sortValues: [id, endpoints, ...(zoned ? [zone] : []), flowM3s, pressureDropPa, headLossM,
          ...(showSizedDiameter ? [requiredDiameterM] : [])],
      };
    }), 'orifices.csv');
  }
  updateResultsDockStatus();
  updateResultPicker();
  updateMapResultsControl();
  updateSelection();
  renderSelectedLinkResult();
}

function updateMapResultsControl() {
  renderColorLegends();
  const hasResults = Boolean(state.result);
  const hasChanges = mapChangesAvailable();
  const mode = activeLabelMode();
  const showChanges = mode === 'change';
  for (const button of labelPresetButtons) button.setAttribute('aria-pressed', String(button.dataset.labelPreset === mode));
  const preset = labelPresetButtons.find((button) => button.dataset.labelPreset === mode);
  labelTools.querySelector('summary').title = preset ? preset.textContent.trim() : 'Change overlay';
  flowArrowsButton.setAttribute('aria-pressed', String(state.showFlowArrows));
  flowLegend.hidden = !hasResults || !state.showFlowArrows;
  mapResultsLegend.hidden = !hasResults || mode === 'ids' || showChanges;
  if (!mapResultsLegend.hidden) {
    mapPresetDescription.textContent = {
      'flow-pressure': 'Pipe flow and junction gauge pressure',
      'flow-velocity': 'Pipe flow and velocity',
      'flow-head-loss': 'Pipe flow and head loss',
      hgl: state.result.solver === 'fluid-zones' ? 'Hydraulic head in each node’s fluid' : 'Node hydraulic grade (HGL)',
    }[mode];
  }
  mapChangeButton.disabled = !hasChanges;
  mapChangeButton.setAttribute('aria-pressed', String(showChanges));
  mapChangeButton.title = hasChanges
    ? `${showChanges ? 'Hide' : 'Show'} changes in pipe flow and junction pressure`
    : 'Re-solve an edited worked example to show changes';
  mapChangeFormat.hidden = !showChanges;
  mapChangeLegend.hidden = !showChanges;
  if (showChanges) {
    mapChangeDescription.textContent = mapChangeFormat.value === 'percent'
      ? 'Percent change from original. n/a if the original rounds to zero. Pipe signs follow From → To.'
      : 'What-if minus original. Pipe signs follow From → To.';
  }
}

function solveWarnings(data) {
  const negativeNodes = data.diagnostics.negativePressureNodes;
  const warnings = [];
  if (negativeNodes.length) {
    warnings.push(`Negative gauge pressure at ${negativeNodes.join(', ')}. Fixed demands are imposed by the model.`);
  }
  const abnormalPumps = data.pumps?.filter(({ status }) => status !== 'operating') ?? [];
  for (const pump of abnormalPumps) warnings.push(`${pump.id} · ${pumpStatus[pump.status]}.`);
  const abnormalValves = [...(data.prvs ?? []), ...(data.bpvs ?? []), ...(data.fcvs ?? [])]
    .filter(({ status }) => status === 'cannot-regulate' || status === 'target-unmet');
  for (const valve of abnormalValves) {
    const message = valve.status === 'target-unmet' ? 'Target flow unmet. Check available head and flow direction.'
      : 'Cannot regulate.';
    warnings.push(`${valve.id} · ${message}`);
  }
  const label = abnormalValves.length ? 'Valve warning' : abnormalPumps.length ? 'Pump warning' : 'Pressure warning';
  return { label, warnings };
}

function showSuccessfulSolveStatus(data) {
  const { label, warnings } = solveWarnings(data);
  if (warnings.length) {
    setStatus(label, warnings.join(' '), 'warning');
  } else {
    setStatus('Solved', 'Results match the current inputs.', 'success');
  }
}

async function solve() {
  if (state.solving || !state.model || !networkLinks().length) return;
  history.clearActiveEdit();
  const revision = state.revision;
  const payload = JSON.stringify(state.model);
  const inputs = hydraulicKey(state.model);
  const worked = state.workedExample;
  const originalRun = worked?.originalInputs === inputs;
  state.solving = true;
  updateModelHeader();
  setStatus('Solving', 'Calculating flows and pressures…');
  try {
    const response = await fetch('/api/solve', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload,
    });
    const data = await response.json();
    if (response.ok && originalRun && state.workedExample === worked && !worked.original) {
      worked.original = data;
      // The original is still useful if the example was edited while it was solving.
      if (revision !== state.revision) renderWorkedValues();
    }
    if (revision !== state.revision) return;
    if (!response.ok) throw new Error(data.error);
    state.result = data;
    state.lastSolve = {
      result: data,
      inputs,
      zones: (state.model.fluidZones ?? []).map(({ id, name }) => ({ id, name })),
      // Identity prevents a newly placed element from inheriting a deleted element's readings.
      elements: new Set([...state.model.nodes, ...networkLinks()]),
      pumpCurves: new Map((state.model.pumps ?? []).filter(({ curve }) => curve)
        .map(({ id, curve }) => [id, structuredClone(curve)])),
    };
    if (worked && !originalRun) worked.whatIf = data;
    showSuccessfulSolveStatus(data);
    renderResults();
  } catch (error) {
    if (revision === state.revision) {
      setStatus('Solve failed', error.message || 'The solver could not be reached.', 'error');
    }
  } finally {
    state.solving = false;
    updateModelHeader();
  }
}

function loadModel(project, isExample = false, viewScope = 'project') {
  finishMapDrag(false);
  setHoveredElement(null);
  for (const resultTable of resultTables.values()) {
    resultTable.search.value = '';
    resultTable.selectedOnly.checked = false;
    resultTable.column = 0;
    resultTable.ascending = true;
  }
  state.model = structuredClone(project.model);
  state.layout = structuredClone(project.layout);
  state.drawingType = project.drawingType ?? 'plan';
  savedDrawingType = state.drawingType;
  drawingTypeSelect.value = state.drawingType;
  map.classList.toggle('isometric-drawing', state.drawingType === 'isometric');
  savedLayout = { ...state.layout };
  savedInputs = hydraulicKey(state.model);
  savedName = project.name;
  clearMoveHistory();
  branchClipboard = null;
  state.name = project.name;
  state.units = project.units;
  state.exampleOpen = isExample;
  state.dirty = false;
  state.revision += 1;
  state.result = null;
  state.lastSolve = null;
  state.workedExample = null;
  state.showMapChanges = false;
  setWorkedDrawer(false);
  workedToggle.hidden = true;
  restoreSchematicView(project, viewScope);
  titleInput.disabled = false;
  titleInput.value = state.name;
  unitSystem.value = state.units;
  newButton.disabled = false;
  openButton.disabled = false;
  saveButton.disabled = false;
  resetButton.disabled = !state.example;
  byId('fluid-zones').open = false;
  renderZoneList();
  rebuildModelView(isExample ? 'P1' : null);
  clearResults();
  setStatus(networkLinks().length ? 'Ready to solve' : 'Model incomplete',
    networkLinks().length ? 'Run the solver to calculate flows and pressures.'
      : 'Add a reservoir or tank and connect your network.');
  setFileStatus('');
}

function mayReplaceModel() {
  return !state.dirty || confirm('Replace this model and discard its unsaved changes?');
}

function loadExample() {
  loadWorkedExample(state.example, workedExamples['six-pipe-loop'], true);
}

function loadWorkedExample(model, worked, isExample = false) {
  const { name, layout, drawingType, displayUnits = isExample ? state.units : 'si', selected, summary, exercise } = worked;
  loadModel(projectFile(name, model, layout, displayUnits, drawingType), isExample, 'example');
  state.workedExample = { readings: worked.readings, originalInputs: hydraulicKey(state.model),
    original: null, whatIf: null };
  byId('worked-summary').textContent = summary;
  byId('worked-exercise').textContent = exercise;
  workedToggle.hidden = false;
  workedDrawer.scrollTop = 0;
  if (!isExample) selectElement(selected);
  solve();
}

async function loadReferenceExample(modelName, worked) {
  const revision = state.revision;
  const currentModel = state.model;
  state.loadingReference = true;
  updateModelHeader();
  try {
    const response = await fetch(`/api/example/${modelName}`);
    if (!response.ok) throw new Error(`Could not load ${worked.name}.`);
    const model = await response.json();
    if (state.model !== currentModel || state.revision !== revision || !mayReplaceModel()) return;
    loadWorkedExample(model, worked);
  } catch (error) {
    setFileStatus(error.message, true);
  } finally {
    state.loadingReference = false;
    updateModelHeader();
  }
}

function modelFilename(name) {
  return name.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'pipe-network';
}

function downloadFile(file, filename) {
  const url = URL.createObjectURL(file);
  const link = element('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function saveModel() {
  history.clearActiveEdit();
  const name = state.name.trim() || 'Untitled network';
  const file = projectFile(name, state.model, state.layout, state.units, state.drawingType);
  const options = { type: 'application/json' };
  let download = new Blob([JSON.stringify(file, null, 2) + '\n'], options);
  if (download.size > maxProjectBytes) download = new Blob([JSON.stringify(file)], options);
  if (download.size > maxProjectBytes) {
    setFileStatus('This project exceeds the 1 MB model file limit.', true);
    return;
  }
  state.name = name;
  titleInput.value = name;
  const filename = modelFilename(name) + '.json';
  downloadFile(download, filename);
  state.dirty = false;
  savedLayout = { ...state.layout };
  savedDrawingType = state.drawingType;
  savedInputs = hydraulicKey(state.model);
  savedName = name;
  const projectViewKey = schematicKey('project', name);
  if (!state.workedExample && schematicViewKey !== projectViewKey) {
    schematicViewKey = projectViewKey;
    storedSchematicView = null;
  }
  storeSchematicView(projectViewKey);
  updateModelHeader();
  setFileStatus(`Download requested for ${filename}.`);
}

async function readModelFile() {
  const [file] = fileInput.files;
  fileInput.value = '';
  if (!file) return;
  try {
    if (file.size > maxProjectBytes) throw new Error('Choose a model file (.json, .inp, or .net) no larger than 1 MB.');
    const buf = await file.arrayBuffer();
    const head = new TextDecoder('latin1').decode(buf.slice(0, 32));
    const isNet = /\.net$/i.test(file.name) || head.includes('<EPANET2>');
    const text = isNet ? convertNetBinaryToInp(buf) : new TextDecoder('utf-8').decode(buf);
    const isInp = isNet || /\.inp$/i.test(file.name) || /^\s*\[(?:TITLE|JUNCTIONS|PIPES|RESERVOIRS)\]/im.test(text);
    const fallback = file.name.replace(/\.(json|inp|net)$/i, '').trim() || 'Imported network';
    const project = isInp ? importModelFromInp(text, fallback) : openProject(text, fallback, state.units);
    if (!mayReplaceModel()) return;
    loadModel(project);
    setFileStatus(`Opened ${file.name}.`);
    if (isInp) await solve();
  } catch (error) {
    setFileStatus(`Could not open ${file.name}. ${error.message}`, true);
  }
}

function placeFromKeyboard() {
  const viewport = schematicViewport();
  if (viewport.riseById) {
    const moving = state.tool === 'move';
    for (const y of [0.48, 0.23, 0.73]) {
      for (const x of [0.18, 0.39, 0.60, 0.81, 0.91]) {
        const position = modelPoint([viewport.width * x, viewport.height * y], viewport, moving ? state.selected : null);
        const point = snapNodePoint(position, viewport);
        if (!inViewport(point, 1, 1) || !hasRoom(point, moving ? new Set([state.selected]) : null, viewport)) continue;
        placeNode(point);
        return;
      }
    }
    placeNode(null);
    return;
  }
  const [minX, minY] = modelPoint([22, 22], viewport);
  const [maxX, maxY] = modelPoint([viewport.width - 22, viewport.height - 22], viewport);
  const left = Math.max(0, minX), right = Math.min(1, maxX);
  const top = Math.max(0, minY), bottom = Math.min(1, maxY);
  if (left >= right || top >= bottom) {
    placeNode(null);
    return;
  }
  for (const y of [0.48, 0.23, 0.73]) {
    for (const x of [0.18, 0.39, 0.60, 0.81, 0.91]) {
      const location = [left + (right - left) * x, top + (bottom - top) * y];
      const point = state.tool === 'move' ? snapNodePoint(location, viewport) : location;
      if (hasRoom(point)) {
        placeNode(point);
        return;
      }
    }
  }
  placeNode(null);
}

component.addEventListener('change', () => {
  if (state.tool === 'select') selectElement(component.value || null);
  else chooseElement(component.value);
});
properties.addEventListener('submit', (event) => {
  event.preventDefault();
  solve();
});
unitSystem.addEventListener('change', () => {
  state.units = unitSystem.value;
  if (state.model) renderInspector();
  if (state.lastSolve) renderResults();
  else renderWorkedValues();
});
drawingTypeSelect.addEventListener('change', () => {
  if (!state.model) return;
  finishMapDrag(false);
  state.drawingType = drawingTypeSelect.value;
  map.classList.toggle('isometric-drawing', state.drawingType === 'isometric');
  view.fit = true;
  updateDirtyState();
  scheduleMapDraw();
});
titleInput.addEventListener('input', () => {
  state.name = titleInput.value;
  updateDirtyState();
});
for (const button of toolButtons) {
  button.addEventListener('click', () => {
    if (!state.model) return;
    view.pan = false;
    if (button.dataset.tool === 'add-riser' && state.selectedNodes.size <= 1) {
      const node = state.model.nodes.find(({ id }) => id === state.selected);
      if (node) {
        setTool('select');
        openRiserDialog(node);
        return;
      }
    }
    setTool(button.dataset.tool);
    if (state.tool !== 'select') map.focus({ preventScroll: true });
  });
}
panButton.addEventListener('click', () => {
  view.pan = !view.pan;
  storeSchematicView();
  updateViewControls();
});
zoomInButton.addEventListener('click', () => zoomSchematic(zoomStep));
zoomOutButton.addEventListener('click', () => zoomSchematic(1 / zoomStep));
function viewSchematicToFit() {
  view.fit = true;
  drawMap();
}

fitButton.addEventListener('click', viewSchematicToFit);
snapButton.addEventListener('click', () => {
  view.snap = !view.snap;
  storeCanvasPreferences();
  drawMap();
});
map.addEventListener('wheel', (event) => {
  if (!event.deltaY) return;
  event.preventDefault();
  if (drag?.nodeId || drag?.boxStart) return;
  const box = map.getBoundingClientRect();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.height : 1;
  zoomSchematic(Math.exp(-event.deltaY * unit * 0.0015), [event.clientX - box.left, event.clientY - box.top]);
}, { passive: false });
map.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || drag) return;
  hideMapTooltip();
  suppressMapClick = false;
  const node = event.target.closest('button.node-label');
  const nodeId = event.button === 0 && !view.pan && state.tool === 'select' ? node?.dataset.element : undefined;
  const boxSelect = event.button === 0 && !view.pan &&
    (state.tool === 'box-select' || state.tool === 'box-select-links');
  const overElement = event.target.closest(mapElementSelector);
  const blankMouseDrag = event.pointerType === 'mouse' && state.tool === 'select' && !overElement;
  if (event.button !== 1 && (event.button !== 0 || (!view.pan && !blankMouseDrag && !nodeId && !boxSelect))) return;
  if (event.button === 1) event.preventDefault();
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, nodeId };
  if (boxSelect) {
    const box = map.getBoundingClientRect();
    drag.boxStart = [event.clientX - box.left, event.clientY - box.top];
    drag.boxKind = state.tool === 'box-select-links' ? 'links' : 'nodes';
  } else if (nodeId) {
    const box = map.getBoundingClientRect();
    const origin = state.layout[nodeId];
    const [x, y] = projectPoint(origin, schematicViewport(), view, nodeId);
    drag.offset = [event.clientX - box.left - x, event.clientY - box.top - y];
    drag.wasFit = view.fit;
    drag.members = state.selectedNodes.has(nodeId) ? new Set(state.selectedNodes) : new Set([nodeId]);
    drag.minimum = [0, 0];
    drag.maximum = [1, 1];
    for (const id of drag.members) {
      const point = state.layout[id];
      for (const axis of [0, 1]) {
        drag.minimum[axis] = Math.max(drag.minimum[axis], origin[axis] - point[axis]);
        drag.maximum[axis] = Math.min(drag.maximum[axis], 1 - (point[axis] - origin[axis]));
      }
    }
  }
});

function segmentIntersectsBox(start, end, { x, y, width, height }) {
  const lower = [x, y];
  const upper = [x + width, y + height];
  let first = 0;
  let last = 1;
  for (const axis of [0, 1]) {
    const delta = end[axis] - start[axis];
    if (!delta) {
      if (start[axis] < lower[axis] || start[axis] > upper[axis]) return false;
      continue;
    }
    const a = (lower[axis] - start[axis]) / delta;
    const b = (upper[axis] - start[axis]) / delta;
    first = Math.max(first, Math.min(a, b));
    last = Math.min(last, Math.max(a, b));
    if (first > last) return false;
  }
  return true;
}

function previewBoxDrag(event) {
  const mapBox = map.getBoundingClientRect();
  const [startX, startY] = drag.boxStart;
  const endX = Math.max(0, Math.min(mapBox.width, event.clientX - mapBox.left));
  const endY = Math.max(0, Math.min(mapBox.height, event.clientY - mapBox.top));
  const x = Math.min(startX, endX), y = Math.min(startY, endY);
  const width = Math.abs(startX - endX), height = Math.abs(startY - endY);
  drag.box = { x, y, width, height };
  drag.boxMembers = new Set();
  if (drag.boxKind === 'links') {
    for (const [id, [start, mid, end]] of mapLinkPaths) {
      if (segmentIntersectsBox(start, mid, drag.box) || segmentIntersectsBox(mid, end, drag.box)) {
        drag.boxMembers.add(id);
      }
    }
    return;
  }
  const viewport = schematicViewport();
  for (const [id, position] of Object.entries(state.layout)) {
    const [screenX, screenY] = projectPoint(position, viewport, view, id);
    if (screenX >= x && screenX <= x + width && screenY >= y && screenY <= y + height) drag.boxMembers.add(id);
  }
}

function previewNodeDrag(event) {
  const box = map.getBoundingClientRect();
  const edge = 22;
  const x = Math.max(edge, Math.min(box.width - edge, event.clientX - box.left - drag.offset[0]));
  const y = Math.max(edge, Math.min(box.height - edge, event.clientY - box.top - drag.offset[1]));
  const viewport = schematicViewport();
  const point = modelPoint([x, y], viewport, drag.nodeId).map((value, axis) =>
    Math.max(drag.minimum[axis], Math.min(drag.maximum[axis], value)));
  const anchor = snapNodePoint(point, viewport, drag.minimum, drag.maximum);
  const origin = state.layout[drag.nodeId];
  const dx = anchor[0] - origin[0], dy = anchor[1] - origin[1];
  drag.preview = new Map();
  for (const id of drag.members) {
    const [nodeX, nodeY] = state.layout[id];
    drag.preview.set(id, id === drag.nodeId ? anchor :
      [Math.max(0, Math.min(1, nodeX + dx)), Math.max(0, Math.min(1, nodeY + dy))]);
  }
  drag.blocked = [...drag.preview.values()].some((position) => !hasRoom(position, drag.members, viewport));
}

map.addEventListener('pointermove', (event) => {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    suppressMapClick = true;
    map.setPointerCapture(event.pointerId);
    if (!drag.boxStart) map.classList.add(drag.nodeId ? 'node-dragging' : 'panning');
    if (drag.nodeId) {
      view.fit = false;
      selectElement(drag.nodeId, state.selectedNodes.has(drag.nodeId));
    }
  }
  if (drag.boxStart) {
    previewBoxDrag(event);
    scheduleMapDraw();
  } else if (drag.nodeId) {
    previewNodeDrag(event);
    scheduleMapDraw();
  } else {
    panSchematic(dx, dy);
  }
  drag.x = event.clientX;
  drag.y = event.clientY;
});

function finishMapDrag(commit) {
  if (!drag) return;
  const { id, nodeId, moved, wasFit, preview, blocked, boxStart, boxKind, boxMembers } = drag;
  drag = null;
  if (map.hasPointerCapture(id)) map.releasePointerCapture(id);
  map.classList.remove('panning', 'node-dragging');
  if (boxStart) {
    if (commit && moved) {
      const links = boxKind === 'links';
      if (links) state.selectedLinks = boxMembers;
      else state.selectedNodes = boxMembers;
      const primary = boxMembers.has(state.selected) ? state.selected : boxMembers.values().next().value ?? null;
      selectElement(primary, true);
      setTool(links ? 'select-links' : 'select', boxMembers.size ? undefined : `No ${boxKind} in the box.`);
    } else if (moved) {
      drawMap();
    }
    return;
  }
  if (!nodeId || !moved) {
    if (moved) storeSchematicView();
    updateViewControls();
    return;
  }
  if (commit && preview && !blocked) {
    commitLayoutMove(preview);
  } else {
    view.fit = wasFit;
  }
  setTool('select', commit && blocked ? 'Drop away from unselected nodes.' : undefined);
}

function endMapDrag(event) {
  if (drag?.id !== event.pointerId || (event.type === 'lostpointercapture' && event.target !== map)) return;
  const commit = event.type === 'pointerup';
  if (commit && drag.moved) {
    if (drag.boxStart) previewBoxDrag(event);
    else if (drag.nodeId) previewNodeDrag(event);
  }
  finishMapDrag(commit);
}
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  window.addEventListener(name, endMapDrag);
}
map.addEventListener('click', (event) => {
  if (event.detail && suppressMapClick) {
    event.preventDefault();
    event.stopPropagation();
  }
}, { capture: true });
map.addEventListener('click', (event) => {
  if (!state.model || event.target.closest('button')) return;
  const line = event.target.closest(mapLinkSelector);
  if (line && (state.tool === 'select' || state.tool === 'select-links')) {
    chooseElement(interactiveElementId(line), true);
    return;
  }
  if (state.tool === 'select' && state.selectedNodes.size) {
    selectElement(null);
    return;
  }
  const box = map.getBoundingClientRect();
  const edge = 22;
  const x = Math.max(edge, Math.min(box.width - edge, event.clientX - box.left));
  const y = Math.max(edge, Math.min(box.height - edge, event.clientY - box.top));
  const viewport = schematicViewport();
  const point = modelPoint([x, y], viewport, state.tool === 'move' ? state.selected : null);
  const destination = state.tool === 'move' || viewport.riseById ? snapNodePoint(point, viewport) : point;
  placeNode(inViewport(point, 1, 1) ? destination : null);
});
map.addEventListener('keydown', (event) => {
  if (event.key === 'Delete' && ['select', 'select-links'].includes(state.tool)) {
    const focusedId = event.target.closest('button[data-element]')?.dataset.element;
    if (event.target === map || isSelected(focusedId) || state.selectedNodes.size > 1 || state.selectedLinks.size > 1) {
      event.preventDefault();
      if (!event.repeat) deleteCurrentSelection();
    }
    return;
  }
  if (event.target !== map) return;
  const arrow = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[event.key];
  if (arrow) {
    event.preventDefault();
    panSchematic(...arrow);
  } else if (event.key === '+' || event.key === '=' || event.key === '-') {
    event.preventDefault();
    zoomSchematic(event.key === '-' ? 1 / zoomStep : zoomStep);
  } else if (event.key === 'Home') {
    event.preventDefault();
    view.fit = true;
    drawMap();
  } else if (event.key === 'Enter' && (state.tool === 'move' || Object.hasOwn(nodeDefaults, state.tool))) {
    event.preventDefault();
    placeFromKeyboard();
  }
});
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing &&
      !event.target.closest?.('input, textarea, select, [contenteditable]')) {
    const key = event.key.toLowerCase();
    if (!event.shiftKey && ((key === 'c' && !copyButton.disabled) || (key === 'v' && !pasteButton.disabled))) {
      event.preventDefault();
      if (key === 'c') copyBranch();
      else pasteBranch();
      return;
    }
    if (key === 'z' || (key === 'y' && !event.shiftKey)) {
      const redo = event.shiftKey || key === 'y';
      if (!drag && (redo ? history.canRedo() : history.canUndo())) {
        event.preventDefault();
        replayLayoutMove(redo);
      }
      return;
    }
  }
  if (event.key !== 'Escape') return;
  const openMenu = toolbarMenus.find((menu) => menu.open);
  if (drag?.nodeId || drag?.boxStart) {
    finishMapDrag(false);
  } else if (openMenu) {
    openMenu.open = false;
    openMenu.querySelector('summary').focus();
  } else if (!workedDrawer.hidden && workedDrawer.getClientRects().length &&
      (workedDrawer.contains(document.activeElement) || document.activeElement === workedToggle || state.tool === 'select')) {
    setWorkedDrawer(false, true);
  } else if (view.pan) {
    view.pan = false;
    storeSchematicView();
    updateViewControls();
  } else if (state.model && state.tool !== 'select') {
    setTool('select');
  } else if (state.selectedNodes.size) {
    selectElement(state.selected);
  }
});
window.addEventListener('beforeunload', (event) => {
  if (state.dirty) event.preventDefault();
});
runButton.addEventListener('click', solve);
resultsRunButton.addEventListener('click', () => {
  // Keep keyboard focus in the dock when the successful solve hides this button.
  byId('results-panel').focus({ preventScroll: true });
  solve();
});
undoButton.addEventListener('click', () => replayLayoutMove());
redoButton.addEventListener('click', () => replayLayoutMove(true));
copyButton.addEventListener('click', copyBranch);
pasteButton.addEventListener('click', pasteBranch);
deleteSelectedNodesButton.addEventListener('click', deleteSelectedNodes);
deleteSelectedLinksButton.addEventListener('click', deleteSelectedLinks);
for (const button of layoutButtons) {
  button.addEventListener('click', () => {
    arrangeNodes(button.dataset.layoutAction, Number(button.dataset.axis));
    layoutTools.open = false;
    layoutTools.querySelector('summary').focus();
  });
}
function applyCanvasPreferences(saved) {
  const preset = labelPresetButtons.find((button) => button.dataset.labelPreset === saved?.labelPreset);
  state.labelPreset = preset?.dataset.labelPreset ?? canvasViewDefaults.labelPreset;
  state.showFlowArrows = typeof saved?.flowArrows === 'boolean' ? saved.flowArrows : canvasViewDefaults.flowArrows;
  for (const [key, option] of Object.entries(canvasPreferenceToggles)) {
    option.checked = typeof saved?.[key] === 'boolean' ? saved[key] : option.defaultChecked;
  }
}

function schematicKey(scope, name) {
  return schematicViewPrefix + scope + ':' + name;
}

function restoreSchematicView(project, scope) {
  schematicViewKey = project.model.nodes.length ? schematicKey(scope, project.name) : null;
  storedSchematicView = null;
  Object.assign(view, { x: 0.5, y: 0.5, zoom: 1, fit: true, pan: false });
  if (!schematicViewKey) return;
  try {
    const saved = JSON.parse(localStorage.getItem(schematicViewKey));
    view.pan = saved?.pan === true;
    const savedDrawingType = saved?.drawingType ?? 'plan';
    if (saved?.fit === false && savedDrawingType === state.drawingType && [saved.x, saved.y, saved.zoom].every(Number.isFinite) &&
        saved.zoom >= minZoom && saved.zoom <= maxZoom) {
      Object.assign(view, { x: saved.x, y: saved.y, zoom: saved.zoom, fit: false });
    }
  } catch {
    // A blocked store or invalid entry leaves the schematic fitted to the network.
  }
}

function storeSchematicView(key = schematicViewKey) {
  if (!key) return;
  const { fit, pan, x, y, zoom } = view;
  const { drawingType } = state;
  const value = JSON.stringify(fit ? { fit, pan, drawingType } : { fit, pan, drawingType, x, y, zoom });
  if (key === schematicViewKey && value === storedSchematicView) return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // Navigation remains usable when storage is unavailable.
  }
  if (key === schematicViewKey) storedSchematicView = value;
}

function restoreCanvasPreferences() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(canvasPreferencesKey));
  } catch {
    // A blocked store or invalid entry leaves the editor usable with its defaults.
  }
  applyCanvasPreferences(saved);
  view.snap = saved?.snapToGrid === true;
  updateMapResultsControl();
}

function storeCanvasPreferences() {
  const toggles = Object.fromEntries(Object.entries(canvasPreferenceToggles)
    .map(([key, option]) => [key, option.checked]));
  try {
    localStorage.setItem(canvasPreferencesKey, JSON.stringify({
      ...toggles, labelPreset: state.labelPreset, flowArrows: state.showFlowArrows, snapToGrid: view.snap,
    }));
  } catch {
    // The current view remains usable when storage is unavailable.
  }
}

function redrawSchematicLabels() {
  updateMapResultsControl();
  drawMap();
}

byId('reset-view-settings').addEventListener('click', () => {
  applyCanvasPreferences();
  state.showMapChanges = false;
  storeCanvasPreferences();
  redrawSchematicLabels();
});

for (const button of labelPresetButtons) {
  button.addEventListener('click', () => {
    state.labelPreset = button.dataset.labelPreset;
    state.showMapChanges = false;
    storeCanvasPreferences();
    redrawSchematicLabels();
  });
}
flowArrowsButton.addEventListener('click', () => {
  state.showFlowArrows = !state.showFlowArrows;
  storeCanvasPreferences();
  redrawSchematicLabels();
});
for (const option of Object.values(canvasPreferenceToggles)) {
  option.addEventListener('change', () => {
    storeCanvasPreferences();
    if (option === hoverTooltips) hideMapTooltip();
    else redrawSchematicLabels();
  });
}
mapChangeButton.addEventListener('click', () => {
  state.showMapChanges = !state.showMapChanges;
  redrawSchematicLabels();
});
mapChangeFormat.addEventListener('change', redrawSchematicLabels);
newButton.addEventListener('click', () => {
  if (!mayReplaceModel()) return;
  loadModel(projectFile('Untitled network', blankModel(), {}, state.units));
  titleInput.focus();
  titleInput.select();
});
openButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', readModelFile);
saveButton.addEventListener('click', saveModel);
const modulePills = [...document.querySelectorAll('#module-nav [data-module]')];
function setActiveModulePill(mod) {
  for (const pill of modulePills) pill.setAttribute('aria-pressed', String(pill.dataset.module === mod));
}
for (const pill of modulePills) {
  pill.addEventListener('click', () => {
    const mod = pill.dataset.module;
    setActiveModulePill(mod);
    if (mod === 'modeler') {
      byId('properties-tab')?.click();
      return;
    }
    byId('results-tab')?.click();
    if (resultPicker) {
      resultPicker.value = mod;
      resultPicker.dispatchEvent(new Event('change'));
    }
  });
}
byId('save-inp')?.addEventListener('click', () => {
  if (!state.model) return;
  const name = state.name.trim() || 'Untitled network';
  const text = exportModelToInp(state.model, state.layout, name);
  const filename = modelFilename(name) + '.inp';
  downloadFile(new Blob([text], { type: 'text/plain; charset=utf-8' }), filename);
  setFileStatus(`Exported ${filename}.`);
});
const orificeExampleLayout = {
    N3: [0.07, 0.28], SharpIn: [0.19, 0.28], N1: [0.31, 0.28], N2: [0.44, 0.28],
    N12: [0.56, 0.28], RoundIn: [0.68, 0.28], N9: [0.80, 0.28], N11: [0.93, 0.28],
    N15: [0.07, 0.72], BevelIn: [0.19, 0.72], N13: [0.31, 0.72], N14: [0.44, 0.72],
    N10: [0.56, 0.72], ThickIn: [0.68, 0.72], N7: [0.80, 0.72], N8: [0.93, 0.72],
};

function pressureValveReadings(result, type, id) {
  const { collection, actual, actualLabel } = controlValves[type];
  const valve = result[collection]?.find((item) => item.id === id);
  if (!valve) return [];
  return [
    ['Pressure setpoint', valve.setPressurePa, 'pressure'],
    [actualLabel, valve[actual], 'pressure'],
    ['Valve flow', valve.flowM3s, 'flow'],
    ['Valve status', valveStatus[valve.status]],
  ];
}

function submergedPumpReadings({ pumps }) {
  const pump = pumps?.find(({ id }) => id === 'PU1');
  if (!pump) return [];
  const vertical = Number.isFinite(pump.columnHeadLossM);
  return [
    ['Operating flow', pump.flowM3s, 'flow'],
    [vertical ? 'Bowl head added' : 'Pump head added', pump.headGainM, 'length'],
    ['Discharge gauge pressure', pump.dischargePressurePa, 'pressure'],
    ['Inlet submergence', pump.submergenceM, 'length'],
    ['Static lift to discharge', pump.staticLiftM, 'length'],
    ['Column head loss', pump.columnHeadLossM, 'length'],
  ].filter(([, value]) => Number.isFinite(value));
}

function sharpOrificeReadings({ orifices }) {
  const sharp = orifices?.find(({ id }) => id === 'Sharp');
  if (!sharp) return [];
  return [
    ['Solved flow', sharp.flowM3s, 'flow'],
    ['Solved pressure drop', sharp.pressureDropPa, 'pressure', 3],
    ['Required diameter', sharp.requiredDiameterM, 'diameter', 3],
  ].filter(([, value]) => Number.isFinite(value));
}

const workedExamples = {
  ...Object.fromEntries([
    ['epanet-net1', 'EPANET Net1', 'Standard EPANET 2.2 Net1 benchmark (11 nodes, 12 pipes, 1 pump).'],
    ['epanet-net2', 'EPANET Net2', 'Standard EPANET 2.2 Net2 municipal distribution benchmark (36 nodes, 40 pipes).'],
    ['epanet-net3', 'EPANET Net3', 'Standard EPANET 2.2 Net3 multi-source benchmark (97 nodes, 117 pipes, 2 pumps).'],
    ['epanet-net4', 'EPANET Net4', 'EPANET Net4 looped network benchmark (11 nodes, 14 pipes).'],
    ['demo-1', 'Demo 1', 'Demo 1 pumped pipe network (7 nodes, 5 pipes, 1 pump).'],
    ['kypipe-example-2', 'KYPIPE Example 2', 'KYPIPE Example 2 looped distribution system (15 nodes, 18 pipes, 1 pump).'],
    ['kypipe-example-5', 'KYPIPE Example 5', 'KYPIPE Example 5 looped pipe network (18 nodes, 20 pipes).'],
    ['kypipe-example-8', 'KYPIPE Example 8', 'KYPIPE Example 8 multi-pump system (30 nodes, 34 pipes, 2 pumps).'],
  ].map(([slug, name, summary]) => [slug, {
    name,
    layout: importedLayouts[slug] ?? {},
    summary,
    exercise: 'Inspect nodal pressures, pipe velocities, and the HGL / EGL Profile from the top bar.',
    readings: ({ nodes, pipes }) => {
      const j = nodes.find((n) => n.type === 'junction');
      const p = pipes[0];
      return [
        ...(j ? [[`Node ${j.id} pressure`, j.pressureGaugePa, 'pressure']] : []),
        ...(p ? [[`Pipe ${p.id} flow`, p.flowM3s, 'flow']] : []),
      ].filter(([, value]) => Number.isFinite(value));
    },
  }])),
  'fire-hydrant-flow-test': {
    name: 'Fire Hydrant Flow Test (NFPA 291)', selected: 'H1',
    layout: { R1: [0.2, 0.48], H1: [0.8, 0.48] },
    summary: 'An elevated reservoir at 60 m head (85.2 psi static) feeds Fire Hydrant H1 through a 300 m, 200 mm (8 in) ductile-iron main (roughness 0.26 mm). Closed-form Darcy-Weisbach predicts 167.3 L/s (2,652 US gpm, NFPA 291 Class AA) at 20 psi residual.',
    exercise: 'Open Fire Flow in the top bar, select H1, and click Run Fire Flow to verify the 2,652 US gpm (Class AA) NFPA 291 rating curve. Click Apply Flow to Canvas (or check Flowing in H1 Properties) and run the solver to confirm H1 drops to 20 psi.',
    readings: ({ nodes, pipes }) => {
      const pipe = pipes.find(({ id }) => id === 'P1');
      return [
        ['H1 gauge pressure', nodes.find(({ id }) => id === 'H1')?.pressureGaugePa, 'pressure'],
        ['P1 flow', pipe?.flowM3s, 'flow'],
        ['P1 head loss', pipe?.headLossM, 'length', 2],
      ].filter(([, value]) => Number.isFinite(value));
    },
  },
  'single-pipe': {
    name: 'Single pipe', selected: 'P1',
    layout: { Source: [0.19, 0.48], Outlet: [0.81, 0.48] },
    summary: 'A reservoir at 12 m head feeds a fixed demand of 0.10 L/s through a 300 m pipe. At this low flow, friction causes a small head loss.',
    exercise: 'Select P1. In SI units, reduce Diameter from 100 to 70 mm and run the solver. Compare the pipe head loss and outlet gauge pressure at the imposed flow.',
    readings: ({ nodes, pipes }) => {
      const pipe = pipes.find(({ id }) => id === 'P1');
      return [
        ['P1 flow', pipe?.flowM3s, 'flow'],
        ['P1 head loss', pipe?.headLossM, 'length', 4],
        ['Outlet gauge pressure', nodes.find(({ id }) => id === 'Outlet')?.pressureGaugePa, 'pressure'],
      ].filter(([, value]) => Number.isFinite(value));
    },
  },
  'three-reservoir': {
    name: 'Three reservoirs', selected: 'Middle',
    layout: { High: [0.15, 0.21], Middle: [0.15, 0.75], Junction: [0.52, 0.48], Low: [0.85, 0.48] },
    summary: 'Three reservoirs at different heads share a junction with a fixed withdrawal of 60 L/s. The model uses 0 m for the junction elevation, so the displayed gauge pressure is calculated at that elevation.',
    exercise: 'Select Middle. In SI units, lower Fixed head from 85 to 75 m and run the solver. A negative P2 flow means water now travels from the junction toward Middle.',
    readings: ({ nodes, pipes }) => [
      ...[['P1', 'High → Junction'], ['P2', 'Middle → Junction'], ['P3', 'Junction → Low']]
        .map(([id, direction]) => [`${id} ${direction}`, pipes.find((pipe) => pipe.id === id)?.flowM3s, 'flow']),
      ['Junction gauge pressure', nodes.find(({ id }) => id === 'Junction')?.pressureGaugePa, 'pressure'],
    ].filter(([, value]) => Number.isFinite(value)),
  },
  'six-pipe-loop': {
    name: 'Six-pipe loop', layout: exampleLayout,
    summary: 'One reservoir feeds five fixed demands. Flow divides at N2 between two paths that rejoin at N4.',
    exercise: 'Select P2 and increase Diameter from 6 to 8 in (152.4 to 203.2 mm). Run the solver and compare how flow splits at N2 between P2 and P4, then check the gauge pressure at N6.',
    readings: ({ nodes, pipes }) => [
      ...pipes.filter(({ id }) => ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'].includes(id))
        .map(({ id, flowM3s }) => [`${id} flow`, flowM3s, 'flow']),
      ...nodes.filter(({ id, pressureGaugePa }) =>
        ['N2', 'N3', 'N4', 'N5', 'N6'].includes(id) && Number.isFinite(pressureGaugePa))
        .map(({ id, pressureGaugePa }) => [`${id} gauge pressure`, pressureGaugePa, 'pressure']),
    ],
  },
  'parallel-pumps': {
    name: 'Parallel pump benchmark', selected: 'PU1', displayUnits: 'us',
    layout: { Supply: [0.15, 0.49], Header: [0.49, 0.49], Receiving: [0.86, 0.49] },
    summary: 'Two identical fixed-speed pumps share a 6,000 ft discharge pipe. Their flows add at the header, and both pumps develop the same head between the supply and the header.',
    exercise: 'Select the Receiving reservoir. In US units, raise its fixed head from 1,425 to 1,435 ft and run the solver. Compare the total flow and the head added by each pump.',
    readings: ({ pipes, pumps }) => [
      ['Total delivery', pipes.find(({ id }) => id === 'P1')?.flowM3s, 'flow'],
      ...pumps.filter(({ id }) => id === 'PU1' || id === 'PU2').flatMap(({ id, flowM3s, headGainM }) => [
        [`${id} flow`, flowM3s, 'flow'],
        [`${id} head added`, headGainM, 'length'],
      ]),
    ].filter(([, value]) => Number.isFinite(value)),
  },
  'prv-case-42': {
    name: 'PRV Case 42', selected: 'PRV1',
    layout: {
      N6: [0.07, 0.25], N10: [0.16, 0.25], N1: [0.30, 0.25], N11: [0.40, 0.25],
      N2: [0.59, 0.25], N9: [0.71, 0.40], N8: [0.81, 0.55], N5: [0.93, 0.75],
      N7: [0.07, 0.75], N4: [0.30, 0.75], N3: [0.59, 0.75],
    },
    summary: 'PRV1 regulates downstream pressure at N8. The starting setpoint is derived from the 149 m hydraulic grade in the reference case.',
    exercise: 'In SI units, raise PRV1’s downstream gauge pressure setting to 1,500 kPa and run the solver. Compare the setpoint, actual N8 pressure, and valve status.',
    readings: (result) => pressureValveReadings(result, 'prv', 'PRV1'),
  },
  'bpv-case-44': {
    name: 'BPV Case 44', selected: 'BPV1',
    layout: {
      N1: [0.91, 0.16], N12: [0.82, 0.16], N2: [0.63, 0.28], N3: [0.32, 0.13],
      N4: [0.63, 0.49], N10: [0.49, 0.61], N11: [0.39, 0.61], N5: [0.25, 0.61],
      N6: [0.25, 0.86], N7: [0.49, 0.79], N8: [0.08, 0.72], N9: [0.73, 0.69],
    },
    summary: 'BPV1 throttles the branch to hold pressure at its upstream node, N10. The model starts at the reference setting of 1,225.83 kPa gauge.',
    exercise: 'In SI units, raise BPV1’s upstream gauge pressure setting to 1,250 kPa and run the solver. Check what happens to branch flow, N10 pressure, and valve status.',
    readings: (result) => pressureValveReadings(result, 'bpv', 'BPV1'),
  },
  'fcv-common-10': {
    name: 'FCV example · Common 10', selected: 'FCV1', displayUnits: 'us',
    layout: { N1: [0.09, 0.47], N2: [0.38, 0.47], N4: [0.59, 0.47], N3: [0.89, 0.47] },
    summary: 'A 10 ft difference in reservoir head drives flow through FCV1. The valve throttles to hold 200 US gpm. The reconstruction uses 6 in bores for the pipes and valve.',
    exercise: 'In US units, raise FCV1’s target flow from 200 to 1,200 US gpm and run the solver. Compare the actual flow, valve head drop, and valve status.',
    readings: ({ fcvs }) => {
      const valve = fcvs?.find(({ id }) => id === 'FCV1');
      if (!valve) return [];
      return [
        ['Target flow', valve.setFlowM3s, 'flow'],
        ['Actual flow', valve.flowM3s, 'flow'],
        ['Valve head drop', valve.headDropM, 'length'],
        ['Valve status', valveStatus[valve.status]],
      ];
    },
  },
  'closed-loop-common-13': {
    name: 'Closed loop · Common 13', selected: 'N20', displayUnits: 'us',
    layout: {
      N18: [0.08, 0.41], N19: [0.08, 0.82], N15: [0.33, 0.41], N16: [0.33, 0.82],
      PumpOut: [0.51, 0.41], N14: [0.69, 0.41], N17: [0.69, 0.82],
      N21: [0.91, 0.41], N20: [0.91, 0.13],
    },
    summary: 'A fixed-speed pump circulates water through two paths. The vented top-up tank N20 sets the pressure level. With no withdrawals, the tank supplies zero net flow in steady state.',
    exercise: 'Select N20. In US units, change Liquid depth above connection from 2 to 6 ft and run the solver. Compare pump suction and discharge pressures, circulation flow, and tank make-up flow.',
    readings: ({ nodes, pumps }) => {
      const pump = pumps?.find(({ id }) => id === 'PU1');
      const tank = nodes.find(({ id }) => id === 'N20');
      return [
        ['Circulation flow', pump?.flowM3s, 'flow'],
        ['Pump suction gauge pressure', nodes.find(({ id }) => id === 'N14')?.pressureGaugePa, 'pressure'],
        ['Pump discharge gauge pressure', nodes.find(({ id }) => id === 'PumpOut')?.pressureGaugePa, 'pressure'],
        ['Tank connection gauge pressure', tank?.pressureGaugePa, 'pressure'],
        ['Tank make-up flow', tank?.makeupFlowM3s, 'flow'],
      ].filter(([, value]) => Number.isFinite(value));
    },
  },
  'fluid-zones-common-14': {
    name: 'Fluid Zones · Common 14', selected: 'P8',
    layout: {
      N1: [0.08, 0.60], N2: [0.08, 0.84], Oil1Out: [0.24, 0.84], N3: [0.39, 0.84], N4: [0.60, 0.84],
      N6: [0.08, 0.12], N7: [0.08, 0.37], Oil2Out: [0.24, 0.37], N8: [0.40, 0.37], N5: [0.60, 0.37],
      N9: [0.90, 0.37], N10: [0.90, 0.12],
    },
    summary: 'Two fixed-rate pumps feed oils with different properties into a shared line. The pumps impose the inlet mass flows, so a thicker mixture requires more pressure to maintain the same flow.',
    exercise: 'In the inspector, open Fluid zones. Under Oil mixture, change Kinematic viscosity from 0.00004 to 0.00008 m²/s (40 to 80 cSt), then run the solver. Compare the mixture flow and gauge pressures at N5 and N9.',
    readings: ({ nodes, pipes }) => {
      const mixture = pipes.find(({ id }) => id === 'P8');
      return [
        ['Oil 1 mass flow (P4)', pipes.find(({ id }) => id === 'P4')?.massFlowKgS, 'massFlow'],
        ['Oil 2 mass flow (P7)', pipes.find(({ id }) => id === 'P7')?.massFlowKgS, 'massFlow'],
        ['Mixture mass flow (P8)', mixture?.massFlowKgS, 'massFlow'],
        ['Mixture volume flow (P8)', mixture?.flowM3s, 'flow'],
        ['Mixer inlet gauge pressure (N5)', nodes.find(({ id }) => id === 'N5')?.pressureGaugePa, 'pressure'],
        ['Downstream gauge pressure (N9)', nodes.find(({ id }) => id === 'N9')?.pressureGaugePa, 'pressure'],
      ].filter(([, value]) => Number.isFinite(value));
    },
  },
  'submerged-pump-common-15': {
    name: 'Submerged pump · Common 15', selected: 'PU1',
    layout: { N1: [0.12, 0.66], Discharge: [0.31, 0.75], N2: [0.59, 0.75], N3: [0.59, 0.24], N4: [0.88, 0.24] },
    summary: 'A fixed-speed pump draws from a vented tank and delivers to an atmospheric outlet at 3.70 m elevation. The illustrative pump curve passes through the reference duty point.',
    exercise: 'Select top-up tank N1. In SI units, change Liquid depth above connection from 2.03 to 1.23 m and run the solver. Compare the operating flow, head added, and discharge gauge pressure.',
    readings: submergedPumpReadings,
  },
  'vertical-pump-common-16': {
    name: 'Vertical submerged pump · Common 16', selected: 'PU1',
    layout: { N5: [0.34, 0.82], N6: [0.34, 0.47], N10: [0.62, 0.47], N7: [0.62, 0.12], N8: [0.88, 0.12] },
    summary: 'The submerged bowls add head before water travels up the discharge column. The head at N6 available as gauge pressure is the bowl head minus the lift from the tank surface and the column loss.',
    exercise: 'Select pump PU1. In SI units, change Pump discharge elevation from −20 to −18 m and run the solver. Compare the operating point and discharge pressure with the new static lift.',
    readings: submergedPumpReadings,
  },
  'orifices-common-17': {
    name: 'Defined-diameter orifices · Common 17', selected: 'Sharp', displayUnits: 'us',
    layout: orificeExampleLayout,
    summary: 'Each branch is supplied at a fixed 79.25 US gpm. This card follows the Sharp orifice, where a smaller opening requires a larger pressure drop to pass that flow.',
    exercise: 'Select Sharp. In US units, change Orifice diameter from 2.00 to 1.75 in and run the solver. Compare the solved flow and pressure drop.',
    readings: sharpOrificeReadings,
  },
  'orifices-auto-common-18': {
    name: 'Auto-sized orifices · Common 18', selected: 'Sharp', displayUnits: 'us',
    layout: orificeExampleLayout,
    summary: 'The sizing calculation uses the Sharp orifice’s target flow and pressure drop to find the required opening. The network then calculates the flow through that opening from the available head.',
    exercise: 'Select Sharp. In US units, change Target flow from 79.25 to 100 US gpm and run the solver. Compare the required diameter and the solved flow with the new target.',
    readings: sharpOrificeReadings,
  },
  'tank-fixed-demand-general-02': {
    name: 'Tank to fixed demand · General 02', selected: 'N2',
    layout: { Supply: [0.19, 0.48], N2: [0.81, 0.48] },
    summary: 'A vented tank delivers 870 imperial gallons per minute through a 300 m pipe. The worksheet assumes commercial-steel roughness and zero added fitting loss.',
    exercise: 'Increase the demand at N2 and solve again. Compare the pipe head loss and the residual gauge pressure at N2.',
    readings: ({ nodes, pipes }) => [
      ['Pipe flow', pipes.find(({ id }) => id === 'P1')?.flowM3s, 'flow'],
      ['Pipe head loss', pipes.find(({ id }) => id === 'P1')?.headLossM, 'length'],
      ['N2 gauge pressure', nodes.find(({ id }) => id === 'N2')?.pressureGaugePa, 'pressure'],
    ].filter(([, value]) => Number.isFinite(value)),
  },
  'gravity-outlets-general-03': {
    name: 'Gravity to three outlets · General 03', selected: 'P4',
    layout: { N1: [0.13, 0.15], N2: [0.13, 0.46], N3: [0.45, 0.46], N4: [0.45, 0.15],
      N5: [0.84, 0.15], N6: [0.45, 0.66], N7: [0.84, 0.66], N8: [0.45, 0.87], N9: [0.84, 0.87] },
    summary: 'One vented tank feeds three outlets with the same elevation and 2.3 psi gauge backpressure. The reconstruction uses fixed outlet heads and assumes steel roughness and zero added fitting loss.',
    exercise: 'Increase P8’s diameter and solve again. Compare the split among the three outlets.',
    readings: ({ pipes }) => [['N5', 'P4'], ['N7', 'P6'], ['N9', 'P8']].flatMap(([outlet, id]) => {
      const pipe = pipes.find((pipe) => pipe.id === id);
      return pipe ? [[`Outlet ${outlet}`, pipe.flowM3s, 'flow']] : [];
    }),
  },
  'pipe-replacement-general-11': {
    name: 'Steel vs. PVC replacement · General 11', selected: 'P6',
    layout: { N1: [0.10, 0.14], N2: [0.33, 0.40], N3: [0.61, 0.16], N4: [0.89, 0.22], N5: [0.61, 0.41],
      N6: [0.10, 0.61], N7: [0.33, 0.87], N8: [0.61, 0.62], N9: [0.89, 0.62] },
    summary: 'The top system uses a steel trunk and parallel steel branches. The bottom system uses a single PVC route between the same hydraulic grades. The inside diameters and roughness are assumptions.',
    exercise: 'Reduce the proposed PVC diameter on P6, P7, and P8, then solve again to see how the capacity gain changes.',
    readings: ({ pipes }) => {
      const steel = pipes.find(({ id }) => id === 'P1')?.flowM3s;
      const pvc = pipes.find(({ id }) => id === 'P6')?.flowM3s;
      return [['Existing steel', steel, 'flow'], ['Proposed PVC', pvc, 'flow'],
        ['Capacity change', 100 * (pvc / steel - 1), null]].filter(([, value]) => Number.isFinite(value));
    },
  },
  'iso-05-water-distribution': {
    name: 'ISO 05 · Water Distribution', selected: 'N3', displayUnits: 'us',
    drawingType: 'isometric',
    layout: {
      N1: [0.10185, 0.42037], N2: [0.19741, 0.42037], N3: [0.19741, 0.29296], N4: [0.32481, 0.26111],
      N5: [0.32481, 0.38852], N6: [0.45222, 0.26111], N7: [0.45222, 0.38852], N8: [0.57963, 0.29296],
      N9: [0.57963, 0.07], N10: [0.70704, 0.26111], N11: [0.70704, 0.35667], N12: [0.54778, 0.35667],
      N13: [0.80259, 0.22926], N14: [0.80259, 0.42037], N15: [0.73889, 0.48407], N16: [0.51593, 0.45222],
      N17: [0.35667, 0.48407], N18: [0.19741, 0.51593], N19: [0.22926, 0.67519], N20: [0.26111, 0.80259],
      N21: [0.51593, 0.73889], N22: [0.42037, 0.77074], N23: [0.57963, 0.67519], N24: [0.57963, 0.77074],
      N25: [0.61148, 0.54778], N26: [0.67519, 0.70704], N27: [0.77074, 0.67519], N28: [0.8663, 0.48407],
      N29: [0.35667, 0.89815], N30: [0.64333, 0.89815], N31: [0.73889, 0.89815], N32: [0.89815, 0.93],
      N33: [0.35667, 0.64333], N34: [0.1337, 0.80259], N35: [0.80259, 0.10185], 'PU13-out': [0.57963, 0.17033],
      'PU52-out': [0.80896, 0.48407], 'PU62-out': [0.38533, 0.70067], 'PU63-out': [0.19104, 0.80259],
    },
    summary: 'Six elevated reservoirs and four centrifugal pumps supply 26 fixed withdrawals across a looped distribution network.',
    exercise: 'Select N3 and raise Fixed demand from about 521 to 700 US gpm. Run the solver and compare system withdrawal, N3 pressure, and the flow through pump PU13.',
    readings: ({ nodes, pumps }) => [
      ['Total withdrawal', nodes.filter(({ type }) => type === 'junction')
        .reduce((sum, node) => sum + node.demandM3s, 0), 'flow'],
      ['N3 gauge pressure', nodes.find(({ id }) => id === 'N3')?.pressureGaugePa, 'pressure'],
      ['N32 gauge pressure', nodes.find(({ id }) => id === 'N32')?.pressureGaugePa, 'pressure'],
      ['PU13 flow', pumps.find(({ id }) => id === 'PU13')?.flowM3s, 'flow'],
    ],
  },
  'iso-07-fire-protection': {
    name: 'ISO 07 · Fire Protection', selected: 'PRV27', displayUnits: 'us',
    drawingType: 'isometric',
    layout: {
      N1: [0.14371, 0.13143], N2: [0.20514, 0.13143], N3: [0.26657, 0.13143], N4: [0.42014, 0.13143],
      N5: [0.57371, 0.13143], N6: [0.72729, 0.13143], N7: [0.72729, 0.07], N8: [0.57371, 0.07],
      N9: [0.42014, 0.07], N10: [0.26657, 0.07], N11: [0.72729, 0.19286], N12: [0.57371, 0.19286],
      N13: [0.42014, 0.19286], N14: [0.26657, 0.19286], N15: [0.14371, 0.34643], N16: [0.20514, 0.34643],
      N17: [0.29729, 0.34643], N18: [0.48157, 0.34643], N19: [0.66586, 0.34643], N20: [0.85014, 0.34643],
      N21: [0.85014, 0.285], N22: [0.66586, 0.285], N23: [0.48157, 0.285], N24: [0.29729, 0.285],
      N25: [0.85014, 0.43857], N26: [0.66586, 0.40786], N27: [0.48157, 0.40786], N28: [0.29729, 0.40786],
      N29: [0.14371, 0.56143], N30: [0.20514, 0.56143], N31: [0.29729, 0.56143], N32: [0.48157, 0.56143],
      N33: [0.66586, 0.56143], N34: [0.85014, 0.56143], N35: [0.85014, 0.5], N36: [0.66586, 0.5],
      N37: [0.48157, 0.5], N38: [0.29729, 0.5], N39: [0.91771, 0.75186], N40: [0.73343, 0.75186],
      N41: [0.54914, 0.75186], N42: [0.36486, 0.75186], N43: [0.14371, 0.13143], N44: [0.14371, 0.93],
      N45: [0.14371, 0.86857], N46: [0.14371, 0.77643], N47: [0.14371, 0.74571], N48: [0.08229, 0.86857],
      N49: [0.08229, 0.77643], N50: [0.08229, 0.56143], N51: [0.14371, 0.74571], N52: [0.30343, 0.59829],
      N53: [0.48771, 0.59829], N54: [0.672, 0.59829], N55: [0.85629, 0.59829], N56: [0.30343, 0.65971],
      N57: [0.48771, 0.65971], N58: [0.672, 0.65971], N59: [0.85629, 0.65971], N60: [0.36486, 0.65971],
      N61: [0.54914, 0.65971], N62: [0.73343, 0.65971], N63: [0.91771, 0.65971], N64: [0.242, 0.65971],
      N65: [0.42629, 0.65971], N66: [0.61057, 0.65971], N67: [0.79486, 0.65971], N68: [0.30343, 0.75186],
      N69: [0.48771, 0.75186], N70: [0.672, 0.75186], N71: [0.85629, 0.75186], N72: [0.242, 0.75186],
      N73: [0.42629, 0.75186], N74: [0.61057, 0.75186], N75: [0.79486, 0.75186], 'PU40-out': [0.14371, 0.82711],
      'PU43-out': [0.08229, 0.82711], 'PRV1-in': [0.1775, 0.13143], 'PRV14-in': [0.1775, 0.34643], 'PRV27-in': [0.1775, 0.56143],
    },
    summary: 'Two running pumps and pressurized tank N43 supply 36 pressure-dependent sprinklers. Three pressure-reducing valves feed the sprinkler areas, and a one-way pipe serves the 20 psi relief outlet.',
    exercise: 'Select PRV27 and raise Downstream gauge pressure from 5.70 to 6.50 psi. Run the solver and compare the office and storage feed with the flow at production sprinkler P6.',
    readings: ({ nodes, pipes, prvs }) => [
      ['Production sprinkler P6 flow', pipes.find(({ id }) => id === 'P6')?.flowM3s, 'flow'],
      ['Office and storage feed (PRV27)', prvs.find(({ id }) => id === 'PRV27')?.flowM3s, 'flow'],
      ['Office sprinkler P75 flow', pipes.find(({ id }) => id === 'P75')?.flowM3s, 'flow'],
      ['Office branch N71 gauge pressure', nodes.find(({ id }) => id === 'N71')?.pressureGaugePa, 'pressure'],
      ['Relief branch P44 flow', pipes.find(({ id }) => id === 'P44')?.flowM3s, 'flow'],
    ],
  },
  'iso-08-water-mist': {
    name: 'ISO 08 · Fire Protection Water Mist', selected: 'N8', drawingType: 'isometric',
    layout: {
      N1: [0.09687, 0.82882], N2: [0.09687, 0.67706], N3: [0.09687, 0.52529], N4: [0.09687, 0.37353],
      N5: [0.09687, 0.22176], N6: [0.09687, 0.07], N7: [0.24864, 0.67706], N8: [0.1443, 0.87625],
      N9: [0.1443, 0.72449], N10: [0.1443, 0.57272], N11: [0.1443, 0.42096], N12: [0.1443, 0.26919],
      N13: [0.1443, 0.11743], N14: [0.24864, 0.82882], N15: [0.24864, 0.52529], N16: [0.24864, 0.37353],
      N17: [0.24864, 0.22176], N18: [0.24864, 0.07], N19: [0.29607, 0.87625], N20: [0.29607, 0.72449],
      N21: [0.29607, 0.57272], N22: [0.29607, 0.42096], N23: [0.29607, 0.26919], N24: [0.29607, 0.11743],
      N25: [0.4004, 0.82882], N26: [0.4004, 0.67706], N27: [0.4004, 0.52529], N28: [0.4004, 0.37353],
      N29: [0.4004, 0.22176], N30: [0.4004, 0.07], N31: [0.44783, 0.87625], N32: [0.44783, 0.72449],
      N33: [0.44783, 0.57272], N34: [0.44783, 0.42096], N35: [0.44783, 0.26919], N36: [0.44783, 0.11743],
      N37: [0.55217, 0.82882], N38: [0.55217, 0.67706], N39: [0.55217, 0.52529], N40: [0.55217, 0.37353],
      N41: [0.55217, 0.22176], N42: [0.55217, 0.07], N43: [0.5996, 0.87625], N44: [0.5996, 0.72449],
      N45: [0.5996, 0.57272], N46: [0.5996, 0.42096], N47: [0.5996, 0.26919], N48: [0.5996, 0.11743],
      N49: [0.70393, 0.82882], N50: [0.70393, 0.67706], N51: [0.70393, 0.52529], N52: [0.70393, 0.37353],
      N53: [0.70393, 0.22176], N54: [0.70393, 0.07], N55: [0.75136, 0.87625], N56: [0.75136, 0.72449],
      N57: [0.75136, 0.57272], N58: [0.75136, 0.42096], N59: [0.75136, 0.26919], N60: [0.75136, 0.11743],
      N61: [0.8557, 0.82882], N62: [0.8557, 0.67706], N63: [0.8557, 0.52529], N64: [0.8557, 0.37353],
      N65: [0.8557, 0.22176], N66: [0.8557, 0.07], N67: [0.90312, 0.87625], N68: [0.90312, 0.72449],
      N69: [0.90312, 0.57272], N70: [0.90312, 0.42096], N71: [0.90312, 0.26919], N72: [0.90312, 0.11743],
      N73: [0.09687, 0.93], N74: [0.24864, 0.93], N75: [0.4004, 0.93], N76: [0.55217, 0.93],
      N77: [0.70393, 0.93], N78: [0.8557, 0.93], N79: [0.09687, 0.93], 'PU83-out': [0.09687, 0.93],
    },
    summary: 'A high-pressure pump feeds 36 water mist nozzles through a vertical supply riser. The pump is represented by a nearly constant 70 bar head gain.',
    exercise: 'Select nozzle N8 and set Rated discharge to 0.10 L/s. Solve again to compare the nozzle discharge, total discharge, and riser outlet pressure.',
    readings: ({ nodes, pumps }) => [
      ['Nozzle N8 discharge', nodes.find(({ id }) => id === 'N8')?.dischargeM3s, 'flow', 3],
      ['Total nozzle discharge', nodes.reduce((sum, node) => sum + (node.dischargeM3s ?? 0), 0), 'flow', 3],
      ['Riser outlet N73 gauge pressure', nodes.find(({ id }) => id === 'N73')?.pressureGaugePa, 'pressure'],
      ['PU83 head added', pumps.find(({ id }) => id === 'PU83')?.headGainM, 'length'],
    ],
  },
};
for (const button of workedButtons) {
  const id = button.dataset.worked;
  const worked = workedExamples[id];
  button.addEventListener('click', () => loadReferenceExample(id, worked));
}
addFluidZoneButton.addEventListener('click', () => {
  const model = state.model;
  const zones = model.fluidZones ?? [];
  const id = nextId(zones, 'Zone');
  commitHydraulicEdit([hydraulicChange(model, 'fluidZones', [...zones, { id, name: id, ...model.water }])]);
  renderZoneList();
  renderInspector();
  byId('zone-list').lastElementChild.querySelector('input').focus();
});
resetButton.addEventListener('click', () => {
  if (mayReplaceModel()) loadExample();
});
for (const item of document.querySelectorAll('[data-icon]')) item.prepend(icon(item.dataset.icon));
for (const button of toolButtons) button.prepend(icon(button.dataset.tool));

function setWorkedDrawer(open, focus = false) {
  workedDrawer.hidden = !open;
  workedToggle.setAttribute('aria-expanded', String(open));
  if (focus) (open ? workedClose : workedToggle).focus({ preventScroll: true });
}

function showDockPanel(id, { syncSelection = true } = {}) {
  setHoveredElement(null);
  for (const tab of dockTabs) {
    const active = tab.id === `${id}-tab`;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    byId(tab.getAttribute('aria-controls')).hidden = !active;
  }
  if (id === 'results' && syncSelection) syncResultSelection(state.selected);
}

function showCompactPanel(id, options) {
  editorShell.dataset.compactView = id;
  for (const button of compactPanels) button.setAttribute('aria-pressed', String(button.dataset.compactPanel === id));
  if (id !== 'schematic') showDockPanel(id, options);
}

function openSelectedProperties() {
  showCompactPanel('properties');
  byId('properties-panel').scrollTop = 0;
  byId('selected-element-heading')?.focus({ preventScroll: true });
}

function openBulkResultProperties(tableView) {
  if (tableView.edit.disabled) return;
  showCompactPanel('properties');
  byId(tableView.kind === 'node' ? 'bulk-junctions-heading' : 'bulk-pipes-heading')?.focus();
}

function showResultPanel(id) {
  setHoveredElement(null);
  for (const panel of resultPanels) panel.classList.toggle('active-result-panel', panel.dataset.resultPanel === id);
}

function updateResultPicker() {
  const current = resultPicker.value;
  const available = resultPanels.filter((panel) => !panel.hidden);
  resultPicker.replaceChildren(...available.map((panel) =>
    new Option(byId(panel.getAttribute('aria-labelledby')).textContent, panel.dataset.resultPanel)));
  if (available.some((panel) => panel.dataset.resultPanel === current)) resultPicker.value = current;
  showResultPanel(resultPicker.value);
}

for (const button of compactPanels) button.addEventListener('click', () => showCompactPanel(button.dataset.compactPanel));
for (const [index, tab] of dockTabs.entries()) {
  const activate = (next) => showDockPanel(next.id.replace('-tab', ''));
  tab.addEventListener('click', () => activate(tab));
  tab.addEventListener('keydown', (event) => {
    const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: dockTabs.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = dockTabs[(target + dockTabs.length) % dockTabs.length];
    activate(next);
    next.focus();
  });
}
resultPicker.addEventListener('change', () => showResultPanel(resultPicker.value));
const shortcutsButton = byId('open-results-shortcuts');
const shortcutsDialog = byId('results-shortcuts');
shortcutsButton.addEventListener('click', () => shortcutsDialog.showModal());
shortcutsDialog.addEventListener('keydown', (event) => event.stopPropagation());
shortcutsDialog.addEventListener('close', () => shortcutsButton.focus({ preventScroll: true }));

const resultsPanel = byId('results-panel');
const staleResultsNotice = byId('results-stale');
new ResizeObserver(() => {
  resultsPanel.style.setProperty('--results-stale-height', `${staleResultsNotice.offsetHeight}px`);
}).observe(staleResultsNotice);

function returnToResultsSummary(card) {
  resultsPanel.scrollTop = 0;
  (card ?? (selectedRowJump.disabled ? byId('solver-diagnostics-jump') : selectedRowJump))
    ?.focus({ preventScroll: true });
}

for (const button of resultData.querySelectorAll('[data-back-to-summary]')) {
  button.addEventListener('click', () => {
    returnToResultsSummary(button.closest('#diagnostics') ? byId('solver-diagnostics-jump') : null);
  });
}
function focusSelectedResultRow() {
  const row = selectedResultRow();
  if (!row) return;
  revealResultRow(row);
  syncResultSelection(state.selected);
  row.querySelector('button').focus({ preventScroll: true });
}
selectedRowJump.addEventListener('click', focusSelectedResultRow);
inspectSelectedButton.addEventListener('click', openSelectedProperties);
backToResultsButton.addEventListener('click', () => {
  showCompactPanel('results', { syncSelection: false });
  const row = selectedResultRow();
  if (row && !row.hidden && row.closest('.active-result-panel')) {
    row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    row.querySelector('button').focus({ preventScroll: true });
  } else {
    (selectedRowJump.disabled ? resultsPanel : selectedRowJump).focus();
  }
});
byId('back-to-nodes-summary').addEventListener('click', () => {
  const card = byId('metrics').querySelector(`.metric-jump[data-node="${CSS.escape(state.selected ?? '')}"]:enabled`);
  returnToResultsSummary(card);
});
exportAllResults.addEventListener('click', downloadAllResults);
for (const [table, resultTable] of resultTables) {
  resultTable.search.addEventListener('input', () => updateTableRows(table, resultTable));
  resultTable.selectedOnly.addEventListener('change', () => {
    resultTable.keyboardRange = null;
    updateResultSelectionActions(resultTable);
  });
  resultTable.exportSelected.addEventListener('click', () => downloadResults(resultTable, 'selected'));
  resultTable.exportFiltered.addEventListener('click', () => downloadResults(resultTable, 'filtered'));
  resultTable.selectAll.addEventListener('click', () => {
    selectMatchingResultRows(resultTable, isSelectableResultMatch, state.selected);
  });
  resultTable.clear.addEventListener('click', () => clearResultSelection(resultTable));
  resultTable.edit.addEventListener('click', () => openBulkResultProperties(resultTable));
}
bindHover(map, mapElementSelector, showMapTooltip);
bindHover(resultData, 'tr[data-element]');

const elementActionsMenu = byId('element-actions-menu');
let contextReturnFocus;

function closeElementActionsMenu(restoreFocus = false) {
  if (elementActionsMenu.hidden) return;
  elementActionsMenu.hidden = true;
  if (restoreFocus && contextReturnFocus?.isConnected) contextReturnFocus.focus({ preventScroll: true });
  contextReturnFocus = null;
}

function openElementActionsMenu(event, id, fromResults) {
  const marker = mapButtons.get(id);
  if (!marker) return;
  const row = resultRowForElement(modelElementById(id));
  if (fromResults && !row) return;
  event.preventDefault();
  const rowButton = row?.querySelector('button');
  const checkbox = row?.querySelector('input[type="checkbox"]:enabled');
  const tableView = resultTables.get(row?.closest('table'));
  const trigger = fromResults ? rowButton : marker;
  contextReturnFocus = trigger;
  hideMapTooltip();
  elementActionsMenu.replaceChildren();
  elementActionsMenu.setAttribute('aria-label', `Actions for ${id}`);
  const action = (label, activate) => {
    const button = element('button', '', label);
    button.type = 'button';
    button.tabIndex = -1;
    button.setAttribute('role', 'menuitem');
    button.addEventListener('click', () => {
      closeElementActionsMenu();
      activate();
    });
    elementActionsMenu.append(button);
    return button;
  };
  action('Inspect Properties', () => {
    selectResultElement(id, checkbox?.checked);
    openSelectedProperties();
  });
  if (checkbox?.checked && tableView && !tableView.edit.disabled) {
    action('Bulk Edit Selected', () => openBulkResultProperties(tableView));
  }
  if (checkbox?.checked && tableView && !tableView.exportSelected.disabled) {
    action('Export Selected CSV', () => {
      downloadResults(tableView, 'selected');
      trigger.focus({ preventScroll: true });
    });
  }
  if (fromResults) {
    action('Show on Schematic', () => {
      selectResultElement(id, checkbox?.checked);
      showCompactPanel('schematic');
      marker.focus({ preventScroll: true });
    });
  } else if (row) {
    action('Show in Results', () => {
      selectResultElement(id, checkbox?.checked);
      showCompactPanel('results', { syncSelection: false });
      focusSelectedResultRow();
    });
  }
  if (checkbox) {
    action(checkbox.checked ? 'Remove from Selection' : 'Add to Selection', () => {
      toggleResultRow(tableView, id, !checkbox.checked);
      if (fromResults && row.hidden) tableView.selectedOnly.focus();
      else trigger.focus({ preventScroll: true });
    });
  }
  if (isSelected(id)) {
    action('Delete Selected', () => {
      deleteCurrentSelection();
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
      if (fromResults && !mapButtons.has(id)) resultPicker.focus({ preventScroll: true });
    }).classList.add('danger');
  }
  const anchor = (trigger ?? event.target).getBoundingClientRect();
  const x = event.clientX || anchor.left;
  const y = event.clientY || anchor.bottom;
  elementActionsMenu.hidden = false;
  place(elementActionsMenu, Math.max(8, Math.min(x, innerWidth - elementActionsMenu.offsetWidth - 8)),
    Math.max(8, Math.min(y, innerHeight - elementActionsMenu.offsetHeight - 8)));
  elementActionsMenu.firstElementChild.focus({ preventScroll: true });
}

function bindElementActions(container, selector, fromResults) {
  const open = (event) => {
    const item = event.target.closest(selector);
    const id = interactiveElementId(item);
    if (id) openElementActionsMenu(event, id, fromResults);
  };
  container.addEventListener('contextmenu', open);
  container.addEventListener('keydown', (event) => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) open(event);
  });
}

bindElementActions(map, mapElementSelector, false);
bindElementActions(resultData, 'tr[data-element]', true);
elementActionsMenu.addEventListener('keydown', (event) => {
  const buttons = [...elementActionsMenu.children];
  const index = buttons.indexOf(document.activeElement);
  if (event.key === 'Escape' || event.key === 'Tab') {
    event.stopPropagation();
    if (event.key === 'Escape') event.preventDefault();
    closeElementActionsMenu(true);
  } else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (index + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length;
    buttons[next]?.focus({ preventScroll: true });
  }
});
document.addEventListener('pointerdown', (event) => {
  if (!elementActionsMenu.contains(event.target)) closeElementActionsMenu();
});
document.addEventListener('wheel', (event) => {
  if (!elementActionsMenu.contains(event.target)) closeElementActionsMenu(true);
}, { passive: true });
window.addEventListener('resize', () => closeElementActionsMenu(true));
workedToggle.addEventListener('click', () => setWorkedDrawer(workedDrawer.hidden, true));
workedClose.addEventListener('click', () => setWorkedDrawer(false, true));

function positionToolbarMenu(menu) {
  const popup = menu.querySelector('.sample-actions');
  popup.style.translate = '';
  const { left, right } = popup.getBoundingClientRect();
  const adjustment = Math.max(0, 8 - left) - Math.max(0, right - document.documentElement.clientWidth + 8);
  if (adjustment) popup.style.translate = `${adjustment}px`;
}

for (const menu of toolbarMenus) {
  const summary = menu.querySelector('summary');
  summary.append(icon('chevron'));
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    for (const other of toolbarMenus) if (other !== menu) other.open = false;
    positionToolbarMenu(menu);
  });
  menu.addEventListener('click', (event) => {
    if (!event.target.closest('button')) return;
    menu.open = false;
    if (menu.contains(document.activeElement)) summary.focus();
  });
}
document.addEventListener('click', (event) => {
  for (const menu of toolbarMenus) if (!menu.contains(event.target)) menu.open = false;
});
window.addEventListener('resize', () => {
  for (const menu of toolbarMenus) if (menu.open) positionToolbarMenu(menu);
});
new ResizeObserver(drawMap).observe(map);
if (blueprintUploadBtn && blueprintFile) {
  blueprintUploadBtn.addEventListener('click', () => blueprintFile.click());
  blueprintFile.addEventListener('change', () => {
    const file = blueprintFile.files?.[0];
    if (!file) return;
    if (blueprint.url) URL.revokeObjectURL(blueprint.url);
    blueprint.url = URL.createObjectURL(file);
    blueprint.name = file.name;
    syncBlueprintControls();
    drawMap();
    blueprintFile.value = '';
  });
}
blueprintOpacity?.addEventListener('input', () => {
  blueprint.opacity = Math.max(0, Math.min(1, Number(blueprintOpacity.value) / 100));
  syncBlueprintControls();
  drawMap();
});
blueprintScale?.addEventListener('input', () => {
  blueprint.scale = Math.max(0.25, Math.min(3, Number(blueprintScale.value) / 100));
  syncBlueprintControls();
  drawMap();
});
blueprintClear?.addEventListener('click', () => {
  if (blueprint.url) URL.revokeObjectURL(blueprint.url);
  blueprint.url = null;
  blueprint.name = '';
  syncBlueprintControls();
  drawMap();
});
const cmdDialog = byId('command-palette-dialog');
const cmdInput = byId('command-palette-input');
const cmdList = byId('command-palette-list');
let cmdItems = [];
let cmdIndex = 0;

function buildCommandItems() {
  const items = [
    { label: 'Run Solver', badge: 'Action', run: () => solve() },
    { label: 'Fit to View', badge: 'View', run: () => fitButton?.click() },
    { label: 'Modeler (Properties)', badge: 'Module', run: () => document.querySelector('#module-nav [data-module="modeler"]')?.click() },
    { label: 'HGL / EGL Profile', badge: 'Module', run: () => document.querySelector('#module-nav [data-module="profile"]')?.click() },
    { label: 'Fire Flow Analysis', badge: 'Module', run: () => document.querySelector('#module-nav [data-module="fire-flow"]')?.click() },
    { label: 'Open File (.json / .inp)', badge: 'File', run: () => openButton?.click() },
    { label: 'Save as .json', badge: 'File', run: () => saveButton?.click() },
    { label: 'Save as .inp', badge: 'File', run: () => byId('save-inp')?.click() },
  ];
  if (state.model) {
    for (const node of state.model.nodes) {
      items.push({ label: `${node.id} · ${nodeNames[node.type] ?? node.type}`, badge: 'Node', run: () => { selectElement(node.id); setDockPanel('properties'); } });
    }
    for (const link of networkLinks(state.model)) {
      items.push({ label: `${link.id} · ${link.from} → ${link.to}`, badge: 'Link', run: () => { selectElement(link.id); setDockPanel('properties'); } });
    }
  }
  for (const btn of workedButtons) {
    items.push({ label: btn.textContent.trim(), badge: 'Example', run: () => btn.click() });
  }
  return items;
}

function renderCommandList() {
  if (!cmdList) return;
  const q = (cmdInput?.value || '').trim().toLowerCase();
  const filtered = q ? cmdItems.filter((it) => `${it.label} ${it.badge}`.toLowerCase().includes(q)) : cmdItems;
  cmdIndex = Math.max(0, Math.min(cmdIndex, Math.max(0, filtered.length - 1)));
  cmdList.replaceChildren(...filtered.slice(0, 30).map((it, i) => {
    const li = document.createElement('li');
    li.className = 'command-palette-item';
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(i === cmdIndex));
    li.append(document.createTextNode(it.label), element('span', 'command-palette-badge', it.badge));
    li.addEventListener('click', () => { cmdDialog.close(); it.run(); });
    return li;
  }));
  cmdList._filtered = filtered.slice(0, 30);
}

function openCommandPalette() {
  if (!cmdDialog) return;
  cmdItems = buildCommandItems();
  cmdIndex = 0;
  if (cmdInput) cmdInput.value = '';
  renderCommandList();
  if (!cmdDialog.open) cmdDialog.showModal();
  cmdInput?.focus();
}

byId('open-command-palette')?.addEventListener('click', openCommandPalette);
cmdInput?.addEventListener('input', () => { cmdIndex = 0; renderCommandList(); });
cmdInput?.addEventListener('keydown', (event) => {
  const list = cmdList?._filtered ?? [];
  if (event.key === 'ArrowDown') { event.preventDefault(); cmdIndex = Math.min(list.length - 1, cmdIndex + 1); renderCommandList(); }
  else if (event.key === 'ArrowUp') { event.preventDefault(); cmdIndex = Math.max(0, cmdIndex - 1); renderCommandList(); }
  else if (event.key === 'Enter' && list[cmdIndex]) { event.preventDefault(); cmdDialog.close(); list[cmdIndex].run(); }
});
cmdDialog?.addEventListener('click', (event) => { if (event.target === cmdDialog) cmdDialog.close(); });
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (cmdDialog?.open) cmdDialog.close();
    else openCommandPalette();
  }
});
restoreCanvasPreferences();

const nodeContextMenu = byId('node-context-menu');
let contextMenuNodeId = null;

function morphNodeType(nodeId, newType) {
  const node = state.model?.nodes.find((n) => n.id === nodeId);
  if (!node || node.type === newType) return;
  const elev = Number.isFinite(node.elevationM) ? node.elevationM : 0;
  const defaults = structuredClone(nodeDefaults[newType] ?? {});
  const next = { id: node.id, type: newType, ...defaults };
  if ('elevationM' in next) next.elevationM = elev;
  if ('demandM3s' in next && Number.isFinite(node.demandM3s)) next.demandM3s = node.demandM3s;
  if (newType === 'reservoir') next.headM = elev + 30.48;
  if (node.fluidZoneId && newType !== 'fire-sprinkler') next.fluidZoneId = node.fluidZoneId;
  const idx = state.model.nodes.indexOf(node);
  state.model.nodes[idx] = next;
  const btn = mapButtons.get(node.id);
  if (btn) {
    btn.className = `map-button node-label ${newType}`;
    const sym = btn.querySelector('.map-symbol');
    if (sym) sym.replaceChildren(icon(newType));
  }
  markEdited();
  selectElement(node.id);
  drawMap();
  solve();
}

map.addEventListener('contextmenu', (event) => {
  const btn = event.target.closest('.node-label');
  if (!btn || !nodeContextMenu) return;
  event.preventDefault();
  contextMenuNodeId = btn.dataset.element;
  nodeContextMenu.style.left = `${Math.min(event.clientX, window.innerWidth - 200)}px`;
  nodeContextMenu.style.top = `${Math.min(event.clientY, window.innerHeight - 220)}px`;
  nodeContextMenu.hidden = false;
});

nodeContextMenu?.addEventListener('click', (event) => {
  const item = event.target.closest('[data-morph-type]');
  if (!item || !contextMenuNodeId) return;
  morphNodeType(contextMenuNodeId, item.dataset.morphType);
  nodeContextMenu.hidden = true;
});

document.addEventListener('click', (event) => {
  if (nodeContextMenu && !nodeContextMenu.contains(event.target)) nodeContextMenu.hidden = true;
});

try {
  const [sixRes, net1Res] = await Promise.all([fetch('/api/example'), fetch('/api/example/epanet-net1')]);
  if (sixRes.ok) state.example = await sixRes.json();
  if (!net1Res.ok) throw new Error('Could not load EPANET Net1.');
  const net1Model = await net1Res.json();
  state.units = 'us';
  unitSystem.value = 'us';
  loadWorkedExample(net1Model, { ...workedExamples['epanet-net1'], displayUnits: 'us' }, true);
} catch (error) {
  loadModel(projectFile('Untitled network', blankModel(), {}, state.units));
  setFileStatus(error.message, true);
}
