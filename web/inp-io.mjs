import { effectiveMinorLossK } from '../fittings.mjs';
import { defaultLayout, projectFile } from './project.mjs';

const G = 9.80665;
const FT_TO_M = 0.3048;
const IN_TO_M = 0.0254;
const GPM_TO_M3S = 0.003785411784 / 60;

export function exportModelToInp(model, layout = {}, name = 'Pipe Network') {
  const density = model.water?.densityKgM3 ?? 999.7;
  const visc = model.water?.kinematicViscosityM2s ?? 1.307e-6;
  const junctions = [];
  const reservoirs = [];
  const coords = [];

  for (const node of model.nodes ?? []) {
    const pos = layout[node.id];
    if (pos) coords.push(`${node.id} ${(pos[0] * 1000).toFixed(2)} ${((1 - pos[1]) * 1000).toFixed(2)}`);
    if (node.type === 'reservoir') {
      reservoirs.push(`${node.id} ${node.headM}`);
    } else if (node.type === 'top-up-tank' || node.type === 'pressurized-tank') {
      const headM = node.elevationM + node.liquidDepthM + (node.surfacePressurePa ?? 0) / (density * G);
      reservoirs.push(`${node.id} ${headM}`);
    } else if (node.type === 'junction') {
      junctions.push(`${node.id} ${node.elevationM ?? 0} ${(node.demandM3s ?? 0) * 1000}`);
    }
  }

  const pipes = (model.pipes ?? []).map((p) => {
    const k = effectiveMinorLossK(p);
    return `${p.id} ${p.from} ${p.to} ${p.lengthM} ${p.diameterM * 1000} ${p.roughnessM * 1000} ${k} ${p.checkValve ? 'CV' : 'OPEN'}`;
  });

  const curves = [];
  const pumps = [];
  (model.pumps ?? []).forEach((pump, i) => {
    if (!Array.isArray(pump.curve)) return;
    const cid = `PumpCurve${i + 1}`;
    pumps.push(`${pump.id} ${pump.from} ${pump.to} HEAD ${cid}`);
    for (const pt of pump.curve) curves.push(`${cid} ${pt.flowM3s * 1000} ${pt.headM}`);
  });

  const valves = [
    ...(model.prvs ?? []).map((v) => `${v.id} ${v.from} ${v.to} ${v.diameterM * 1000} PRV ${v.setPressurePa / (1000 * G)} ${v.minorLossK ?? 0}`),
    ...(model.bpvs ?? []).map((v) => `${v.id} ${v.from} ${v.to} ${v.diameterM * 1000} PSV ${v.setPressurePa / (1000 * G)} ${v.minorLossK ?? 0}`),
    ...(model.fcvs ?? []).map((v) => `${v.id} ${v.from} ${v.to} ${v.diameterM * 1000} FCV ${v.setFlowM3s * 1000} 0`),
  ];

  return [
    '[TITLE]', name, '',
    '[JUNCTIONS]', ...junctions, '',
    '[RESERVOIRS]', ...reservoirs, '',
    '[PIPES]', ...pipes, '',
    ...(pumps.length ? ['[PUMPS]', ...pumps, ''] : []),
    ...(valves.length ? ['[VALVES]', ...valves, ''] : []),
    ...(curves.length ? ['[CURVES]', ...curves, ''] : []),
    ...(coords.length ? ['[COORDINATES]', ...coords, ''] : []),
    '[OPTIONS]',
    'UNITS LPS',
    'HEADLOSS D-W',
    `VISCOSITY ${visc}`,
    `SPECIFIC GRAVITY ${density / 1000}`,
    '',
    '[TIMES]',
    'DURATION 0',
    '',
    '[END]',
    '',
  ].join('\n');
}

