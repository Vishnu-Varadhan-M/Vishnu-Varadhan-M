import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

export function parsePgm(source) {
  const tokens = source.replace(/#[^\n\r]*/g, " ").trim().split(/\s+/);
  if (tokens[0] !== "P2") throw new Error("Expected an ASCII PGM (P2) file");
  const width = Number(tokens[1]);
  const height = Number(tokens[2]);
  const maxValue = Number(tokens[3]);
  const rawPixels = tokens.slice(4).map(Number);
  if (width !== 40 || height !== 40) throw new Error(`Expected a 40x40 image; received ${width}x${height}`);
  if (!Number.isInteger(maxValue) || maxValue < 1 || maxValue > 65535) throw new Error("Invalid PGM maximum value");
  if (rawPixels.length !== width * height || rawPixels.some((pixel) => !Number.isInteger(pixel) || pixel < 0 || pixel > maxValue)) {
    throw new Error("PGM pixel data is incomplete or invalid");
  }
  return {
    width,
    height,
    cells: rawPixels.map((pixel) => Math.min(3, Math.round((pixel / maxValue) * 3))),
  };
}

async function main() {
  const [, , inputArg, outputArg = "assets/profile-grid.json"] = process.argv;
  if (!inputArg) throw new Error("Usage: node scripts/photo-to-grid.js <40x40-ascii.pgm> [output.json]");
  const input = resolve(inputArg);
  const output = resolve(outputArg);
  const grid = parsePgm(await readFile(input, "utf8"));
  await writeFile(output, `${JSON.stringify(grid)}\n`);
  console.log(`Created ${output} from a 40x40 luminance image.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
