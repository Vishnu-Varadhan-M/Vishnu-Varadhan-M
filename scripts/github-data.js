import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { config } from "./config.js";

const API_URL = "https://api.github.com/graphql";
const CACHE_PATH = resolve("data/github-data.json");
const QUERY = `
  query ProfileData($login: String!, $cursor: String, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      repositories(
        first: 100
        after: $cursor
        privacy: PUBLIC
        ownerAffiliations: OWNER
        orderBy: { field: UPDATED_AT, direction: DESC }
      ) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes {
          name
          description
          url
          stargazerCount
          isFork
          languages(first: 100, orderBy: { field: SIZE, direction: DESC }) {
            edges { size node { name color } }
          }
        }
      }
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays { contributionCount date contributionLevel }
          }
        }
      }
    }
  }
`;

function getToken() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) return token;
  try {
    return execFileSync("gh", ["auth", "token"], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

function dateRange(now = new Date()) {
  const to = new Date(now);
  const from = new Date(to.getTime() - 365 * 24 * 60 * 60 * 1000);
  return { from: from.toISOString(), to: to.toISOString() };
}

async function graphql(token, variables) {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "user-agent": "contribution-square-profile",
    },
    body: JSON.stringify({ query: QUERY, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub GraphQL request failed (${response.status} ${response.statusText})`);
  }
  const body = await response.json();
  if (body.errors?.length) {
    throw new Error(`GitHub GraphQL error: ${body.errors.map((error) => error.message).join("; ")}`);
  }
  if (!body.data?.user) throw new Error(`GitHub user "${variables.login}" was not found`);
  return body.data.user;
}

function summarizeStreak(days) {
  const active = days.map((day) => day.contributionCount > 0);
  let longest = 0;
  let run = 0;
  for (const isActive of active) {
    run = isActive ? run + 1 : 0;
    longest = Math.max(longest, run);
  }

  let current = 0;
  let index = active.length - 1;
  if (index >= 0 && !active[index]) index--;
  const currentEnd = index;
  if (index >= 0 && active[index]) {
    while (index >= 0 && active[index]) {
      current++;
      index--;
    }
  }
  let longestEnd = -1;
  run = 0;
  for (let i = 0; i < active.length; i++) {
    run = active[i] ? run + 1 : 0;
    if (run === longest && longest > 0) longestEnd = i;
  }
  return {
    current,
    longest,
    currentDates: current ? days.slice(index + 1, currentEnd + 1).map((day) => day.date) : [],
    longestDates: longest ? days.slice(longestEnd - longest + 1, longestEnd + 1).map((day) => day.date) : [],
  };
}

function buildSnapshot(user, retrievedAt) {
  const repositories = user.repositories.nodes;
  const calendar = user.contributionsCollection.contributionCalendar;
  const days = calendar.weeks.flatMap((week) => week.contributionDays).sort((a, b) => a.date.localeCompare(b.date));
  if (days.length === 0) throw new Error("GitHub returned an empty contribution calendar");

  const dayTotal = days.reduce((sum, day) => sum + day.contributionCount, 0);
  if (dayTotal !== calendar.totalContributions) {
    throw new Error(`GitHub calendar total mismatch: ${calendar.totalContributions} total vs ${dayTotal} daily`);
  }

  const languageBytes = {};
  const languageColors = {};
  for (const repository of repositories) {
    for (const { size, node } of repository.languages.edges) {
      languageBytes[node.name] = (languageBytes[node.name] || 0) + size;
      if (node.color) languageColors[node.name] ||= node.color;
    }
  }

  const streaks = summarizeStreak(days);
  return {
    schemaVersion: 1,
    user: config.user,
    retrievedAt,
    period: { from: days[0].date, to: days.at(-1).date },
    activity: {
      totalContributions: calendar.totalContributions,
      activeDays: days.filter((day) => day.contributionCount > 0).length,
      totalCommitContributions: user.contributionsCollection.totalCommitContributions,
      totalPullRequestContributions: user.contributionsCollection.totalPullRequestContributions,
      totalIssueContributions: user.contributionsCollection.totalIssueContributions,
      currentStreak: streaks.current,
      longestStreak: streaks.longest,
      currentStreakDates: streaks.currentDates,
      longestStreakDates: streaks.longestDates,
      days,
    },
    repositories: {
      publicCount: user.repositories.totalCount,
      stars: repositories.reduce((sum, repository) => sum + repository.stargazerCount, 0),
      list: repositories.map((repository) => ({
        name: repository.name,
        description: repository.description || "",
        url: repository.url,
        stars: repository.stargazerCount,
        isFork: repository.isFork,
      })),
    },
    languages: { bytes: languageBytes, colors: languageColors },
  };
}

function validateSnapshot(snapshot) {
  const hasShape = snapshot?.schemaVersion === 1
    && snapshot?.user === config.user
    && Number.isInteger(snapshot?.activity?.totalContributions)
    && Array.isArray(snapshot?.activity?.days)
    && Array.isArray(snapshot?.repositories?.list)
    && snapshot?.languages?.bytes;
  if (!hasShape) return false;
  const dayTotal = snapshot.activity.days.reduce((sum, day) =>
    sum + (Number.isInteger(day.contributionCount) && day.contributionCount >= 0 ? day.contributionCount : Number.NaN), 0);
  return dayTotal === snapshot.activity.totalContributions
    && Object.values(snapshot.languages.bytes).every((bytes) => Number.isFinite(bytes) && bytes >= 0);
}

export async function fetchProfileData({ token = getToken(), now = new Date() } = {}) {
  if (!token) throw new Error("No GITHUB_TOKEN/GH_TOKEN is set and `gh auth token` is unavailable");
  const range = dateRange(now);
  const repositories = [];
  let cursor = null;
  let totalCount = 0;
  let collection = null;

  do {
    const user = await graphql(token, { login: config.user, cursor, ...range });
    totalCount = user.repositories.totalCount;
    repositories.push(...user.repositories.nodes);
    collection ||= user.contributionsCollection;
    cursor = user.repositories.pageInfo.hasNextPage ? user.repositories.pageInfo.endCursor : null;
  } while (cursor);

  if (repositories.length < totalCount) {
    throw new Error(`Repository pagination incomplete (${repositories.length} of ${totalCount})`);
  }
  return buildSnapshot({
    repositories: { totalCount, nodes: repositories },
    contributionsCollection: collection,
  }, now.toISOString());
}

export async function loadProfileData({ cachePath = CACHE_PATH, token, now } = {}) {
  try {
    const snapshot = await fetchProfileData({ token, now });
    await mkdir(dirname(cachePath), { recursive: true });
    await writeFile(cachePath, `${JSON.stringify(snapshot, null, 2)}\n`);
    return { snapshot, source: "github" };
  } catch (error) {
    let cached;
    try {
      cached = JSON.parse(await readFile(cachePath, "utf8"));
    } catch {
      throw new Error(`GitHub data unavailable and no saved snapshot exists: ${error.message}`, { cause: error });
    }
    if (!validateSnapshot(cached)) {
      throw new Error(`GitHub data unavailable and saved snapshot is invalid: ${error.message}`, { cause: error });
    }
    console.warn(`GitHub API unavailable; using saved public-data snapshot from ${cached.retrievedAt}: ${error.message}`);
    return { snapshot: cached, source: "cache" };
  }
}

export { summarizeStreak };
