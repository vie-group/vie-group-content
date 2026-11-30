import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const scripts = dirname(fileURLToPath(import.meta.url));
const source = {
  type: "github-issue",
  repository: "vie-group/vie-group-content",
  issueNumber: 42,
  issueUrl: "https://github.com/vie-group/vie-group-content/issues/42",
  author: "submitter"
};
const original = {
  id: "2026-11-30-demo",
  date: "2026-11-30",
  speaker: "Speaker",
  title: "Demo",
  abstract: "Original abstract",
  links: {
    image: "assets/seminars/2026/2026-11-30-demo/image.jpg",
    slides: "assets/seminars/2026/2026-11-30-demo/slides.pptx",
    paper: "https://arxiv.org/pdf/2603.07119"
  },
  tags: ["IQA"],
  source
};

async function fixture(t, records = [original]) {
  const dir = await mkdtemp(join(tmpdir(), "vie-seminar-edit-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, "data"));
  const json = async (path, value) => writeFile(join(dir, path), `${JSON.stringify(value, null, 2)}\n`);
  await json("data/seminars.json", records);
  for (const record of records) {
    for (const [kind, path] of Object.entries(record.links)) {
      if (!path.startsWith("assets/")) continue;
      await mkdir(dirname(join(dir, path)), { recursive: true });
      await writeFile(join(dir, path), `${kind} bytes`);
    }
  }
  return {
    dir,
    json,
    records: async () => JSON.parse(await readFile(join(dir, "data/seminars.json"), "utf8")),
    bytes: (path) => readFile(join(dir, path), "utf8"),
    exists: (path) => access(join(dir, path)).then(() => true, () => false),
    put: async (path, content) => {
      await mkdir(dirname(join(dir, path)), { recursive: true });
      await writeFile(join(dir, path), content);
    }
  };
}

function issue(record, changes = {}) {
  const data = { ...record, ...changes };
  const fields = {
    "Original Seminar ID / 原始编号": data.id,
    "Date / 日期": data.date,
    "Speaker / 报告人": data.speaker,
    "Title / 标题": data.title,
    "Image URL / 图片链接": data.links.image || "",
    "Slides URL / 幻灯片链接": data.links.slides || "",
    "Paper URL / 论文链接": data.links.paper || "",
    "Code URL": data.links.code || "",
    "Video URL": data.links.video || "",
    "Tags": data.tags?.join(", ") || "",
    "Abstract": data.abstract || "",
    ...(changes.fields || {})
  };
  return Object.entries(fields).map(([label, value]) => `### ${label}\n${value}\n`).join("\n");
}

async function run(f, script, command, body, env = {}, imports = []) {
  const path = join(f.dir, "issue.md");
  await writeFile(path, body);
  return spawnSync(process.execPath, [
    ...imports.flatMap((path) => ["--import", path]),
    join(scripts, script), ...command
  ], {
    cwd: f.dir,
    env: {
      ...process.env,
      ISSUE_BODY_PATH: path,
      DELETE_ISSUE_BODY_PATH: path,
      ISSUE_NUMBER: "100",
      ISSUE_AUTHOR: "editor",
      ISSUE_URL: "https://github.com/vie-group/vie-group-content/issues/100",
      GITHUB_REPOSITORY: source.repository,
      GITHUB_OUTPUT: join(f.dir, "output.txt"),
      ...env
    },
    encoding: "utf8",
    timeout: 20_000
  });
}

async function edit(f, record, changes, options = {}) {
  const result = await run(f, "issue-form-to-data.mjs", ["edit"], issue(record, changes), options.env, options.imports);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return (await f.records()).find((item) => item.source?.issueNumber === record.source?.issueNumber);
}

test("cross-year edit migrates all files and date formats, preserves bytes, and builds valid RSS", async (t) => {
  const record = structuredClone(original);
  const oldDir = dirname(record.links.image);
  record.links.slides = `${oldDir}/slides-2026-11-30.pptx`;
  record.links.paper = `${oldDir}/2026_11_30/paper20261130.pdf`;
  const f = await fixture(t, [record]);
  await f.put(`${oldDir}/unused-2026-11-30.txt`, "unreferenced bytes");
  const next = await edit(f, record, { date: "2027-01-08" });
  const newDir = "assets/seminars/2027/2027-01-08-demo";
  assert.equal(next.id, "2027-01-08-demo");
  assert.deepEqual(next.source, source);
  assert.deepEqual(next.previousIds, [record.id]);
  assert.equal(next.links.slides, `${newDir}/slides-2027-01-08.pptx`);
  assert.equal(next.links.paper, `${newDir}/2027_01_08/paper20270108.pdf`);
  assert.equal(await f.bytes(next.links.slides), "slides bytes");
  assert.equal(await f.bytes(next.links.paper), "paper bytes");
  assert.equal(await f.bytes(`${newDir}/unused-2027-01-08.txt`), "unreferenced bytes");
  assert.equal(await f.exists(oldDir), false);
  assert.equal(await f.exists("assets/seminars/2026"), false);
  assert.equal(next.assetAliases[record.links.slides], next.links.slides);

  await f.json("content.config.json", JSON.parse(await readFile(join(scripts, "../content.config.json"), "utf8")));
  await f.json("data/site.json", { name: "VIE", repository: source.repository, url: "https://vie-group.github.io/" });
  for (const name of ["news", "publications", "activities", "activity-details"]) await f.json(`data/${name}.json`, []);
  await f.json("data/team.json", { faculty: [], current: [], alumni: [] });
  const rss = await run(f, "generate-rss.mjs", [], "");
  assert.equal(rss.status, 0, rss.stderr);
  const xml = await f.bytes("rss.xml");
  assert.ok(xml.includes("seminar:2027-01-08-demo"));
  assert.ok(xml.includes("Fri, 08 Jan 2027 12:00:00 GMT"));
  const validation = await run(f, "validate-content.mjs", [], "");
  assert.equal(validation.status, 0, validation.stderr);
});

test("old ID and old paths remain usable on retries, repeated edits, and date reversions", async (t) => {
  const f = await fixture(t);
  const first = await edit(f, original, { date: "2026-11-27" });
  const retry = await edit(f, original, { date: "2026-11-27" });
  assert.deepEqual(retry, first);
  const second = await edit(f, original, { date: "2027-02-01" });
  assert.equal(second.links.image, "assets/seminars/2027/2027-02-01-demo/image.jpg");
  assert.equal(second.links.paper, original.links.paper);
  assert.equal(second.assetAliases[original.links.image], second.links.image);
  assert.equal(await f.exists(dirname(first.links.image)), false);
  const reverted = await edit(f, original, { date: original.date });
  assert.equal(reverted.id, original.id);
  assert.ok(!reverted.previousIds.includes(reverted.id));
  assert.equal(reverted.links.slides, original.links.slides);
  assert.equal(await f.exists(dirname(second.links.image)), false);
  assert.equal((await f.records()).length, 1);
});

test("ID collision fails before moving files or modifying data", async (t) => {
  const conflicting = { ...structuredClone(original), id: "2027-01-08-demo", date: "2027-01-08", links: {}, source: { ...source, issueNumber: 43 } };
  const f = await fixture(t, [original, conflicting]);
  const before = await f.bytes("data/seminars.json");
  const result = await run(f, "issue-form-to-data.mjs", ["edit"], issue(original, { date: conflicting.date }));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /id already exists/);
  assert.equal(await f.bytes("data/seminars.json"), before);
  assert.equal(await f.bytes(original.links.image), "image bytes");
});

test("file collision fails without overwriting either file", async (t) => {
  const f = await fixture(t);
  const target = "assets/seminars/2027/2027-01-08-demo/image.jpg";
  await f.put(target, "unrelated bytes");
  const before = await f.bytes("data/seminars.json");
  const result = await run(f, "issue-form-to-data.mjs", ["edit"], issue(original, { date: "2027-01-08" }));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /destination already exists/);
  assert.equal(await f.bytes(target), "unrelated bytes");
  assert.equal(await f.bytes(original.links.image), "image bytes");
  assert.equal(await f.bytes("data/seminars.json"), before);
});

