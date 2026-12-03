export function convertNetBinaryToInp(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const u8 = new Uint8Array(arrayBuffer);
  let pos = 0;

  function readByte() { return u8[pos++]; }
  function readInteger() {
    const tag = readByte();
    if (tag === 2) return view.getInt8(pos++);
    if (tag === 3) { const v = view.getInt16(pos, true); pos += 2; return v; }
    if (tag === 4) { const v = view.getInt32(pos, true); pos += 4; return v; }
    throw new Error(`Unexpected integer tag ${tag} at pos ${pos - 1}`);
  }
  function readString() {
    const tag = readByte();
    if (tag === 6) {
      const len = readByte();
      let s = "";
      for (let i = 0; i < len; i++) s += String.fromCharCode(u8[pos++]);
      return s;
    }
    if (tag === 12) {
      const len = view.getInt32(pos, true); pos += 4;
      let s = "";
      for (let i = 0; i < len; i++) s += String.fromCharCode(u8[pos++]);
      return s;
    }
    if (tag === 18) {
      const len = view.getInt32(pos, true); pos += 4;
      let s = "";
      for (let i = 0; i < len; i++) { s += String.fromCharCode(view.getUint16(pos, true)); pos += 2; }
      return s;
    }
    throw new Error(`Unexpected string tag ${tag} at pos ${pos - 1}`);
  }
  function readFloat() {
    const tag = readByte();
    if (tag === 5) {
      const val = decodeExtended80(pos);
      pos += 10;
      return val;
    }
    if (tag === 15) { const v = view.getFloat32(pos, true); pos += 4; return v; }
    if (tag === 21) { const v = view.getFloat64(pos, true); pos += 8; return v; }
    throw new Error(`Unexpected float tag ${tag} at pos ${pos - 1}`);
  }
  function readBoolean() {
    const tag = readByte();
    if (tag === 8) return false;
    if (tag === 9) return true;
    throw new Error(`Unexpected boolean tag ${tag} at pos ${pos - 1}`);
  }
  function readList() {
    const tag = readByte();
    if (tag !== 1) throw new Error(`Expected vaList (1), got ${tag} at ${pos - 1}`);
    const list = [];
    while (u8[pos] !== 0) { list.push(readString()); }
    pos++;
    return list;
  }
  function readArray() {
    const n = readInteger();
    const arr = [];
    for (let i = 0; i < n; i++) arr.push(readString());
    return arr;
  }

  function decodeExtended80(p) {
    const b9 = u8[p + 9];
    const b8 = u8[p + 8];
    const b7 = u8[p + 7];
    const sign = (b9 & 0x80) ? -1 : 1;
    const exponent = ((b9 & 0x7F) << 8) | b8;
    if (exponent === 0 && b7 === 0) return 0.0;
    if (exponent === 0x7FFF) return (b7 & 0x7F) === 0 ? sign * Infinity : NaN;
    const low = view.getUint32(p, true);
    const high = view.getUint32(p + 4, true);
    const mantissa = (high * 4294967296.0 + low) / Math.pow(2, 63);
    return sign * mantissa * Math.pow(2, exponent - 16383);
  }

  const magic = readString();
  if (magic.trim() !== "<EPANET2>") {
    throw new Error("Invalid binary file header, expected <EPANET2>");
  }
  const version = readInteger();

  const counts = [];
  for (let i = 0; i <= 9; i++) counts.push(readInteger());

  const title = readString();
  const notes = readList();
  const optionsData = readArray();
  const autoLength = readBoolean();

  let inp = `[TITLE]\n${title || "Converted from EPANET / KYPIPE Binary Project (.NET)"}\n`;
  for (let n of notes) inp += `; ${n}\n`;

  const nPatterns = readInteger();
  const patternsList = [];
  for (let i = 0; i < nPatterns; i++) {
    const pid = readString();
    const pcomment = readString();
    const mults = readList();
    patternsList.push({ id: pid, comment: pcomment, mults });
  }

  const nCurves = readInteger();
  const curvesList = [];
  for (let i = 0; i < nCurves; i++) {
    const cid = readString();
    const ccomment = readString();
    const ctype = readString();
    const xdata = readList();
    const ydata = readList();
    curvesList.push({ id: cid, comment: ccomment, type: ctype, xdata, ydata });
  }

  const nJuncs = readInteger();
  const juncsList = [];
  for (let i = 0; i < nJuncs; i++) {
    const jid = readString();
    const jx = readFloat();
    const jy = readFloat();
    const jdata = readArray();
    const jdemands = readList();
    juncsList.push({ id: jid, x: jx, y: jy, data: jdata, demands: jdemands });
  }

  const nRes = readInteger();
  const resList = [];
  for (let i = 0; i < nRes; i++) {
    const rid = readString();
    const rx = readFloat();
    const ry = readFloat();
    const rdata = readArray();
    resList.push({ id: rid, x: rx, y: ry, data: rdata });
  }

  const nTanks = readInteger();
  const tanksList = [];
  for (let i = 0; i < nTanks; i++) {
    const tid = readString();
    const tx = readFloat();
    const ty = readFloat();
    const tdata = readArray();
    tanksList.push({ id: tid, x: tx, y: ty, data: tdata });
  }

  const pipesList = [];
  const pumpsList = [];
  const valvesList = [];
  for (let j = 0; j < 3; j++) {
    const nLinks = readInteger();
    for (let i = 0; i < nLinks; i++) {
      const lid = readString();
      const ln1 = readString();
      const ln2 = readString();
      const nVerts = readInteger();
      const verts = [];
      for (let v = 0; v < nVerts; v++) {
        verts.push({ x: readFloat(), y: readFloat() });
      }
      const ldata = readArray();
      const item = { id: lid, node1: ln1, node2: ln2, verts, data: ldata };
      if (j === 0) pipesList.push(item);
      else if (j === 1) pumpsList.push(item);
      else valvesList.push(item);
    }
  }

  // After the links the file holds the simple controls and the rules as lists of text lines (empty in a model without them)
  let controlsText = [], rulesText = [];
  try { controlsText = readList(); rulesText = readList(); } catch (e) { controlsText = []; rulesText = []; }

  const D = (a, i) => ((a[i] === undefined ? '' : String(a[i])).replace(/\r/g, '').trim());   // trimmed field
  const isNum = (v) => v !== '' && isFinite(parseFloat(v));
  const num0 = (v) => isNum(v) && parseFloat(v) !== 0;
  const extra = { emitters: [], quality: [], sources: [], mixing: [], reactions: [], status: [], tags: [], demands: [], energy: [] };

  inp += `\n[JUNCTIONS]\n;ID\tElev\tDemand\tPattern\n`;
  for (let j of juncsList) {
    const elev = j.data[2] || "0";
    const demand = j.data[3] || "0";
    const pat = j.data[4] ? `\t${j.data[4]}` : "";
    inp += ` ${j.id}\t${elev}\t${demand}${pat}\n`;
    if (num0(D(j.data, 6))) extra.emitters.push(` ${j.id}\t${D(j.data, 6)}`);
    if (isNum(D(j.data, 7)) && parseFloat(D(j.data, 7)) !== 0) extra.quality.push(` ${j.id}\t${D(j.data, 7)}`);
    if (num0(D(j.data, 8))) extra.sources.push(` ${j.id}\t${D(j.data, 10) || 'CONCEN'}\t${D(j.data, 8)}${D(j.data, 9) ? '\t' + D(j.data, 9) : ''}`);
    if (D(j.data, 1)) extra.tags.push(` NODE ${j.id}\t${D(j.data, 1).replace(/\s+/g, '_')}`);
    // demand categories: "base\rpattern \rname"
    const cats = (j.demands || []).map(t => String(t).split('\r').map(x => x.trim())).filter(c => isNum(c[0]));
    if (cats.length > 1 || (cats.length === 1 && cats[0][2])) for (const c of cats) extra.demands.push(` ${j.id}\t${c[0]}\t${c[1] || ''}${c[2] ? '\t;' + c[2] : ''}`);
  }

  inp += `\n[RESERVOIRS]\n;ID\tHead\tPattern\n`;
  for (let r of resList) {
    const head = r.data[2] || "0";
    const pat = D(r.data, 3) ? `\t${D(r.data, 3)}` : "";
    inp += ` ${r.id}\t${head}${pat}\n`;
    if (isNum(D(r.data, 4)) && parseFloat(D(r.data, 4)) !== 0) extra.quality.push(` ${r.id}\t${D(r.data, 4)}`);
    if (num0(D(r.data, 5))) extra.sources.push(` ${r.id}\t${D(r.data, 7) || 'CONCEN'}\t${D(r.data, 5)}${D(r.data, 6) ? '\t' + D(r.data, 6) : ''}`);
    if (D(r.data, 1)) extra.tags.push(` NODE ${r.id}\t${D(r.data, 1).replace(/\s+/g, '_')}`);
  }

  if (tanksList.length > 0) {
    inp += `\n[TANKS]\n;ID\tElevation\tInitLevel\tMinLevel\tMaxLevel\tDiameter\tMinVol\tVolCurve\n`;
    for (let t of tanksList) {
      const elev = t.data[2] || "0";
      const init = t.data[3] || "10";
      const minL = t.data[4] || "0";
      const maxL = t.data[5] || "20";
      const diam = t.data[6] || "50";
      const minV = t.data[7] || "0";
      const vCurve = t.data[8] || "*";
      inp += ` ${t.id}\t${elev}\t${init}\t${minL}\t${maxL}\t${diam}\t${minV}\t${vCurve}\n`;
      const mixMap = { MIXED: 'MIXED', '2-COMP': '2COMP', '2COMP': '2COMP', FIFO: 'FIFO', LIFO: 'LIFO' }, mixName = mixMap[D(t.data, 9).toUpperCase()];
      if (mixName && mixName !== 'MIXED') extra.mixing.push(` ${t.id}\t${mixName}${isNum(D(t.data, 10)) ? '\t' + D(t.data, 10) : ''}`);
      if (isNum(D(t.data, 11)) && parseFloat(D(t.data, 11)) !== 0) extra.reactions.push(` TANK ${t.id}\t${D(t.data, 11)}`);
      if (isNum(D(t.data, 12)) && parseFloat(D(t.data, 12)) !== 0) extra.quality.push(` ${t.id}\t${D(t.data, 12)}`);
      if (num0(D(t.data, 13))) extra.sources.push(` ${t.id}\t${D(t.data, 15) || 'CONCEN'}\t${D(t.data, 13)}${D(t.data, 14) ? '\t' + D(t.data, 14) : ''}`);
      if (D(t.data, 1)) extra.tags.push(` NODE ${t.id}\t${D(t.data, 1).replace(/\s+/g, '_')}`);
    }
  }

  inp += `\n[PIPES]\n;ID\tNode1\tNode2\tLength\tDiameter\tRoughness\tMinorLoss\tStatus\n`;
  for (let p of pipesList) {
    const len = p.data[2] || "1000";
    const diam = p.data[3] || "12";
    const rough = p.data[4] || "100";
    const mloss = p.data[5] || "0";
    const status = p.data[6] || "Open";
    inp += ` ${p.id}\t${p.node1}\t${p.node2}\t${len}\t${diam}\t${rough}\t${mloss}\t${status}\n`;
    if (isNum(D(p.data, 7))) extra.reactions.push(` BULK ${p.id}\t${D(p.data, 7)}`);
    if (isNum(D(p.data, 8))) extra.reactions.push(` WALL ${p.id}\t${D(p.data, 8)}`);
    if (D(p.data, 1)) extra.tags.push(` LINK ${p.id}\t${D(p.data, 1).replace(/\s+/g, '_')}`);
  }

  if (pumpsList.length > 0) {
    inp += `\n[PUMPS]\n;ID\tNode1\tNode2\tParameters\n`;
    for (let p of pumpsList) {
      const hcurve = p.data[2];
      const hp = p.data[3];
      const speed = p.data[4];
      const pat = p.data[5];
      let params = "";
      if (hcurve && hcurve.trim().length > 0) params += `HEAD ${hcurve.trim()}`;
      else if (hp && hp.trim().length > 0) params += `POWER ${hp.trim()}`;
      if (speed && speed.trim().length > 0) params += ` SPEED ${speed.trim()}`;
      if (pat && pat.trim().length > 0) params += ` PATTERN ${pat.trim()}`;
      inp += ` ${p.id}\t${p.node1}\t${p.node2}\t${params.trim()}\n`;
      if (/^closed$/i.test(D(p.data, 6))) extra.status.push(` ${p.id}\tCLOSED`);
      if (D(p.data, 7)) extra.energy.push(` PUMP ${p.id}\tEFFIC\t${D(p.data, 7)}`);
      if (D(p.data, 1)) extra.tags.push(` LINK ${p.id}\t${D(p.data, 1).replace(/\s+/g, '_')}`);
    }
  }

  if (valvesList.length > 0) {
    inp += `\n[VALVES]\n;ID\tNode1\tNode2\tDiameter\tType\tSetting\tMinorLoss\n`;
    for (let v of valvesList) {
      const diam = v.data[2] || "12";
      const type = v.data[3] || "PRV";
      const setting = v.data[4] || "50";
      const mloss = v.data[5] || "0";
      inp += ` ${v.id}\t${v.node1}\t${v.node2}\t${diam}\t${type}\t${setting}\t${mloss}\n`;
      if (/^(open|closed)$/i.test(D(v.data, 6))) extra.status.push(` ${v.id}\t${D(v.data, 6).toUpperCase()}`);
      if (D(v.data, 1)) extra.tags.push(` LINK ${v.id}\t${D(v.data, 1).replace(/\s+/g, '_')}`);
    }
  }

  if (patternsList.length > 0) {
    inp += `\n[PATTERNS]\n;ID\tMultipliers\n`;
    for (let pat of patternsList) {
      inp += ` ${pat.id}\t${pat.mults.join(" ")}\n`;
    }
  }

  if (curvesList.length > 0) {
    inp += `\n[CURVES]\n;ID\tX-Value\tY-Value\n`;
    for (let c of curvesList) {
      for (let i = 0; i < c.xdata.length; i++) {
        inp += ` ${c.id}\t${c.xdata[i]}\t${c.ydata[i]}\n`;
      }
    }
  }

  inp += `\n[OPTIONS]\n`;
  if (optionsData[0]) inp += ` Units\t${optionsData[0]}\n`;
  if (optionsData[1]) inp += ` Headloss\t${optionsData[1]}\n`;
  if (optionsData[2]) inp += ` Specific Gravity\t${optionsData[2]}\n`;
  if (optionsData[3]) inp += ` Viscosity\t${optionsData[3]}\n`;
  if (optionsData[4]) inp += ` Trials\t${optionsData[4]}\n`;
  if (optionsData[5]) inp += ` Accuracy\t${optionsData[5]}\n`;

  // Remaining options. Positions follow the EPANET project-options order: 6 unbalanced, 7 default pattern, 8 demand multiplier,
  // 9 emitter exponent, 11-15 quality, 23-31 times, 32-35 energy, 36-40 solver checks, 41-44 demand model
  {
    const o = (i) => D(optionsData, i);
    if (o(7)) inp += ` Pattern\t${o(7)}\n`;
    if (isNum(o(8)) && parseFloat(o(8)) !== 1) inp += ` Demand Multiplier\t${o(8)}\n`;
    if (isNum(o(9)) && parseFloat(o(9)) !== 0.5) inp += ` Emitter Exponent\t${o(9)}\n`;
    if (/^stop$/i.test(o(6))) inp += ` Unbalanced\tStop\n`;
    // Quality parameter: None, Age, Trace, or the name of the chemical (EPANET2 stores the name the user typed, e.g. Chlorine, Fluoride)
    const qp = o(11).toUpperCase(), qIsChem = !!qp && !['NONE', 'AGE', 'TRACE'].includes(qp);
    if (qp === 'AGE') inp += ` Quality\tAGE\n`;
    else if (qp === 'TRACE' && o(14)) inp += ` Quality\tTRACE ${o(14).replace(/\s+/g, '_')}\n`;
    else if (qIsChem) inp += ` Quality\t${o(11).replace(/\s+/g, '_')} ${o(12) || 'mg/L'}\n`;
    if (qp && qp !== 'NONE') {
      if (isNum(o(15))) inp += ` Tolerance\t${o(15)}\n`;
      if (isNum(o(13)) && parseFloat(o(13)) !== 1) inp += ` Diffusivity\t${o(13)}\n`;
    }
    if (qIsChem) {   // reaction options: 17 bulk order, 18 wall order (First or Zero), 19 global bulk, 20 global wall, 21 limiting potential, 22 roughness correlation
      const rx = [];
      if (isNum(o(17)) && parseFloat(o(17)) !== 1) rx.push(` Order Bulk\t${o(17)}`);
      if (/^zero/i.test(o(18))) rx.push(` Order Wall\t0`);
      if (isNum(o(19)) && parseFloat(o(19)) !== 0) rx.push(` Global Bulk\t${o(19)}`);
      if (isNum(o(20)) && parseFloat(o(20)) !== 0) rx.push(` Global Wall\t${o(20)}`);
      if (isNum(o(21)) && parseFloat(o(21)) !== 0) rx.push(` Limiting Potential\t${o(21)}`);
      if (isNum(o(22)) && parseFloat(o(22)) !== 0) rx.push(` Roughness Correlation\t${o(22)}`);
      extra.globalReactions = rx;
    }
    if (isNum(o(36)) && parseFloat(o(36)) !== 2) inp += ` CheckFreq\t${o(36)}\n`;
    if (isNum(o(37)) && parseFloat(o(37)) !== 10) inp += ` MaxCheck\t${o(37)}\n`;
    if (num0(o(38))) inp += ` DampLimit\t${o(38)}\n`;
    if (num0(o(39))) inp += ` HeadError\t${o(39)}\n`;
    if (num0(o(40))) inp += ` FlowChange\t${o(40)}\n`;
    if (/^pda$/i.test(o(41))) inp += ` Demand Model\tPDA\n Minimum Pressure\t${o(42) || 0}\n Required Pressure\t${o(43) || 0.1}\n Pressure Exponent\t${o(44) || 0.5}\n`;
    const tm = [['Duration', 23], ['Hydraulic Timestep', 24], ['Quality Timestep', 25], ['Pattern Timestep', 26], ['Pattern Start', 27], ['Report Timestep', 28], ['Report Start', 29], ['Start ClockTime', 30]];
    let timesTxt = '';
    for (const [k, i] of tm) if (o(i)) timesTxt += ` ${k}\t${o(i).toUpperCase()}\n`;
    if (/^(average|minimum|maximum|range)/i.test(o(31))) timesTxt += ` Statistic\t${o(31).toUpperCase()}\n`;
    if (timesTxt) inp += `\n[TIMES]\n${timesTxt}`;
    if (num0(o(33)) || o(34) || num0(o(35))) {
      inp += `\n[ENERGY]\n`;
      if (isNum(o(32))) inp += ` Global Efficiency\t${o(32)}\n`;
      if (isNum(o(33))) inp += ` Global Price\t${o(33)}\n`;
      if (o(34)) inp += ` Global Pattern\t${o(34)}\n`;
      if (isNum(o(35))) inp += ` Demand Charge\t${o(35)}\n`;
      for (const l of extra.energy) inp += l + '\n';
      extra.energy = [];
    }
  }
  if (extra.energy.length) inp += `\n[ENERGY]\n${extra.energy.join('\n')}\n`;
  if (extra.demands.length) inp += `\n[DEMANDS]\n;Junction\tDemand\tPattern\tCategory\n${extra.demands.join('\n')}\n`;
  if (extra.emitters.length) inp += `\n[EMITTERS]\n${extra.emitters.join('\n')}\n`;
  if (extra.quality.length) inp += `\n[QUALITY]\n${extra.quality.join('\n')}\n`;
  if (extra.sources.length) inp += `\n[SOURCES]\n${extra.sources.join('\n')}\n`;
  if (extra.mixing.length) inp += `\n[MIXING]\n${extra.mixing.join('\n')}\n`;
  { const q11 = D(optionsData, 11).toUpperCase(), isChem = !!q11 && !['NONE', 'AGE', 'TRACE'].includes(q11), rl = (extra.globalReactions || []).concat(isChem ? extra.reactions : []); if (rl.length) inp += `\n[REACTIONS]\n${rl.join('\n')}\n`; }
  if (extra.status.length) inp += `\n[STATUS]\n${extra.status.join('\n')}\n`;
  if (extra.tags.length) inp += `\n[TAGS]\n${extra.tags.join('\n')}\n`;
  const ctl = controlsText.map(x => String(x).replace(/\r/g, '\n').split('\n').map(z => z.trim()).filter(Boolean)).flat();
  if (ctl.length) inp += `\n[CONTROLS]\n${ctl.join('\n')}\n`;
  const rl = rulesText.map(x => String(x).replace(/\r/g, '\n').split('\n').map(z => z.trim()).filter(Boolean)).flat();
  if (rl.length) inp += `\n[RULES]\n${rl.join('\n')}\n`;

  inp += `\n[COORDINATES]\n;Node\tX-Coord\tY-Coord\n`;
  const allNodes = [...juncsList, ...resList, ...tanksList];
  const coordsMap = {};
  for (let n of allNodes) {
    if (n.x > -1000000 && n.y > -1000000) {
      coordsMap[n.id] = { x: n.x, y: n.y };
    }
  }
  const allLinks = [...pipesList, ...pumpsList, ...valvesList];
  for (let n of allNodes) {
    if (!coordsMap[n.id]) {
      const conn = allLinks.find(l => l.node1 === n.id || l.node2 === n.id);
      if (conn) {
        const otherId = conn.node1 === n.id ? conn.node2 : conn.node1;
        if (coordsMap[otherId]) {
          coordsMap[n.id] = {
            x: coordsMap[otherId].x + (conn.node1 === n.id ? -15 : 15),
            y: coordsMap[otherId].y + 10
          };
        }
      }
      if (!coordsMap[n.id]) coordsMap[n.id] = { x: 50, y: 50 };
    }
    inp += ` ${n.id}\t${coordsMap[n.id].x.toFixed(2)}\t${coordsMap[n.id].y.toFixed(2)}\n`;
  }

  inp += `\n[END]\n`;
  return inp;
}
