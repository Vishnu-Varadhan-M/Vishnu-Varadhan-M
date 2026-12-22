import { config } from "./config.js";
import { esc, square, text } from "./animations.js";

export const safeId = (value) =>
  String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function allocateLanguageSquares(languages, count = 100) {
  const entries = Object.entries(languages)
    .filter(([, bytes]) => Number.isFinite(bytes) && bytes > 0)
    .sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, bytes]) => sum + bytes, 0);
  if (!total) return [];

  const allocations = entries.map(([name, bytes]) => {
    const exact = (bytes / total) * count;
    return { name, bytes, cells: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  let assigned = allocations.reduce((sum, entry) => sum + entry.cells, 0);
  const remainders = [...allocations].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; assigned < count; i++, assigned++) {
    remainders[i % remainders.length].cells++;
  }
  return allocations;
}

export function contributionColor(level) {
  const index = Math.max(0, Math.min(config.colors.green.length - 1, Number(level) || 0));
  return config.colors.green[index];
}

export function squareMatrix({
  values,
  columns,
  x,
  y,
  cell = 12,
  gap = 4,
  colorFor = () => config.colors.green[1],
  sizeFor = () => 1,
  depth = false,
  offset = 0,
}) {
  return values.map((value, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const size = Math.max(2, cell * sizeFor(value, index));
    return square(x + col * (cell + gap), y + row * (cell + gap), size, colorFor(value, index), index + offset, { depth });
  }).join("");
}

export function legend(x, y, { cell = 12, gap = 5, label = "LESS", suffix = "MORE" } = {}) {
  const colors = [config.colors.panelRaised, ...config.colors.green];
  const blocks = colors.map((fill, index) => square(x + index * (cell + gap), y, cell, fill, index, { delay: index * 0.12 }));
  blocks.push(text(x - 48, y + 11, label, { size: 10, fill: config.colors.muted }));
  blocks.push(text(x + colors.length * (cell + gap) + 3, y + 11, suffix, { size: 10, fill: config.colors.muted }));
  return blocks.join("");
}

export function squareBorder(x, y, width, height, { cell = 10, gap = 3, color = config.colors.cyan } = {}) {
  const pieces = [];
  const step = cell + gap;
  let index = 0;
  for (let px = x; px <= x + width - cell; px += step) {
    pieces.push(square(px, y, cell, color, index++, { depth: true }));
    pieces.push(square(px, y + height - cell, cell, color, index++, { depth: true }));
  }
  for (let py = y + step; py <= y + height - cell - step; py += step) {
    pieces.push(square(x, py, cell, color, index++, { depth: true }));
    pieces.push(square(x + width - cell, py, cell, color, index++, { depth: true }));
  }
  return pieces.join("");
}

export function labeledSquare(x, y, label, fill, index, { size = 10, textSize = 12 } = {}) {
  return `${square(x, y - size + 2, size, fill, index, { depth: true })}
${text(x + size + 8, y, label, { size: textSize, fill: config.colors.text, weight: 500 })}`;
}

export function squareGlyph(x, y, pattern, { size = 5, gap = 2, fill = config.colors.cyan, startIndex = 0 } = {}) {
  const cells = [];
  pattern.forEach((row, rowIndex) => {
    [...row].forEach((value, colIndex) => {
      if (value !== "1") return;
      const index = startIndex + rowIndex * row.length + colIndex;
      cells.push(square(x + colIndex * (size + gap), y + rowIndex * (size + gap), size, fill, index, { depth: true }));
    });
  });
  return cells.join("");
}

export function accessibleCell(x, y, size, fill, label, index, options = {}) {
  return `<g>${square(x, y, size, fill, index, options)}<title>${esc(label)}</title></g>`;
}