test("shared assets are copied and clearing them preserves the other seminar", async (t) => {
  const other = { ...structuredClone(original), id: "2026-11-29-other", date: "2026-11-29", links: { image: original.links.image }, source: { ...source, issueNumber: 43 } };
  const f = await fixture(t, [original, other]);
  const next = await edit(f, original, { date: "2027-01-08" });
  assert.equal(await f.bytes(other.links.image), "image bytes");
  assert.equal(await f.bytes(next.links.image), "image bytes");
  assert.deepEqual((await f.records()).find((item) => item.id === other.id), other);
  const cleared = await edit(f, next, { links: { paper: original.links.paper } });
  assert.equal(await f.exists(next.links.slides), false);
  assert.ok(!cleared.assetAliases);
  assert.equal(await f.exists(other.links.image), true);
});

test("old mismatched directories and content-repository URLs migrate to the canonical directory", async (t) => {
  const record = { ...structuredClone(original), id: "2026-10-18-demo", date: "2026-10-18" };
  const oldDir = "assets/seminars/2026/2026-10-16-Demo";
  const local = { image: `${oldDir}/image.jpg`, slides: `${oldDir}/slides-2026-10-16.pptx`, paper: `${oldDir}/paper.pdf` };
  const f = await fixture(t, [{ ...record, links: local }]);
  record.links = {
    image: `https://vie-group.github.io/vie-group-content/${local.image}`,
    slides: `https://github.com/vie-group/vie-group-content/blob/main/${local.slides}`,
    paper: `https://raw.githubusercontent.com/vie-group/vie-group-content/main/${local.paper}`
  };
  await f.json("data/seminars.json", [record]);
  const next = await edit(f, record, { date: "2026-10-23" });
  assert.equal(next.links.slides, "assets/seminars/2026/2026-10-23-demo/slides-2026-10-23.pptx");
  assert.equal(await f.exists(oldDir), false);
  assert.equal(await f.bytes(next.links.paper), "paper bytes");
  const fullUrlEdit = await edit(f, next, {
    links: { ...next.links, image: `https://vie-group.github.io/vie-group-content/${next.links.image}` }
  });
  assert.equal(fullUrlEdit.links.image, next.links.image);
  assert.equal(fullUrlEdit.assetAliases[local.image], next.links.image);
});

