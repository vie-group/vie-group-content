import { access, readFile } from "node:fs/promises";

const files = [
  "data/site.json",
  "data/news.json",
  "data/team.json",
  "data/publications.json",
  "data/seminars.json",
  "data/activities.json",
  "data/activity-details.json"
];

function fail(message) {
  throw new Error(message);
}

function isIsoDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function requireString(item, key, label) {
  if (!item[key] || typeof item[key] !== "string") {
    fail(`${label} is missing string field "${key}".`);
  }
}

function checkUnique(items, label) {
  const seen = new Set();
  for (const item of items) {
    requireString(item, "id", label);
    if (seen.has(item.id)) fail(`${label} has duplicate id: ${item.id}`);
    seen.add(item.id);
  }
}

function collectOwnedAssetLinks(value, links = []) {
  if (Array.isArray(value)) {
    value.forEach((item) => collectOwnedAssetLinks(item, links));
  } else if (value && typeof value === "object") {
    Object.values(value).forEach((item) => collectOwnedAssetLinks(item, links));
  } else if (typeof value === "string" && value.startsWith("assets/")) {
    links.push(value);
  }
  return links;
}

function checkLinksObject(links, label) {
  if (!links) return;
  if (typeof links !== "object" || Array.isArray(links)) fail(`${label} links must be an object.`);
  for (const [key, value] of Object.entries(links)) {
    if (!value) continue;
    if (typeof value !== "string") fail(`${label} links.${key} must be a string.`);
    if (!/^(https?:\/\/|mailto:|\/?assets\/|\/?media\/)/i.test(value)) {
      fail(`${label} links.${key} must be http(s), mailto, assets/, or media/: ${value}`);
    }
  }
}

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

const data = Object.fromEntries(
  await Promise.all(
    files.map(async (file) => {
      const value = JSON.parse(await readFile(file, "utf8"));
      return [file, value];
    })
  )
);
const config = JSON.parse(await readFile("content.config.json", "utf8"));

if (config.schemaVersion !== 1) fail("content.config.json schemaVersion must be 1.");
if (config.websiteRepository !== "vie-group/vie-group.github.io") {
  fail("content.config.json websiteRepository must be vie-group/vie-group.github.io.");
}
if (config.contentRepository !== "vie-group/vie-group-content") {
  fail("content.config.json contentRepository must be vie-group/vie-group-content.");
}
if (!String(config.publicBaseUrl || "").startsWith("https://vie-group.github.io/vie-group-content/")) {
  fail("content.config.json publicBaseUrl must use https://vie-group.github.io/vie-group-content/.");
}
if (!String(config.rssUrl || "").startsWith("https://vie-group.github.io/vie-group-content/")) {
  fail("content.config.json rssUrl must use https://vie-group.github.io/vie-group-content/.");
}
const rss = await readFile("rss.xml", "utf8");
if (!rss.includes(config.rssUrl)) {
  fail("rss.xml must use content.config.json rssUrl as its self URL.");
}

if (!data["data/site.json"].name || !data["data/site.json"].repository) {
  fail("data/site.json must include name and repository.");
}

for (const [file, value] of Object.entries(data)) {
  if (file !== "data/site.json" && !Array.isArray(value) && file !== "data/team.json") {
    fail(`${file} must be a JSON array.`);
  }
}

const publications = data["data/publications.json"];
checkUnique(publications, "publication");
for (const item of publications) {
  requireString(item, "title", "publication");
  requireString(item, "authors", "publication");
  requireString(item, "venue", "publication");
  if (!Number.isInteger(item.year)) fail(`publication ${item.id} has invalid year.`);
  if (!["conference", "journal", "dataset"].includes(item.type)) {
    fail(`publication ${item.id} has invalid type.`);
  }
  checkLinksObject(item.links, `publication ${item.id}`);
}