export function importModelFromInp(text, fallbackName = 'Imported EPANET Network') {
  const sections = new Map();
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split(';')[0].trim();
    if (!line) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      current = line.slice(1, -1).toUpperCase();
      if (!sections.has(current)) sections.set(current, []);
      continue;
    }
    if (current) sections.get(current).push(line);
  }

  let unitCode = 'LPS';
  let specificGravity = 0.9997;
  let viscosity = 1.307e-6;
  for (const line of sections.get('OPTIONS') ?? []) {
    const parts = line.split(/\s+/);
    const key = parts[0].toUpperCase();
    if (key === 'UNITS' && parts[1]) unitCode = parts[1].toUpperCase();
    if (key === 'SPECIFIC' && parts[1]?.toUpperCase() === 'GRAVITY' && Number.isFinite(Number(parts[2]))) {
      specificGravity = Number(parts[2]);
    }
    if (key === 'VISCOSITY' && Number.isFinite(Number(parts[1]))) {
      const v = Number(parts[1]);
      viscosity = v <= 1e-3 ? v : v * 1.004e-6;
    }
  }

  const isUS = ['GPM', 'CFS', 'MGD', 'IMGD', 'AFD'].includes(unitCode);
  const lenToM = isUS ? FT_TO_M : 1;
  const diamToM = isUS ? IN_TO_M : 0.001;
  const roughToM = isUS ? FT_TO_M : 0.001;
  const flowToM3s = isUS ? GPM_TO_M3S : 0.001;

  const cleanId = (raw) => {
    const s = String(raw ?? '').replace(/[^A-Za-z0-9_-]/g, '_').replace(/^_+/, '') || 'E';
    return /^[A-Za-z0-9]/.test(s) ? s : `E_${s}`;
  };
  const idMap = new Map();
  const mapNodeId = (raw) => {
    if (!idMap.has(raw)) {
      let c = cleanId(raw);
      const used = new Set(idMap.values());
      while (used.has(c)) c = `${c}_1`;
      idMap.set(raw, c);
    }
    return idMap.get(raw);
  };

  const nodes = [];
  for (const line of sections.get('JUNCTIONS') ?? []) {
    const [rawId, elev = '0', demand = '0'] = line.split(/\s+/);
    const id = mapNodeId(rawId);
    const isHydrant = /^(?:FH|H)-/i.test(rawId);
    nodes.push(isHydrant
      ? { id, type: 'hydrant', elevationM: Number(elev) * lenToM, demandM3s: Number(demand) * flowToM3s, fireFlowM3s: 500 * (0.003785411784 / 60), hydrantStatus: 'closed' }
      : { id, type: 'junction', elevationM: Number(elev) * lenToM, demandM3s: Number(demand) * flowToM3s });
  }
  for (const line of sections.get('RESERVOIRS') ?? []) {
    const [rawId, head = '0'] = line.split(/\s+/);
    nodes.push({ id: mapNodeId(rawId), type: 'reservoir', headM: Number(head) * lenToM });
  }
  for (const line of sections.get('TANKS') ?? []) {
    const [rawId, elev = '0', initLevel = '1'] = line.split(/\s+/);
    nodes.push({
      id: mapNodeId(rawId), type: 'top-up-tank', elevationM: Number(elev) * lenToM,
      liquidDepthM: Math.max(0, Number(initLevel) * lenToM), surfacePressurePa: 0,
    });
  }

  const nodeIdSet = new Set(nodes.map((n) => n.id));
  const usedLinkIds = new Set();
  const uniqueLinkId = (rawId, prefix) => {
    const base = cleanId(rawId);
    let candidate = nodeIdSet.has(base) ? `${prefix}_${base}` : base;
    while (nodeIdSet.has(candidate) || usedLinkIds.has(candidate)) candidate = `${candidate}_1`;
    usedLinkIds.add(candidate);
    return candidate;
  };

  const pipes = [];
  for (const line of sections.get('PIPES') ?? []) {
    const [rawId, rawFrom, rawTo, len, diam, rough, minor = '0', status = 'OPEN'] = line.split(/\s+/);
    const id = uniqueLinkId(rawId, 'Pipe');
    const from = mapNodeId(rawFrom);
    const to = mapNodeId(rawTo);
    const pipe = {
      id, from, to,
      lengthM: Number(len) * lenToM,
      diameterM: Number(diam) * diamToM,
      roughnessM: Math.min(Number(diam) * diamToM, Math.max(0, Number(rough) * roughToM)),
      minorLossK: Math.max(0, Number(minor) || 0),
    };
    if (status.toUpperCase() === 'CV') pipe.checkValve = true;
    pipes.push(pipe);
  }

  const curveMap = new Map();
  for (const line of sections.get('CURVES') ?? []) {
    const [cid, x, y] = line.split(/\s+/);
    if (!curveMap.has(cid)) curveMap.set(cid, []);
    curveMap.get(cid).push({ flowM3s: Number(x) * flowToM3s, headM: Number(y) * lenToM });
  }

  const pumps = [];
  for (const line of sections.get('PUMPS') ?? []) {
    const parts = line.split(/\s+/);
    const [rawId, rawFrom, rawTo] = parts;
    const id = uniqueLinkId(rawId, 'Pump');
    const from = mapNodeId(rawFrom);
    const to = mapNodeId(rawTo);
    const headIdx = parts.findIndex((p) => p.toUpperCase() === 'HEAD');
    const cid = headIdx >= 0 ? parts[headIdx + 1] : null;
    let curve = cid && curveMap.has(cid) ? [...curveMap.get(cid)] : null;
    if (curve && curve.length === 1 && curve[0].flowM3s > 0 && curve[0].headM > 0) {
      const { flowM3s: q, headM: h } = curve[0];
      curve = [{ flowM3s: 0, headM: h * (4 / 3) }, { flowM3s: q, headM: h }, { flowM3s: q * 2, headM: 0 }];
    }
    if (curve && curve.length >= 2) pumps.push({ id, from, to, curve });
  }

  // Drop orphan nodes not connected to any pipe or pump (e.g. unused reservoirs in KYPIPE exports)
  const connected = new Set();
  for (const l of [...pipes, ...pumps]) { connected.add(l.from); connected.add(l.to); }
  const activeNodes = connected.size ? nodes.filter((n) => connected.has(n.id)) : nodes;

  const prvs = [];
  const bpvs = [];
  const fcvs = [];
  const pressToPa = isUS ? 6894.757293168 : 1000 * G;
  for (const line of sections.get('VALVES') ?? []) {
    const [rawId, rawFrom, rawTo, diam, vtype, setting, minor = '0'] = line.split(/\s+/);
    const kind = vtype?.toUpperCase();
    const id = uniqueLinkId(rawId, kind || 'Valve');
    const from = mapNodeId(rawFrom);
    const to = mapNodeId(rawTo);
    const diameterM = Number(diam) * diamToM;
    if (kind === 'PRV') prvs.push({ id, from, to, diameterM, setPressurePa: Number(setting) * pressToPa, minorLossK: Number(minor) || 0 });
    if (kind === 'PSV') bpvs.push({ id, from, to, diameterM, setPressurePa: Number(setting) * pressToPa, minorLossK: Number(minor) || 0 });
    if (kind === 'FCV') fcvs.push({ id, from, to, diameterM, setFlowM3s: Number(setting) * flowToM3s });
  }

  const rawCoords = new Map();
  for (const line of sections.get('COORDINATES') ?? []) {
    const [rawId, x, y] = line.split(/\s+/);
    const id = idMap.get(rawId) ?? rawId;
    if (Number.isFinite(Number(x)) && Number.isFinite(Number(y))) rawCoords.set(id, [Number(x), Number(y)]);
  }
  let layout;
  if (rawCoords.size === nodes.length && nodes.length > 0) {
    const xs = [...rawCoords.values()].map(([x]) => x);
    const ys = [...rawCoords.values()].map(([, y]) => y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(1e-6, maxX - minX);
    const spanY = Math.max(1e-6, maxY - minY);
    layout = Object.fromEntries(nodes.map(({ id }) => {
      const [x, y] = rawCoords.get(id);
      return [id, [0.08 + ((x - minX) / spanX) * 0.84, 0.92 - ((y - minY) / spanY) * 0.84]];
    }));
  } else {
    layout = defaultLayout(nodes);
  }

  const title = (sections.get('TITLE') ?? []).join(' ').trim() || fallbackName;
  const model = {
    schemaVersion: 1,
    water: { densityKgM3: specificGravity * 1000, kinematicViscosityM2s: Math.min(1e-3, Math.max(1e-10, viscosity)) },
    nodes: activeNodes,
    pipes,
    ...(pumps.length ? { pumps } : {}),
    ...(prvs.length ? { prvs } : {}),
    ...(bpvs.length ? { bpvs } : {}),
    ...(fcvs.length ? { fcvs } : {}),
  };
  return projectFile(title.slice(0, 100), model, layout, isUS ? 'us' : 'si');
}
