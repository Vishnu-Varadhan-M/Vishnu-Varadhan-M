import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { outputFiles } from "./config.js";
import { generateAssets } from "./generate.js";
import { allocateLanguageSquares } from "./grid.js";
import { fetchProfileData, loadProfileData, summarizeStreak } from "./github-data.js";
import { parsePgm } from "./photo-to-grid.js";

function fakeGraphQLResponse() {
  const days = [
    { date: "2026-01-01", contributionCount: 1, contributionLevel: "FIRST_QUARTILE" },
    { date: "2026-01-02", contributionCount: 2, contributionLevel: "SECOND_QUARTILE" },
    { date: "2026-01-03", contributionCount: 0, contributionLevel: "NONE" },
  ];
  return {
    data: {
      user: {
        repositories: {
          totalCount: 1,
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [{
            name: "Example",
            description: "Test repository",
            url: "https://github.com/Vishnu-Varadhan-M/Example",
            stargazerCount: 3,
            isFork: false,
            languages: {
              edges: [
                { size: 75, node: { name: "Python", color: "#3572A5" } },
                { size: 25, node: { name: "TypeScript", color: "#3178c6" } },
              ],
            },
          }],
        },
        contributionsCollection: {
          totalCommitContributions: 8,
          totalPullRequestContributions: 2,
          totalIssueContributions: 1,
          contributionCalendar: {
            totalContributions: 3,
            weeks: [{ contributionDays: days }],
          },
        },
      },
    },
  };
}

test("language allocation produces exactly 100 cells and handles empty data", () => {
  const allocations = allocateLanguageSquares({ Python: 75, TypeScript: 25 });
  assert.equal(allocations.reduce((sum, item) => sum + item.cells, 0), 100);
  assert.deepEqual(allocateLanguageSquares({}), []);
});

test("optional portrait conversion maps a 40x40 luminance image to four square intensities", () => {
  const pixels = Array.from({ length: 1600 }, (_, index) => index % 4 * 5).join(" ");
  const portrait = parsePgm(`P2\n# 40 by 40 grayscale input\n40 40\n15\n${pixels}`);
  assert.equal(portrait.cells.length, 1600);
  assert.deepEqual(portrait.cells.slice(0, 4), [0, 1, 2, 3]);
  assert.throws(() => parsePgm("P2\n2 2\n3\n0 1 2 3"), /Expected a 40x40/);
});

test("streak calculation uses consecutive contribution days", () => {
  const days = [
    { date: "2026-01-01", contributionCount: 1 },
    { date: "2026-01-02", contributionCount: 1 },
    { date: "2026-01-03", contributionCount: 0 },
    { date: "2026-01-04", contributionCount: 1 },
    { date: "2026-01-05", contributionCount: 1 },
    { date: "2026-01-06", contributionCount: 0 },
  ];
  assert.deepEqual(summarizeStreak(days), {
    current: 2,
    longest: 2,
    currentDates: ["2026-01-04", "2026-01-05"],
    longestDates: ["2026-01-04", "2026-01-05"],
  });
});

test("GitHub snapshot preserves real totals, stars, languages, and streak data", async (t) => {
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => fakeGraphQLResponse(),
  }));
  const snapshot = await fetchProfileData({
    token: "test-token",
    now: new Date("2026-01-04T12:00:00.000Z"),
  });
  assert.equal(snapshot.activity.totalContributions, 3);
  assert.equal(snapshot.activity.totalCommitContributions, 8);
  assert.equal(snapshot.activity.activeDays, 2);
  assert.equal(snapshot.repositories.publicCount, 1);
  assert.equal(snapshot.repositories.stars, 3);
  assert.equal(snapshot.languages.bytes.Python, 75);
});

test("data loader falls back to the last valid snapshot on API failure", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "square-profile-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const cachePath = path.join(directory, "github-data.json");
  const snapshot = {
    schemaVersion: 1,
    user: "Vishnu-Varadhan-M",
    retrievedAt: "2026-01-01T00:00:00.000Z",
    period: { from: "2025-01-01", to: "2026-01-01" },
    activity: { totalContributions: 1, days: [{ date: "2026-01-01", contributionCount: 1 }] },
    repositories: { list: [] },
    languages: { bytes: {} },
  };
  await writeFile(cachePath, JSON.stringify(snapshot));
  t.mock.method(globalThis, "fetch", async () => {
    throw new Error("temporary network failure");
  });
  const loaded = await loadProfileData({ cachePath, token: "test-token" });
  assert.equal(loaded.source, "cache");
  assert.equal(loaded.snapshot.retrievedAt, snapshot.retrievedAt);
  await readFile(cachePath, "utf8");
});

test("asset generator emits every configured, self-contained animated SVG", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "square-assets-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => fakeGraphQLResponse(),
  }));
  const data = await fetchProfileData({ token: "test-token", now: new Date("2026-01-04T12:00:00.000Z") });
  await generateAssets({ data, outDir: directory });
  for (const filename of outputFiles) {
    const svg = await readFile(path.join(directory, filename), "utf8");
    assert.match(svg, /<svg\b/);
    assert.match(svg, /<animate\b/);
    assert.match(svg, /Vishnu-Varadhan-M|contribution/i);
  }
  const languages = await readFile(path.join(directory, "languages.svg"), "utf8");
  assert.equal((languages.match(/% of detected public-code bytes/g) || []).length, 100);
});