test("title-only edits keep the ID and local paths; legacy and external URLs stay unchanged", async (t) => {
  const record = { ...structuredClone(original), links: { ...original.links, code: "media/ppt/2026-11-30.zip", video: "https://example.org/2026-11-30.mp4" } };
  const f = await fixture(t, [record]);
  const next = await edit(f, record, { title: "Updated title" });
  assert.equal(next.id, original.id);
  assert.deepEqual(next.links, record.links);
  assert.ok(!next.previousIds);
  const dated = await edit(f, next, { date: "2027-01-08" });
  assert.equal(dated.links.code, record.links.code);
  assert.equal(dated.links.video, record.links.video);
});

test("date edit plus replacement download prunes the superseded migrated file", async (t) => {
  const f = await fixture(t);
  const mock = join(f.dir, "mock-fetch.mjs");
  await writeFile(mock, 'globalThis.fetch = async () => new Response("replacement PDF bytes", {headers: {"content-type": "application/pdf"}});\n');
  const next = await edit(f, original, {
    date: "2027-01-08",
    fields: { "Slides Attachment": "https://github.com/user-attachments/files/123/replacement.pdf" }
  }, { imports: [mock] });
  assert.equal(next.links.slides, "assets/seminars/2027/2027-01-08-demo/slides.pdf");
  assert.equal(await f.bytes(next.links.slides), "replacement PDF bytes");
  assert.equal(await f.exists("assets/seminars/2027/2027-01-08-demo/slides.pptx"), false);
  assert.equal(await f.exists(dirname(original.links.slides)), false);
  assert.ok(!(original.links.slides in next.assetAliases));
});

