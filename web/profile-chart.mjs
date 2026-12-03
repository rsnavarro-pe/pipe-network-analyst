const G = 9.80665;
const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, text = '') {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text) el.textContent = text;
  return el;
}

export function findHydraulicPath(model, result, startId, endId) {
  if (!model || !result || !startId || !endId) return null;
  const allLinks = [
    ...(model.pipes ?? []).map((p) => ({ ...p, kind: 'pipe' })),
    ...(model.pumps ?? []).map((p) => ({ ...p, kind: 'pump' })),
    ...(model.prvs ?? []).map((p) => ({ ...p, kind: 'prv' })),
    ...(model.bpvs ?? []).map((p) => ({ ...p, kind: 'bpv' })),
    ...(model.fcvs ?? []).map((p) => ({ ...p, kind: 'fcv' })),
    ...(model.orifices ?? []).map((p) => ({ ...p, kind: 'orifice' })),
  ];
  const adj = new Map(model.nodes.map(({ id }) => [id, []]));
  for (const link of allLinks) {
    adj.get(link.from)?.push({ next: link.to, link });
    adj.get(link.to)?.push({ next: link.from, link });
  }
  const visited = new Set([startId]);
  const parent = new Map();
  const queue = [startId];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === endId) break;
    for (const edge of adj.get(cur) ?? []) {
      if (visited.has(edge.next)) continue;
      visited.add(edge.next);
      parent.set(edge.next, { prev: cur, link: edge.link });
      queue.push(edge.next);
    }
  }
  if (!visited.has(endId)) return null;

  const chain = [];
  let cursor = endId;
  while (cursor !== startId) {
    const step = parent.get(cursor);
    chain.push({ nodeId: cursor, link: step.link });
    cursor = step.prev;
  }
  chain.push({ nodeId: startId, link: null });
  chain.reverse();

  const modelNodes = new Map(model.nodes.map((n) => [n.id, n]));
  const solvedNodes = new Map((result.nodes ?? []).map((n) => [n.id, n]));
  const solvedPipes = new Map((result.pipes ?? []).map((p) => [p.id, p]));

  let distanceM = 0;
  return chain.map(({ nodeId, link }, idx) => {
    if (link?.kind === 'pipe' && Number.isFinite(link.lengthM)) distanceM += link.lengthM;
    const mNode = modelNodes.get(nodeId);
    const sNode = solvedNodes.get(nodeId);
    const adjPipe = link?.kind === 'pipe'
      ? solvedPipes.get(link.id)
      : (chain[idx + 1]?.link?.kind === 'pipe' ? solvedPipes.get(chain[idx + 1].link.id) : null);
    const v = adjPipe?.velocityMs ?? 0;
    const hglM = sNode?.headM ?? 0;
    const eglM = hglM + (v * v) / (2 * G);
    const elevationM = Number.isFinite(mNode?.elevationM) ? mNode.elevationM : 0;
    return { nodeId, distanceM, elevationM, hglM, eglM };
  });
}

export function renderProfileSvg(points, { lengthUnit = 'ft', lengthScale = 1 / 0.3048 } = {}) {
  const W = 540;
  const H = 220;
  const pad = { top: 24, right: 20, bottom: 34, left: 54 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const maxDist = Math.max(1e-6, points.at(-1)?.distanceM ?? 1);
  const allY = points.flatMap((p) => [p.elevationM, p.hglM, p.eglM]);
  const rawMin = Math.min(...allY);
  const rawMax = Math.max(...allY);
  const span = Math.max(1e-3, rawMax - rawMin);
  const minY = rawMin - span * 0.08;
  const maxY = rawMax + span * 0.1;

  const x = (d) => pad.left + (d / maxDist) * plotW;
  const y = (v) => pad.top + plotH - ((v - minY) / (maxY - minY)) * plotH;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${W} ${H}`,
    class: 'profile-chart-svg',
    role: 'img',
    'aria-label': 'Hydraulic and Energy Grade Line profile',
  });

  // Grid & axes
  for (let i = 0; i <= 4; i += 1) {
    const val = minY + (maxY - minY) * (i / 4);
    const py = y(val);
    svg.append(svgEl('line', { x1: pad.left, y1: py, x2: W - pad.right, y2: py, stroke: '#dce5e6', 'stroke-width': 1 }));
    svg.append(svgEl('text', {
      x: pad.left - 6, y: py + 4, 'text-anchor': 'end', fill: '#52666d', 'font-size': 10,
    }, (val * lengthScale).toFixed(1)));
  }

  const elevPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.distanceM).toFixed(1)},${y(p.elevationM).toFixed(1)}`).join(' ');
  const fillPath = `${elevPath} L${x(points.at(-1).distanceM).toFixed(1)},${(pad.top + plotH).toFixed(1)} L${x(points[0].distanceM).toFixed(1)},${(pad.top + plotH).toFixed(1)} Z`;
  const hglPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.distanceM).toFixed(1)},${y(p.hglM).toFixed(1)}`).join(' ');
  const eglPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.distanceM).toFixed(1)},${y(p.eglM).toFixed(1)}`).join(' ');

  svg.append(svgEl('path', { d: fillPath, fill: '#dce5e6', opacity: 0.65 }));
  svg.append(svgEl('path', { d: elevPath, fill: 'none', stroke: '#6b7b89', 'stroke-width': 1.5, 'data-profile-line': 'elevation' }));
  svg.append(svgEl('path', { d: eglPath, fill: 'none', stroke: '#b14e2d', 'stroke-width': 1.8, 'stroke-dasharray': '5 3', 'data-profile-line': 'egl' }));
  svg.append(svgEl('path', { d: hglPath, fill: 'none', stroke: '#006457', 'stroke-width': 2.2, 'data-profile-line': 'hgl' }));

  for (const p of points) {
    const px = x(p.distanceM);
    const py = y(p.hglM);
    svg.append(svgEl('circle', { cx: px, cy: py, r: 3.2, fill: '#006457', stroke: '#fff', 'stroke-width': 1 }));
    svg.append(svgEl('text', { x: px, y: pad.top + plotH + 14, 'text-anchor': 'middle', fill: '#172b30', 'font-size': 10 }, p.nodeId));
  }

  svg.append(svgEl('text', { x: W / 2, y: H - 4, 'text-anchor': 'middle', fill: '#52666d', 'font-size': 10 },
    `Distance (${lengthUnit}, total ${(maxDist * lengthScale).toFixed(1)} ${lengthUnit})`));
  svg.append(svgEl('text', { x: pad.left, y: 14, fill: '#006457', 'font-size': 10, 'font-weight': 600 }, `— HGL (${lengthUnit})`));
  svg.append(svgEl('text', { x: pad.left + 88, y: 14, fill: '#b14e2d', 'font-size': 10, 'font-weight': 600 }, '--- EGL'));
  svg.append(svgEl('text', { x: pad.left + 150, y: 14, fill: '#6b7b89', 'font-size': 10, 'font-weight': 600 }, '■ Elevation'));

  return svg;
}
