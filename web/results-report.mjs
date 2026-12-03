import { PDFDocument, PageSizes, StandardFonts, rgb } from './pdf-lib.mjs';

const [width, height] = PageSizes.Letter;
const margin = 40;
const contentWidth = width - 2 * margin;
const bottom = height - 52;
const ink = rgb(0.12, 0.22, 0.24);
const accent = rgb(0.02, 0.37, 0.32);
const muted = rgb(0.29, 0.37, 0.39);
const headerFill = rgb(0.9, 0.95, 0.94);
const rowFill = rgb(0.96, 0.97, 0.98);

function tableText(value) {
  if (value === 'From → To') return 'Endpoints';
  return value === '—' ? '' : value.replaceAll('→', 'to');
}

function tableTitle(filename) {
  const title = filename.slice(0, -4).replaceAll('-', ' ');
  return title[0].toUpperCase() + title.slice(1);
}

function wrapText(text, maxWidth, measure) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const combined = line ? line + ' ' + word : word;
    if (measure(combined) <= maxWidth) {
      line = combined;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const character of word) {
      if (line && measure(line + character) > maxWidth) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
  }
  lines.push(line);
  return lines;
}

export async function buildResultsPdf({ name, displayUnits, freshness, warnings, tables }, schematicPng) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Pipe network results - ' + name);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const pendingText = [];
  let page;
  let top;

  const canEncode = (text) => [...text].every((character) => supported.has(character.codePointAt(0)));
  const canvasFont = (font, size) => (font === bold ? 'bold ' : '') + size + 'px Arial, sans-serif';
  const measureText = (text, font, size) => {
    if (canEncode(text)) return font.widthOfTextAtSize(text, size);
    ctx.font = canvasFont(font, size);
    return ctx.measureText(text).width;
  };
  const writeText = (text, x, y, { font = regular, size = 10, color = ink } = {}) => {
    if (!text) return;
    if (canEncode(text)) {
      page.drawText(text, { x, y: height - y - size, font, size, color });
      return;
    }
    // Preserve names outside the standard PDF font encoding using the browser's font fallback.
    const scale = 3;
    canvas.width = Math.ceil((measureText(text, font, size) + 2) * scale);
    canvas.height = Math.ceil(size * 1.5 * scale);
    ctx.scale(scale, scale);
    ctx.font = canvasFont(font, size);
    ctx.fillStyle = 'rgb(' + [color.red, color.green, color.blue].map((part) => Math.round(part * 255)).join(',') + ')';
    ctx.fillText(text, 0, size);
    const target = page;
    const imageWidth = canvas.width / scale;
    const imageHeight = canvas.height / scale;
    pendingText.push(pdf.embedPng(canvas.toDataURL('image/png')).then((image) => {
      target.drawImage(image, { x, y: height - y - imageHeight, width: imageWidth, height: imageHeight });
    }));
  };
  const newPage = () => {
    page = pdf.addPage(PageSizes.Letter);
    top = margin;
  };
  const paragraph = (text, { font = regular, size = 10, color = ink, indent = 0 } = {}) => {
    const leading = size * 1.35;
    const lines = wrapText(text, contentWidth - indent, (line) => measureText(line, font, size));
    for (const line of lines) {
      if (top + leading > bottom) newPage();
      writeText(line, margin + indent, top, { font, size, color });
      top += leading;
    }
  };

  newPage();
  paragraph('Pipe network results', { font: bold, size: 23, color: accent });
  paragraph(name, { font: bold, size: 15 });
  top += 14;
  paragraph('Display units - ' + displayUnits);
  paragraph('Results status - ' + freshness, { font: bold });
  top += 12;
  paragraph('Solver warnings', { font: bold, size: 11 });
  for (const warning of warnings.length ? warnings : ['None']) paragraph(warning, { indent: 10 });
  top += 22;

  const schematic = await pdf.embedPng(schematicPng);
  const imageScale = Math.min(contentWidth / schematic.width, 425 / schematic.height);
  const imageWidth = schematic.width * imageScale;
  const imageHeight = schematic.height * imageScale;
  if (top + imageHeight + 24 > bottom) newPage();
  paragraph('Schematic', { font: bold, size: 13, color: accent });
  top += 6;
  page.drawImage(schematic, { x: margin + (contentWidth - imageWidth) / 2,
    y: height - top - imageHeight, width: imageWidth, height: imageHeight });

  newPage();
  paragraph('Results tables', { font: bold, size: 20, color: accent });
  top += 13;
  for (const { filename, headings, rows } of tables) {
    const title = tableTitle(filename);
    const idWidth = 63;
    const widths = headings.map((_, index) => index ? (contentWidth - idWidth) / (headings.length - 1) : idWidth);
    const size = 9;
    const leading = 12;
    const prepare = (cells, font) => {
      const lines = cells.map((value, index) => wrapText(tableText(value), widths[index] - 12,
        (line) => measureText(line, font, size)));
      return { lines, height: Math.max(...lines.map((cell) => cell.length)) * leading + 10 };
    };
    const drawRow = (row, font, background) => {
      if (background) page.drawRectangle({ x: margin, y: height - top - row.height,
        width: contentWidth, height: row.height, color: background });
      let x = margin;
      for (const [index, lines] of row.lines.entries()) {
        lines.forEach((line, offset) => writeText(line, x + 6, top + 5 + offset * leading, { font, size }));
        x += widths[index];
      }
      top += row.height;
    };
    const header = prepare(headings, bold);
    const body = rows.map(({ id, values }) => prepare([id, ...values], regular));
    const startTable = (continuation) => {
      paragraph(title + (continuation ? ' (continued)' : ''), { font: bold, size: 13, color: accent });
      top += 5;
      drawRow(header, bold, headerFill);
    };
    if (top + 23 + header.height + (body[0]?.height ?? 12) > bottom) newPage();
    startTable(false);
    if (!body.length) paragraph('No solved entries.', { color: muted, indent: 6 });
    for (const [index, row] of body.entries()) {
      if (top + row.height > bottom) {
        newPage();
        startTable(true);
      }
      drawRow(row, regular, index % 2 ? rowFill : null);
    }
    top += 20;
  }

  for (const [index, current] of pdf.getPages().entries()) {
    const text = 'Page ' + (index + 1) + ' of ' + pdf.getPageCount();
    current.drawLine({ start: { x: margin, y: 41 }, end: { x: width - margin, y: 41 },
      thickness: 0.6, color: headerFill });
    current.drawText(text, { x: width - margin - regular.widthOfTextAtSize(text, 9),
      y: 25, size: 9, font: regular, color: muted });
  }
  await Promise.all(pendingText);
  return pdf.save();
}