const seminars = data["data/seminars.json"];
checkUnique(seminars, "seminar");
const seminarIds = new Set(seminars.map((item) => item.id));
for (const item of seminars) {
  requireString(item, "title", "seminar");
  requireString(item, "speaker", "seminar");
  if (!isIsoDate(item.date)) fail(`seminar ${item.id} must use YYYY-MM-DD date.`);
  if (!item.id.startsWith(`${item.date}-`)) fail(`seminar ${item.id} id must start with its current date.`);
  if (item.previousIds !== undefined) {
    if (!Array.isArray(item.previousIds)) fail(`seminar ${item.id} previousIds must be an array.`);
    for (const id of item.previousIds) {
      if (typeof id !== "string" || !/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/.test(id)) {
        fail(`seminar ${item.id} has invalid previous id: ${id}`);
      }
      if (seminarIds.has(id)) fail(`seminar has duplicate current/previous id: ${id}`);
      seminarIds.add(id);
    }
  }
  checkLinksObject(item.links, `seminar ${item.id}`);
  if (item.assetAliases !== undefined) {
    if (!item.assetAliases || typeof item.assetAliases !== "object" || Array.isArray(item.assetAliases)) {
      fail(`seminar ${item.id} assetAliases must be an object.`);
    }
    const retained = new Set(Object.values(item.links || {}));
    for (const [from, to] of Object.entries(item.assetAliases)) {
      if (!from.startsWith("assets/seminars/") || typeof to !== "string" || !retained.has(to)) {
        fail(`seminar ${item.id} has invalid or stale asset alias: ${from}`);
      }
    }
  }
  if (item.source) {
    if (typeof item.source !== "object") fail(`seminar ${item.id} source must be an object.`);
    if (item.source.repository && typeof item.source.repository !== "string") {
      fail(`seminar ${item.id} source.repository must be a string.`);
    }
    if (item.source.issueNumber && !Number.isInteger(item.source.issueNumber)) {
      fail(`seminar ${item.id} source.issueNumber must be an integer.`);
    }
    if (item.source.author && typeof item.source.author !== "string") {
      fail(`seminar ${item.id} source.author must be a string.`);
    }
  }
}

for (const item of data["data/news.json"]) {
  if (!isIsoDate(item.date)) fail(`news item must use YYYY-MM-DD date: ${item.text}`);
  requireString(item, "text", "news item");
}

for (const item of data["data/activities.json"]) {
  if (!isIsoDate(item.date)) fail(`activity item must use YYYY-MM-DD date: ${item.title}`);
  requireString(item, "title", "activity");
}

const activityDetails = data["data/activity-details.json"];
checkUnique(activityDetails, "activity detail");
for (const item of activityDetails) {
  requireString(item, "legacyId", "activity detail");
  requireString(item, "title", "activity detail");
  requireString(item, "detailText", "activity detail");
  if (!isIsoDate(item.date)) fail(`activity detail ${item.id} must use YYYY-MM-DD date.`);
  if (!Array.isArray(item.images)) fail(`activity detail ${item.id} images must be an array.`);
}

const team = data["data/team.json"];
const teamEmails = new Map();
for (const group of ["faculty", "current", "alumni"]) {
  if (!Array.isArray(team[group])) fail(`team.${group} must be an array.`);
  for (const person of team[group]) {
    requireString(person, "name", `team.${group} person`);
    if (person.image && typeof person.image !== "string") fail(`team.${group} ${person.name} image must be a string.`);
    if (person.profileUrl && typeof person.profileUrl !== "string") {
      fail(`team.${group} ${person.name} profileUrl must be a string.`);
    }
    const email = normalizeEmail(person.email);
    if (email) {
      const previous = teamEmails.get(email);
      if (previous) fail(`team has duplicate email ${person.email}: ${previous} and ${group}/${person.name}`);
      teamEmails.set(email, `${group}/${person.name}`);
    }
  }
}

const ownedAssetLinks = new Set([
  ...collectOwnedAssetLinks(publications),
  ...collectOwnedAssetLinks(seminars),
  ...collectOwnedAssetLinks(activityDetails),
  ...collectOwnedAssetLinks(team)
]);
for (const link of ownedAssetLinks) {
  await access(link).catch(() => fail(`Missing owned asset referenced by data: ${link}`));
}

console.log("All content data files are valid.");