test("reopening the original submission after editing cannot duplicate or revert the record", async (t) => {
  const f = await fixture(t);
  const next = await edit(f, original, { date: "2027-01-08" });
  const result = await run(f, "issue-form-to-data.mjs", ["seminar"], issue(original), {
    ISSUE_NUMBER: "42", ISSUE_AUTHOR: source.author, ISSUE_URL: source.issueUrl
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(await f.records(), [next]);
});

test("deletion accepts the current or old ID and verifies the original submission", async (t) => {
  for (const useOldId of [false, true]) {
    await t.test(useOldId ? "old ID" : "current ID", async (t) => {
      const f = await fixture(t);
      const next = await edit(f, original, { date: "2027-01-08" });
      const originalBody = join(f.dir, "original.md");
      await writeFile(originalBody, issue(original));
      if (!useOldId) {
        const denied = await run(f, "delete-seminar-from-issue.mjs", ["delete"], `### Seminar ID\n${next.id}\n`, {
          ORIGINAL_ISSUE_BODY_PATH: originalBody, ORIGINAL_ISSUE_NUMBER: "41"
        });
        assert.notEqual(denied.status, 0);
        assert.match(denied.stderr, /not #41/);
        assert.deepEqual(await f.records(), [next]);
        assert.equal(await f.exists(next.links.image), true);
      }
      const result = await run(f, "delete-seminar-from-issue.mjs", ["delete"],
        `### Seminar ID\n${useOldId ? original.id : next.id}\n`,
        {
          ORIGINAL_ISSUE_BODY_PATH: originalBody,
          ORIGINAL_ISSUE_NUMBER: "42",
          ORIGINAL_ISSUE_AUTHOR: source.author,
          ORIGINAL_ISSUE_REPOSITORY: source.repository
        });
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(await f.records(), []);
      assert.equal(await f.exists(dirname(next.links.image)), false);
      assert.equal(await f.exists(dirname(original.links.image)), false);
    });
  }
});

test("a previous ID cannot be reused by a different submission", async (t) => {
  const f = await fixture(t);
  await edit(f, original, { date: "2027-01-08" });
  const result = await run(f, "issue-form-to-data.mjs", ["seminar"], issue(original), { ISSUE_NUMBER: "999", ISSUE_AUTHOR: "new-submitter" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /reserved by a previous date edit/);
  assert.equal((await f.records()).length, 1);
});

test("Chinese seminar submission, date edit, and delete work through the actual parsers", async (t) => {
  const f = await fixture(t, []);
  const submitted = await run(f, "issue-form-to-data.mjs", ["seminar"],
    "### 日期\n2026-11-30\n### 报告人\n李文静\n### 标题\nDemo\n### 图片链接\nhttps://example.org/cover.jpg\n### 论文链接\nhttps://arxiv.org/pdf/2603.07119\n### 幻灯片链接\nhttps://example.org/slides.pptx\n### 标签\nIQA, OCR\n",
    { ISSUE_NUMBER: "42", ISSUE_AUTHOR: source.author, ISSUE_URL: source.issueUrl });
  assert.equal(submitted.status, 0, submitted.stderr);
  const [record] = await f.records();
  assert.equal(record.speaker, "李文静");
  assert.equal(record.links.paper, "https://arxiv.org/pdf/2603.07119");
  const edited = await run(f, "issue-form-to-data.mjs", ["edit"],
    `### 原始组会编号\n${record.id}\n### 日期\n2027-01-08\n### 报告人\n李文静\n### 标题\nDemo\n### 图片链接\nhttps://example.org/cover.jpg\n### 论文链接\n${record.links.paper}\n### 幻灯片链接\n${record.links.slides}\n`);
  assert.equal(edited.status, 0, edited.stderr);
  const [next] = await f.records();
  assert.equal(next.id, "2027-01-08-demo");
  assert.equal(next.links.slides, record.links.slides);
  const originalBody = join(f.dir, "original.md");
  await writeFile(originalBody, "### 日期\n2026-11-30\n### 标题\nDemo\n");
  const deleted = await run(f, "delete-seminar-from-issue.mjs", ["delete"],
    `### 原始组会 Issue 编号\n42\n### 组会编号\n${next.id}\n`, {
      ORIGINAL_ISSUE_BODY_PATH: originalBody, ORIGINAL_ISSUE_NUMBER: "42", ORIGINAL_ISSUE_AUTHOR: source.author,
      ORIGINAL_ISSUE_REPOSITORY: source.repository
    });
  assert.equal(deleted.status, 0, deleted.stderr);
  assert.deepEqual(await f.records(), []);
});
