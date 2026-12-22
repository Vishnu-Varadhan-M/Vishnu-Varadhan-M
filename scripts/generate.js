import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { config, outputFiles } from "./config.js";
import { esc, panel, square, svgEnd, svgStart, text } from "./animations.js";
import {
  allocateLanguageSquares,
  contributionColor,
  labeledSquare,
  legend,
  squareBorder,
  squareGlyph,
} from "./grid.js";
import { loadProfileData } from "./github-data.js";

const OUT_DIR = resolve("assets");
const palette = [config.colors.cyan, config.colors.blue, config.colors.violet, config.colors.magenta, config.colors.emerald, config.colors.yellow];

function hash(value) {
  let result = 2166136261;
  for (const char of value) result = Math.imul(result ^ char.charCodeAt(0), 16777619);
  return result >>> 0;
}

function makeNoise(x, y, seed, size = 5, gap = 3) {
  const cells = [];
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 16; col++) {
      const value = (hash(`${seed}:${row}:${col}`) % 17);
      if (value > 2) continue;
      cells.push(square(x + col * (size + gap), y + row * (size + gap), size, palette[value % palette.length], row * 16 + col, {
        delay: (value * 0.13 + col * 0.008).toFixed(3),
        opacity: 0.8,
      }));
    }
  }
  return cells.join("");
}

const pixelFont = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["111", "010", "010", "010", "010", "010", "111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  " ": ["0", "0", "0", "0", "0", "0", "0"],
};

function identityPixels(label, x, y, cell = 10, gap = 3) {
  const output = [];
  let cursor = x;
  let index = 0;
  for (const char of label) {
    const glyph = pixelFont[char];
    if (!glyph) throw new Error(`Missing pixel glyph for ${char}`);
    const glyphWidth = Math.max(...glyph.map((row) => row.length));
    for (let row = 0; row < glyph.length; row++) {
      for (let col = 0; col < glyph[row].length; col++) {
        if (glyph[row][col] !== "1") continue;
        const fill = palette[(index + Math.floor(index / 19)) % palette.length];
        output.push(square(cursor + col * (cell + gap), y + row * (cell + gap), cell, fill, index++, {
          delay: 0.25 + index * 0.003,
          duration: 5.2,
          depth: true,
          glow: index % 12 === 0,
        }));
      }
    }
    cursor += (glyphWidth + 1) * (cell + gap);
  }
  return output.join("");
}

