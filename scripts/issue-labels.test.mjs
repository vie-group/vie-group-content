import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { normalizeLabel } from "./issue-labels.mjs";

test("Chinese, English, and bilingual labels map to the same fields", () => {
  for (const [english, chinese] of Object.entries({
    "Date": "日期", "Speaker": "报告人", "Title": "标题", "Image URL": "图片链接", "Image Attachment": "图片附件",
    "Paper URL": "论文链接", "Paper Attachment": "论文附件", "Slides URL": "幻灯片链接", "Slides Attachment": "幻灯片附件",
    "Original Seminar ID": "原始组会编号", "Original Publication ID": "原始论文编号",
    "Original Seminar Issue Number": "原始组会 Issue 编号", "Seminar ID": "组会编号",
    "Operation": "操作", "Original Group": "原始分组", "Original Name": "原始姓名", "Target Group": "目标分组",
    "Name": "姓名", "Role": "身份", "Email": "邮箱", "Affiliation": "单位", "Address": "地址",
    "Year": "年份", "Degree": "学位", "Destination": "去向", "Profile URL": "个人主页链接", "Batch Changes": "批量变更",
    "Type": "类型", "Authors": "作者", "Venue": "发表信息", "Note": "备注", "PDF URL": "PDF 链接", "PDF Attachment": "PDF 附件",
    "Poster URL": "海报链接", "Poster Attachment": "海报附件", "Code URL": "代码链接", "Code Attachment": "代码附件",
    "Video URL": "视频链接", "Tags": "标签", "Abstract": "摘要", "Edit Note": "编辑说明"
  })) {
    for (const value of [chinese, `${english} / ${chinese}`, `${chinese} / ${english}`]) {
      assert.equal(normalizeLabel(value), normalizeLabel(english), value);
    }
  }
  assert.equal(normalizeLabel("Slide Attachment / 幻灯片附件"), normalizeLabel("Slides Attachment"));
  assert.equal(normalizeLabel("Original Publication ID / 原始编号"), "originalpublicationid");
  assert.notEqual(normalizeLabel("自定义字段一"), normalizeLabel("自定义字段二"));
  assert.notEqual(normalizeLabel("自定义字段一"), "");
});

async function fixture(t, file, records) {
  const dir = await mkdtemp(join(tmpdir(), "vie-chinese-issue-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, "data"));
  await writeFile(join(dir, `data/${file}.json`), JSON.stringify(records));
  return dir;
}

async function apply(dir, script, body) {
  const path = join(dir, "issue.md");
  await writeFile(path, body);
  const result = spawnSync(process.execPath, [new URL(script, import.meta.url).pathname], {
    cwd: dir, env: { ...process.env, ISSUE_BODY_PATH: path, GITHUB_OUTPUT: join(dir, "output.txt") },
    encoding: "utf8", timeout: 20_000
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

test("Chinese team add and batch move update real JSON with unchanged enum values", async (t) => {
  const dir = await fixture(t, "team", { faculty: [], current: [], alumni: [] });
  await apply(dir, "team-issue-to-data.mjs", "### 操作\nadd\n### 目标分组\ncurrent\n### 姓名\n李文静\n### 身份\nMaster Student\n### 邮箱\nwenjing@example.org\n### 图片附件\n<!-- 将替换头像拖到此处；无需替换时保留此行。 -->\n");
  const added = JSON.parse(await readFile(join(dir, "data/team.json"), "utf8"));
  assert.equal(added.current[0].name, "李文静");
  assert.equal(added.current[0].role, "Master Student");
  assert.ok(!added.current[0].image);
  const changes = [{ operation: "update", originalGroup: "current", originalName: "李文静", targetGroup: "alumni", degree: "MS", year: "2026", destination: "北京大学" }];
  await apply(dir, "team-issue-to-data.mjs", `### 操作\nbatch\n### 批量变更\n${JSON.stringify(changes)}\n`);
  const moved = JSON.parse(await readFile(join(dir, "data/team.json"), "utf8"));
  assert.equal(moved.current.length, 0);
  assert.equal(moved.alumni[0].degree, "MS");
  assert.equal(moved.alumni[0].destination, "北京大学");
});

test("Chinese publication edit recognizes PDF and slide fields separately", async (t) => {
  const dir = await fixture(t, "publications", [{ id: "demo", year: 2025, type: "conference", title: "Old title", authors: "Old author", venue: "Old venue", links: {} }]);
  await apply(dir, "publication-issue-to-data.mjs", "### 原始论文编号\ndemo\n### 年份\n2026\n### 类型\njournal\n### 作者\n李文静\n### 标题\nHuman-Aligned IQA\n### 发表信息\nTPAMI\n### PDF 链接\nhttps://arxiv.org/pdf/2603.07119\n### 幻灯片链接\nhttps://example.org/slides.pptx\n### PDF 附件\n<!-- 无需替换时保留此行。 -->\n### 标签\nIQA, OCR\n");
  const [record] = JSON.parse(await readFile(join(dir, "data/publications.json"), "utf8"));
  assert.equal(record.authors, "李文静");
  assert.equal(record.links.pdf, "https://arxiv.org/pdf/2603.07119");
  assert.equal(record.links.slide, "https://example.org/slides.pptx");
  assert.deepEqual(record.tags, ["IQA", "OCR"]);
});
