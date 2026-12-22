import { config } from "./config.js";

const esc = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;",
  })[char]);

export { esc };

export function svgStart(width, height, label, { light = true } = {}) {
  const bg = config.colors.background;
  const panel = config.colors.panel;
  const text = config.colors.text;
  const muted = config.colors.muted;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title description">
<title id="title">${esc(label)}</title>
<desc id="description">An animated contribution-square interface for ${esc(config.name)}. Contribution, repository, language, and account statistics are generated from the public GitHub API.</desc>
<defs>
  <linearGradient id="panel" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${panel}"/><stop offset="1" stop-color="${bg}"/></linearGradient>
  <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0"><stop stop-color="${config.colors.green[3]}"/><stop offset=".45" stop-color="${config.colors.cyan}"/><stop offset=".75" stop-color="${config.colors.blue}"/><stop offset="1" stop-color="${config.colors.violet}"/></linearGradient>
  <filter id="square-glow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="3" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <pattern id="micro-grid" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M14 0H0V14" fill="none" stroke="${config.colors.grid}" stroke-opacity=".46" stroke-width=".7"/></pattern>
  ${light ? `<style>
    @media (prefers-color-scheme: light) {
      .surface { fill: #f6f8fa !important; }
      .surface-raised { fill: #ffffff !important; }
      .ink { fill: #172033 !important; }
      .subtle { fill: #526179 !important; }
      .grid-line { stroke: #d7dee8 !important; }
    }
    @media (prefers-reduced-motion: reduce) {
      animate, animateTransform { display: none; }
    }
  </style>` : ""}
</defs>
<rect width="${width}" height="${height}" rx="16" fill="${bg}" class="surface"/>
<rect width="${width}" height="${height}" rx="16" fill="url(#micro-grid)" opacity=".55"/>
<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="15" fill="none" stroke="${config.colors.grid}" stroke-width="1.5"/>
<g font-family="ui-monospace, SFMono-Regular, Menlo, monospace">
  <text x="28" y="34" fill="${config.colors.cyan}" font-size="12" letter-spacing="3">CONTRIBUTION SQUARE SYSTEM</text>
  <text x="${width - 28}" y="34" text-anchor="end" fill="${muted}" font-size="11">${esc(config.user)} / PUBLIC PROFILE</text>
</g>`;
}

export function svgEnd() {
  return "</svg>\n";
}

export function square(x, y, size, fill, index = 0, {
  radius = 2,
  delay = null,
  duration = 4,
  opacity = 0.92,
  glow = false,
  depth = false,
} = {}) {
  const stagger = delay ?? ((index * 0.017) % 2.2);
  const begin = Number(stagger);
  const shadow = depth
    ? `<rect x="${x + 2}" y="${y + 3}" width="${size}" height="${size}" rx="${radius}" fill="#030712" opacity=".72"/>`
    : "";
  const shine = depth
    ? `<path d="M${x + 2} ${y + 1}h${size - 4}" stroke="#fff" stroke-opacity=".18" stroke-width="1"/>`
    : "";
  const animation = `<animate attributeName="opacity" values="0;${opacity};${opacity};${Math.max(0.35, opacity - 0.12)};${opacity}" keyTimes="0;.18;.72;.88;1" dur="${duration}s" begin="${begin.toFixed(3)}s" repeatCount="indefinite"/>`;
  const scale = glow ? ` filter="url(#square-glow)"` : "";
  return `${shadow}<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${radius}" fill="${fill}" opacity="0"${scale}>${animation}</rect>${shine}`;
}

export function text(x, y, content, {
  size = 16,
  fill = config.colors.text,
  weight = 500,
  letterSpacing = 0,
  anchor = "start",
  className = "ink",
  opacity = 1,
} = {}) {
  return `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="${weight}" letter-spacing="${letterSpacing}" text-anchor="${anchor}" opacity="${opacity}" class="${className}">${esc(content)}</text>`;
}

export function panel(x, y, width, height, accent = config.colors.cyan) {
  return `<rect x="${x + 2}" y="${y + 3}" width="${width}" height="${height}" rx="9" fill="#030712" opacity=".55"/>
<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="9" fill="url(#panel)" stroke="${accent}" stroke-opacity=".48" class="surface-raised"/>
<rect x="${x + 1}" y="${y + 1}" width="${width - 2}" height="3" rx="1.5" fill="${accent}" opacity=".72"/>`;
}

export function pulseLine(x1, y1, x2, y2, color = config.colors.cyan, width = 2) {
  return `<path d="M${x1} ${y1}H${x2}" fill="none" stroke="${color}" stroke-width="${width}" stroke-dasharray="${width * 2} ${width * 3}" opacity=".72">
<animate attributeName="stroke-dashoffset" values="0;-30" dur="2.8s" repeatCount="indefinite"/>
</path>`;
}

export function initialsGrid(x, y, label, accent, size = 8) {
  const cells = [];
  const pattern = [
    [1, 1, 1, 1, 1],
    [1, 0, 1, 0, 1],
    [1, 0, 1, 0, 1],
    [1, 0, 1, 0, 1],
    [1, 1, 1, 1, 1],
  ];
  pattern.forEach((row, r) => row.forEach((on, c) => {
    if (on) cells.push(square(x + c * (size + 2), y + r * (size + 2), size, accent, r * 5 + c, { depth: true }));
  }));
  return `${cells.join("")}${text(x, y + 5 * (size + 2) + 13, label, { size: 12, fill: accent, weight: 700 })}`;
}
