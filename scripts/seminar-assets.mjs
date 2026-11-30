import { constants } from "node:fs";
import { access, copyFile, lstat, mkdir, readdir, rm, rmdir } from "node:fs/promises";
import { dirname, relative } from "node:path";

export function matchesSeminarId(record, id) {
  return record.id === id || (record.previousIds || []).includes(id);
}

export function seminarIdForDate(record, date) {
  const parsed = new Date(`${date}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error("Date must be a valid calendar date using YYYY-MM-DD.");
  }
  if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/.test(record.id)) {
    throw new Error(`Cannot migrate invalid seminar id: ${record.id}`);
  }
  return date + record.id.slice(10);
}

// Only URLs served from this content repository are treated as local assets.
export function seminarAssetPath(value) {
  let path = String(value || "");
  if (/^https?:\/\//i.test(path)) {
    const url = new URL(path);
    const repository = process.env.GITHUB_REPOSITORY || "vie-group/vie-group-content";
    const [owner, repo] = repository.split("/");
    if (url.hostname === `${owner}.github.io` && url.pathname.startsWith(`/${repo}/`)) {
      path = url.pathname.slice(repo.length + 2);
    } else if (url.hostname === "raw.githubusercontent.com" && url.pathname.startsWith(`/${repository}/`)) {
      path = url.pathname.split("/").slice(4).join("/");
    } else if (url.hostname === "github.com" && url.pathname.startsWith(`/${repository}/blob/`)) {
      path = url.pathname.split("/").slice(5).join("/");
    } else {
      return "";
    }
  }
  try {
    path = decodeURIComponent(path.replace(/^\/+/, ""));
  } catch {
    return "";
  }
  const parts = path.split("/");
  if (parts.length < 5 || parts[0] !== "assets" || parts[1] !== "seminars" || !/^\d{4}$/.test(parts[2])) return "";
  if (parts.some((part) => !part || part === "." || part === "..") || /[\\\0?#]/.test(path)) return "";
  return path;
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

async function filesUnder(dir) {
  if ((await lstat(dir)).isSymbolicLink()) throw new Error(`Cannot migrate symbolic link: ${dir}`);
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) files.push(...await filesUnder(path));
    else if (entry.isFile()) files.push(path);
    else throw new Error(`Cannot migrate non-regular asset: ${path}`);
  }
  return files;
}

function renameDates(path, dates, date) {
  for (const oldDate of dates) {
    if (oldDate === date) continue;
    for (const separator of ["-", "_", ""]) {
      path = path.replaceAll(oldDate.replaceAll("-", separator), date.replaceAll("-", separator));
    }
  }
  return path;
}

export async function migrateSeminarAssets(existing, nextId, date, rawLinks, items) {
  const targetDir = `assets/seminars/${date.slice(0, 4)}/${nextId}`;
  const aliases = existing.assetAliases || {};
  const resolveAlias = (value) => aliases[seminarAssetPath(value)] || value;
  const inputLinks = Object.fromEntries(Object.entries(rawLinks).map(([key, value]) => [key, resolveAlias(value)]));
  const existingPaths = Object.values(existing.links || {}).map(seminarAssetPath).filter(Boolean);
  const inputPaths = Object.values(inputLinks).map(seminarAssetPath).filter(Boolean);
  const ownDirs = new Set(existingPaths.map((path) => path.split("/").slice(0, 4).join("/")));
  const sourceDirs = new Set([...existingPaths, ...inputPaths].map((path) => path.split("/").slice(0, 4).join("/")));
  const otherPaths = items.filter((item) => item !== existing)
    .flatMap((item) => Object.values(item.links || {}).map(seminarAssetPath)).filter(Boolean);
  const dates = new Set([existing.date, existing.id.slice(0, 10), ...(existing.previousIds || []).map((id) => id.slice(0, 10))]);
  for (const dir of sourceDirs) {
    const datePrefix = dir.split("/")[3].match(/^\d{4}-\d{2}-\d{2}/)?.[0];
    if (datePrefix) dates.add(datePrefix);
  }

  const moves = new Map();
  const exclusiveDirs = new Set();
  for (const dir of sourceDirs) {
    const exclusive = ownDirs.has(dir) && !otherPaths.some((path) => path.startsWith(`${dir}/`));
    const paths = exclusive ? await filesUnder(dir) : [...new Set([...existingPaths, ...inputPaths].filter((path) => path.startsWith(`${dir}/`)))];
    if (exclusive && dir !== targetDir) exclusiveDirs.add(dir);
    for (const path of paths) {
      const target = `${targetDir}/${renameDates(relative(dir, path), dates, date)}`;
      if (path !== target) moves.set(path, target);
    }
  }

  // Validate every move before touching files; never merge colliding filenames.
  const destinations = new Set();
  for (const [from, to] of moves) {
    if (!(await lstat(from)).isFile()) throw new Error(`Cannot migrate non-regular asset: ${from}`);
    if (destinations.has(to) || await exists(to)) throw new Error(`Seminar asset destination already exists: ${to}`);
    destinations.add(to);
  }
  for (const [from, to] of moves) {
    await mkdir(dirname(to), { recursive: true });
    await copyFile(from, to, constants.COPYFILE_EXCL);
    console.log(`Migrated seminar asset: ${from} -> ${to}`);
  }
  for (const [from] of moves) {
    const dir = from.split("/").slice(0, 4).join("/");
    if (exclusiveDirs.has(dir) || dir === targetDir) await rm(from);
  }
  for (const dir of exclusiveDirs) {
    await rm(dir, { recursive: true });
    await rmdir(dirname(dir)).catch((error) => {
      if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes(error.code)) throw error;
    });
  }

  const remap = (value) => {
    const resolved = resolveAlias(value);
    const path = seminarAssetPath(resolved);
    return moves.get(path) || path || resolved;
  };
  return {
    links: Object.fromEntries(Object.entries(inputLinks).map(([key, value]) => [key, remap(value)])),
    existingLinks: Object.fromEntries(Object.entries(existing.links || {}).map(([key, value]) => [key, remap(value)])),
    assetAliases: {
      ...Object.fromEntries(Object.entries(aliases).map(([from, to]) => [from, remap(to)])),
      ...Object.fromEntries(moves)
    }
  };
}