async function readPortraitGrid() {
  try {
    const portrait = JSON.parse(await readFile(resolve("assets/profile-grid.json"), "utf8"));
    if (portrait.width !== 40 || portrait.height !== 40 || portrait.cells?.length !== 1600
      || portrait.cells.some((level) => !Number.isInteger(level) || level < 0 || level > 3)) {
      throw new Error("Portrait grid must be 40x40 with 1,600 luminance cells from 0 to 3.");
    }
    return portrait;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

function portraitPixels(portrait, x, y) {
  const tones = [config.colors.panelRaised, config.colors.green[0], config.colors.green[2], config.colors.green[3]];
  return portrait.cells.map((level, index) => {
    const row = Math.floor(index / 40);
    const col = index % 40;
    return square(x + col * 7, y + row * 7, 5, tones[level], index, {
      delay: 0.2 + index * 0.0008,
      duration: 7,
      depth: level > 0,
      glow: level === 3 && index % 7 === 0,
    });
  }).join("");
}

async function makeHero(data) {
  let svg = svgStart(1440, 330, `${config.name} — contribution-square identity`);
  const portrait = await readPortraitGrid();
  if (portrait) {
    svg += portraitPixels(portrait, 42, 34);
    svg += squareBorder(38, 30, 288, 288, { cell: 7, gap: 5, color: config.colors.cyan });
  } else {
    svg += makeNoise(35, 82, config.user);
  }
  const textStart = portrait ? 365 : 180;
  const nameStart = portrait ? 360 : 170;
  svg += makeNoise(1190, 75, `${config.user}:right`);
  svg += identityPixels(config.name, nameStart, portrait ? 92 : 82, portrait ? 8 : 10, portrait ? 2 : 3);
  svg += text(textStart, 218, config.title, { size: 23, fill: config.colors.cyan, weight: 800, letterSpacing: 4 });
  svg += text(textStart, 251, config.focus, { size: 16, fill: config.colors.text, letterSpacing: 1 });
  svg += text(textStart, 284, `${config.school}  ·  ${config.location}`, { size: 13, fill: config.colors.muted });
  for (let i = 0; i < 13; i++) {
    svg += square(180 + i * 18, 302, 11, palette[i % palette.length], i, { delay: i * 0.09, depth: true, glow: i % 4 === 0 });
  }
  svg += text(438, 313, `DATA SNAPSHOT ${new Date(data.retrievedAt).toISOString().slice(0, 10)}`, { size: 10, fill: config.colors.muted, letterSpacing: 2 });
  return svg + svgEnd();
}

function makeAbout() {
  let svg = svgStart(1440, 250, "About — animated square commit timeline");
  svg += text(32, 68, "ABOUT / BUILT ONE COMMIT AT A TIME", { size: 20, fill: config.colors.text, weight: 700 });
  svg += text(32, 94, "A real profile, expressed as a growing branch of contribution squares.", { size: 13, fill: config.colors.muted });
  const rows = [
    ["B.TECH · ARTIFICIAL INTELLIGENCE & DATA SCIENCE", config.colors.green[3]],
    ["MACHINE LEARNING INTERNSHIP · THIRUMOOLAR IT SOLUTIONS", config.colors.cyan],
    ["IEEE CONFERENCE PUBLICATION · TQCEBT'26", config.colors.violet],
    ["BUILDING APPLIED AI · NLP · COMPUTER VISION", config.colors.magenta],
  ];
  const branchX = 56;
  const top = 128;
  rows.forEach(([label, accent], index) => {
    const y = top + index * 28;
    if (index < rows.length - 1) {
      for (let segment = 0; segment < 4; segment++) {
        svg += square(branchX + segment * 2, y + segment * 5, 7, accent, index * 4 + segment, { delay: index * 0.45 + segment * 0.08 });
      }
    }
    svg += square(branchX + 24, y, 11, accent, index, { delay: index * 0.45, depth: true, glow: true });
    svg += `<text x="96" y="${y + 10}" fill="${config.colors.text}" font-size="13" opacity="0">${esc(label)}<animate attributeName="opacity" values="0;1;1" keyTimes="0;.16;1" begin="${(0.35 + index * 0.42).toFixed(2)}s" dur="5s" repeatCount="indefinite"/></text>`;
  });
  return svg + svgEnd();
}

function makeStack() {
  let svg = svgStart(1440, 588, "Tech stack — animated contribution-square groups and current missions");
  svg += text(30, 66, "TECH STACK / EVERY TOOL A BUILT SQUARE", { size: 19, fill: config.colors.text, weight: 700 });
  const cardW = 444;
  const cardH = 168;
  const gapX = 24;
  const gapY = 22;
  config.technologies.forEach((group, groupIndex) => {
    const col = groupIndex % 3;
    const row = Math.floor(groupIndex / 3);
    const x = 26 + col * (cardW + gapX);
    const y = 88 + row * (cardH + gapY);
    const accent = palette[groupIndex % palette.length];
    svg += panel(x, y, cardW, cardH, accent);
    svg += text(x + 18, y + 28, group.group, { size: 14, fill: accent, weight: 700, letterSpacing: 2 });
    group.items.forEach((item, itemIndex) => {
      const tileX = x + 16 + (itemIndex % 3) * 137;
      const tileY = y + 58 + Math.floor(itemIndex / 3) * 32;
      const tileColor = palette[(groupIndex + itemIndex) % palette.length];
      svg += squareGlyph(tileX, tileY - 12, ["111", "101", "111"], { size: 4, gap: 1, fill: tileColor, startIndex: groupIndex * 12 + itemIndex * 4 });
      svg += text(tileX + 18, tileY, item, { size: 10, fill: config.colors.text });
      svg += square(tileX + 123, tileY - 9, 6, tileColor, groupIndex * 20 + itemIndex, { depth: true, delay: itemIndex * 0.12 });
    });
  });
  svg += text(28, 492, "ACTIVE DEVELOPMENT / CURRENT MISSIONS", { size: 13, fill: config.colors.cyan, weight: 700, letterSpacing: 2 });
  config.missions.forEach((mission, index) => {
    const col = index % 4;
    const row = Math.floor(index / 4);
    const x = 28 + col * 348;
    const y = 520 + row * 32;
    const accent = palette[index % palette.length];
    svg += squareGlyph(x, y - 10, ["111", "101", "111"], { size: 4, gap: 1, fill: accent, startIndex: index * 10 });
    svg += text(x + 24, y, mission.toUpperCase(), { size: 11, fill: config.colors.text, weight: 700 });
    svg += square(x + 300, y - 9, 7, accent, index + 10, { glow: index === 0, depth: true });
  });
  return svg + svgEnd();
}

function makeStats(data) {
  const values = [
    ["CONTRIBUTIONS", data.activity.totalContributions, "LAST YEAR", config.colors.green[3]],
    ["COMMITS", data.activity.totalCommitContributions, "LAST YEAR", config.colors.cyan],
    ["PULL REQUESTS", data.activity.totalPullRequestContributions, "LAST YEAR", config.colors.violet],
    ["ISSUES", data.activity.totalIssueContributions, "LAST YEAR", config.colors.magenta],
    ["PUBLIC REPOS", data.repositories.publicCount, "CURRENT", config.colors.blue],
    ["STARS", data.repositories.stars, "CURRENT", config.colors.yellow],
  ];
  const maxValue = Math.max(1, ...values.map(([, value]) => value));
  let svg = svgStart(1440, 390, "GitHub stats — exact data displayed as square towers");
  svg += text(30, 66, "GITHUB STATS / SQUARE TOWERS", { size: 19, fill: config.colors.text, weight: 700 });
  svg += text(30, 89, "Numbers are exact GitHub counts; tower heights are a visual scale, not percentages.", { size: 12, fill: config.colors.muted });
  const baseY = 325;
  values.forEach(([label, value, period, color], index) => {
    const centerX = 130 + index * 235;
    const blocks = value === 0 ? 1 : Math.max(1, Math.round(2 + Math.sqrt(value / maxValue) * 10));
    for (let level = 0; level < blocks; level++) {
      for (let column = 0; column < 3; column++) {
        const x = centerX - 20 + column * 15 - level * 3;
        const y = baseY - level * 17 - column * 8;
        const fill = level === blocks - 1 ? color : `${color}b8`;
        svg += square(x, y, 14, fill, index * 60 + level * 3 + column, {
          depth: true,
          delay: (index * 0.25 + (blocks - level) * 0.055).toFixed(2),
          duration: 4.2,
          glow: level === blocks - 1,
        });
      }
    }
    svg += text(centerX, 354, label, { size: 11, fill: config.colors.muted, anchor: "middle", letterSpacing: 1 });
    svg += text(centerX, 378, String(value), { size: 20, fill: color, weight: 800, anchor: "middle" });
    svg += text(centerX, 397, period, { size: 9, fill: config.colors.muted, anchor: "middle", letterSpacing: 1 });
  });
  return svg + svgEnd();
}

function languageColor(language, index, data) {
  const apiColor = data.languages.colors[language];
  if (apiColor && /^#[\da-f]{6}$/i.test(apiColor)) return apiColor;
  return palette[index % palette.length];
}

function makeLanguages(data) {
  const allocations = allocateLanguageSquares(data.languages.bytes, 100);
  const cellSize = 20;
  const gap = 6;
  const startX = 38;
  const startY = 119;
  const cells = [];
  const langDetails = [];
  let cursor = 0;
  allocations.forEach((entry, langIndex) => {
    const fill = languageColor(entry.name, langIndex, data);
    const percent = entry.bytes / Object.values(data.languages.bytes).reduce((sum, value) => sum + value, 0) * 100;
    langDetails.push({ ...entry, fill, percent });
    for (let n = 0; n < entry.cells; n++) {
      const index = cursor++;
      const col = index % 10;
      const row = Math.floor(index / 10);
      const squareMarkup = square(startX + col * (cellSize + gap), startY + row * (cellSize + gap), cellSize, fill, index, {
        depth: true,
        delay: index * 0.012,
        duration: 6,
        glow: index % 10 === 0,
      });
      cells.push(`<g><title>${esc(entry.name)} · ${percent.toFixed(2)}% of detected public-code bytes</title>${squareMarkup}</g>`);
    }
  });
  if (allocations.length === 0) {
    for (let index = 0; index < 100; index++) {
      const col = index % 10;
      const row = Math.floor(index / 10);
      cells.push(`<g><title>No language data available</title>${square(startX + col * (cellSize + gap), startY + row * (cellSize + gap), cellSize, config.colors.panelRaised, index, { depth: true, delay: index * 0.012 })}</g>`);
    }
  }

  let svg = svgStart(1440, 400, "100-cell language matrix based on public repository language bytes");
  svg += text(30, 66, "LANGUAGE MATRIX / EXACTLY 100 SQUARES", { size: 19, fill: config.colors.text, weight: 700 });
  svg += text(30, 91, "Cells use largest-remainder allocation from GitHub language byte totals across public repositories.", { size: 12, fill: config.colors.muted });
  svg += cells.join("");
  langDetails.slice(0, 12).forEach((entry, index) => {
    const x = 380 + (index % 2) * 515;
    const y = 127 + Math.floor(index / 2) * 42;
    svg += square(x, y - 10, 12, entry.fill, index, { depth: true });
    svg += text(x + 22, y, `${entry.name} · ${entry.percent.toFixed(2)}%`, { size: 13, fill: config.colors.text });
    svg += text(x + 504, y, `${entry.bytes.toLocaleString("en-US")} B`, { size: 10, fill: config.colors.muted, anchor: "end" });
  });
  if (langDetails.length === 0) {
    svg += text(380, 145, "No language totals returned by GitHub; 100 neutral cells shown.", { size: 14, fill: config.colors.muted });
  }
  return svg + svgEnd();
}

function makeContributions(data) {
  const days = data.activity.days;
  const columns = Math.ceil(days.length / 7);
  const startX = Math.max(100, Math.floor((1440 - columns * 18) / 2));
  const cells = [];
  days.forEach((day, index) => {
    const week = Math.floor(index / 7);
    const weekday = index % 7;
    const level = Math.min(3, day.contributionLevel === "FIRST_QUARTILE" ? 1
      : day.contributionLevel === "SECOND_QUARTILE" ? 2
        : day.contributionLevel === "THIRD_QUARTILE" || day.contributionLevel === "FOURTH_QUARTILE" ? 3
          : day.contributionCount === 0 ? 0
            : day.contributionCount >= 8 ? 3
              : day.contributionCount >= 4 ? 2 : 1);
    const cell = 12;
    const x = startX + week * 18 + weekday * 2;
    const y = 142 + weekday * 20 - level * 3;
    const z = level * 4;
    const fill = level ? config.colors.green[level] : config.colors.panelRaised;
    const shadow = square(x + 3, y + z + 4, cell, "#030712", index, { opacity: 0.8 });
    const side = `<path d="M${x} ${y + cell}l3 4h${cell}l-3 -4z" fill="${config.colors.green[Math.max(0, level - 1)]}" opacity=".72"/>`;
    const top = square(x, y, cell, fill, index, { depth: true, delay: index * 0.0045, duration: 7, glow: level === 3 });
    cells.push(`<g><title>${esc(day.date)} · ${day.contributionCount} contribution${day.contributionCount === 1 ? "" : "s"}</title>${shadow}${side}${top}</g>`);
  });
  const recentActive = days.filter((day) => day.contributionCount > 0).length;
  let svg = svgStart(1440, 350, "Isometric contribution terrain made from real GitHub contribution cells");
  svg += text(30, 66, "CONTRIBUTION WORLD / ACTIVITY BUILDS THE TERRAIN", { size: 19, fill: config.colors.text, weight: 700 });
  svg += text(30, 91, `${data.activity.totalContributions} contributions · ${recentActive} active days · ${data.period.from} to ${data.period.to}`, { size: 12, fill: config.colors.muted });
  svg += cells.join("");
  svg += legend(1120, 312, { cell: 11, gap: 5, label: "QUIET", suffix: "ACTIVE" });
  return svg + svgEnd();
}

function makeStreak(data) {
  const days = data.activity.days;
  const currentDates = new Set(data.activity.currentStreakDates);
  const longestDates = new Set(data.activity.longestStreakDates);
  const cells = [];
  const columns = Math.min(52, days.length);
  days.forEach((day, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = 56 + col * 24;
    const y = 119 + row * 20;
    const level = day.contributionCount >= 8 ? 3 : day.contributionCount >= 4 ? 2 : day.contributionCount > 0 ? 1 : 0;
    const fill = level ? config.colors.green[level] : config.colors.panelRaised;
    const outline = currentDates.has(day.date) ? config.colors.cyan
      : longestDates.has(day.date) ? config.colors.yellow : "none";
    cells.push(`<g><title>${esc(day.date)} · ${day.contributionCount} contributions${currentDates.has(day.date) ? " · current streak" : ""}${longestDates.has(day.date) ? " · longest streak" : ""}</title>
<rect x="${x}" y="${y}" width="17" height="13" rx="2" fill="${fill}" stroke="${outline}" stroke-width="${outline === "none" ? 0 : 2}">
<animate attributeName="opacity" values=".65;1;.75;1" dur="5s" begin="${((index * 0.018) % 3).toFixed(2)}s" repeatCount="indefinite"/>
</rect></g>`);
  });
  let svg = svgStart(1440, 330, "Real contribution streak path");
  svg += text(30, 66, "STREAK BUILD / REAL ACTIVE-DAY SEQUENCES", { size: 19, fill: config.colors.text, weight: 700 });
  svg += text(30, 91, "Current and longest streaks are calculated from GitHub calendar days; inactive days break a run.", { size: 12, fill: config.colors.muted });
  svg += cells.join("");
  svg += text(58, 293, `CURRENT STREAK  ${data.activity.currentStreak} DAYS`, { size: 14, fill: config.colors.cyan, weight: 700 });
  svg += text(370, 293, `LONGEST IN WINDOW  ${data.activity.longestStreak} DAYS`, { size: 14, fill: config.colors.yellow, weight: 700 });
  svg += square(980, 282, 12, config.colors.cyan, 1, { depth: true });
  svg += text(1000, 293, "CURRENT", { size: 10, fill: config.colors.muted });
  svg += square(1100, 282, 12, config.colors.yellow, 2, { depth: true });
  svg += text(1120, 293, "LONGEST", { size: 10, fill: config.colors.muted });
  return svg + svgEnd();
}

function repoByName(data, wanted) {
  return data.repositories.list.find((repo) => repo.name.toLowerCase() === wanted.toLowerCase()) || null;
}

function makeProjects(data) {
  const cardW = 674;
  const cardH = 191;
  const positions = [[26, 78], [738, 78], [26, 294], [738, 294]];
  let svg = svgStart(1440, 520, "Projects built from contribution squares");
  svg += text(30, 64, "PROJECT GRID / EACH BUILD STARTS AT THE CORNERS", { size: 19, fill: config.colors.text, weight: 700 });
  config.projects.forEach((project, index) => {
    const [x, y] = positions[index];
    const accent = palette[index % palette.length];
    const repo = repoByName(data, project.repo);
    svg += `<rect x="${x + 2}" y="${y + 3}" width="${cardW}" height="${cardH}" rx="7" fill="${config.colors.panel}" stroke="${config.colors.grid}"/>`;
    svg += squareBorder(x, y, cardW, cardH, { cell: 8, gap: 5, color: accent });
    svg += squareGlyph(x + 26, y + 25, ["11111", "10101", "11111", "10101", "11111"], { size: 5, gap: 2, fill: accent, startIndex: index * 32 });
    svg += text(x + 88, y + 41, project.name, { size: 18, fill: config.colors.text, weight: 800, letterSpacing: 1 });
    svg += text(x + 88, y + 63, project.theme, { size: 11, fill: accent, weight: 700, letterSpacing: 2 });
    svg += text(x + 26, y + 100, project.description, { size: 12, fill: config.colors.text });
    project.stack.forEach((technology, itemIndex) => {
      const tx = x + 26 + itemIndex * 142;
      svg += square(tx, y + 119, 8, palette[(index + itemIndex) % palette.length], index * 10 + itemIndex, { depth: true });
      svg += text(tx + 14, y + 129, technology, { size: 10, fill: config.colors.muted });
    });
    if (repo) {
      svg += `<a href="${esc(repo.url)}" target="_blank">`;
      svg += squareBorder(x + 26, y + 145, 172, 25, { cell: 6, gap: 3, color: accent });
      svg += text(x + 38, y + 163, `OPEN ${repo.name.toUpperCase()}`, { size: 9, fill: config.colors.text, weight: 700 });
      svg += `</a>`;
    } else {
      svg += text(x + 28, y + 163, "PORTFOLIO PROJECT · NO PUBLIC REPOSITORY LINK", { size: 9, fill: config.colors.muted });
    }
  });
  return svg + svgEnd();
}

function makeCertifications() {
  let svg = svgStart(1440, 355, "Certification and achievement square matrix");
  svg += text(30, 66, "LEARNING CORE / CERTIFICATION MATRIX", { size: 19, fill: config.colors.text, weight: 700 });
  const cx = 118;
  const cy = 190;
  config.certifications.forEach((credential, index) => {
    const col = index % 3;
    const row = Math.floor(index / 3);
    const x = 340 + col * 355;
    const y = 116 + row * 72;
    svg += `<path d="M${cx + 34} ${cy}L${x - 18} ${y - 5}" stroke="${config.colors.grid}" stroke-width="2" stroke-dasharray="3 5"/>`;
    svg += square(x - 18, y - 11, 11, palette[index % palette.length], index, { depth: true });
  });
  svg += squareGlyph(cx - 21, cy - 31, ["01110", "11011", "10101", "11011", "01110"], { size: 7, gap: 3, fill: config.colors.yellow });
  svg += text(cx, cy + 43, "LEARNING", { size: 11, fill: config.colors.yellow, weight: 700, anchor: "middle", letterSpacing: 2 });
  svg += text(cx, cy + 59, "CORE", { size: 11, fill: config.colors.yellow, weight: 700, anchor: "middle", letterSpacing: 2 });
  config.certifications.forEach((credential, index) => {
    const col = index % 3;
    const row = Math.floor(index / 3);
    const x = 340 + col * 355;
    const y = 116 + row * 72;
    svg += square(x, y - 7, 7, config.colors.panelRaised, index + 10, { delay: index * 0.16 });
    svg += square(x + 11, y - 7, 7, palette[index % palette.length], index + 20, { delay: index * 0.16 + 0.08 });
    svg += square(x + 22, y - 7, 7, config.colors.panelRaised, index + 30, { delay: index * 0.16 + 0.16 });
    svg += text(x + 34, y, credential, { size: 11, fill: config.colors.text });
  });
  return svg + svgEnd();
}

function makeLinks() {
  const links = [
    ["GITHUB", `https://github.com/${config.user}`, config.colors.green[3], "G"],
    ["LINKEDIN", config.linkedin, config.colors.blue, "L"],
    ["PORTFOLIO", config.portfolio, config.colors.violet, "P"],
    ["EMAIL", `mailto:${config.email}`, config.colors.magenta, "E"],
  ];
  let svg = svgStart(1440, 190, "Social links built from animated contribution squares");
  svg += text(30, 66, "CONNECTION GRID / OPEN A CHANNEL", { size: 19, fill: config.colors.text, weight: 700 });
  links.forEach(([label, url, accent, glyph], index) => {
    const x = 28 + index * 355;
    const y = 91;
    svg += `<a href="${esc(url)}" target="_blank">`;
    svg += squareBorder(x, y, 330, 67, { cell: 9, gap: 4, color: accent });
    svg += squareGlyph(x + 20, y + 16, ["111", "101", "111"], { size: 5, gap: 2, fill: accent, startIndex: index * 20 });
    svg += text(x + 70, y + 29, label, { size: 14, fill: config.colors.text, weight: 800, letterSpacing: 2 });
    svg += text(x + 70, y + 48, glyph === "E" ? config.email : new URL(url).hostname + new URL(url).pathname, { size: 9, fill: config.colors.muted });
    svg += `</a>`;
  });
  return svg + svgEnd();
}

function makeFooter(data, source) {
  let svg = svgStart(1440, 125, "Contribution-square system status footer");
  for (let i = 0; i < 58; i++) {
    const fill = palette[(i + Math.floor(i / 7)) % palette.length];
    svg += square(30 + i * 18, 53, 12, fill, i, { depth: true, delay: (i * 0.035).toFixed(2), duration: 5.5 });
  }
  svg += text(30, 96, "SYSTEM STATUS", { size: 10, fill: config.colors.muted, letterSpacing: 2 });
  svg += text(160, 96, "SQUARE GRID BUILT", { size: 12, fill: config.colors.emerald, weight: 800 });
  svg += square(336, 85, 10, config.colors.emerald, 1, { glow: true });
  svg += text(372, 96, `DATA ${source === "github" ? "FRESH" : "SAVED SNAPSHOT"} · ${new Date(data.retrievedAt).toISOString().slice(0, 10)}`, { size: 11, fill: config.colors.muted });
  return svg + svgEnd();
}

export async function generateAssets({ data, source = "github", outDir = OUT_DIR }) {
  await mkdir(outDir, { recursive: true });
  const visuals = [
    await makeHero(data),
    makeAbout(data),
    makeStack(data),
    makeStats(data),
    makeLanguages(data),
    makeContributions(data),
    makeStreak(data),
    makeProjects(data),
    makeCertifications(data),
    makeLinks(data),
    makeFooter(data, source),
  ];
  if (visuals.length !== outputFiles.length) throw new Error("Generated SVG list does not match configured output files");
  await Promise.all(visuals.map((svg, index) => writeFile(resolve(outDir, outputFiles[index]), svg)));
  return outputFiles;
}

async function main() {
  const { snapshot, source } = await loadProfileData();
  const generated = await generateAssets({ data: snapshot, source });
  console.log(`Generated ${generated.length} animated SVG assets from ${source} data for ${config.user}.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
