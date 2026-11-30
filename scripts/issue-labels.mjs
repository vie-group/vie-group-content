const labels = {
  "Date": ["日期"],
  "Speaker": ["报告人"],
  "Title": ["标题"],
  "Image URL": ["图片链接"],
  "Image Attachment": ["图片附件"],
  "Paper URL": ["论文链接"],
  "Paper Attachment": ["论文附件"],
  "Slides URL": ["幻灯片链接", "Slide URL"],
  "Slides Attachment": ["幻灯片附件", "Slide Attachment"],
  "Code URL": ["代码链接"],
  "Code Attachment": ["代码附件"],
  "Video URL": ["视频链接"],
  "Tags": ["标签"],
  "Abstract": ["摘要"],
  "Original Seminar ID": ["原始组会编号"],
  "Original Publication ID": ["原始论文编号"],
  "Original Seminar Issue Number": ["原始组会 Issue 编号", "原始组会提交编号"],
  "Seminar ID": ["组会编号"],
  "Operation": ["操作"],
  "Original Group": ["原始分组"],
  "Original Name": ["原始姓名"],
  "Target Group": ["目标分组"],
  "Name": ["姓名"],
  "Role": ["身份"],
  "Email": ["邮箱"],
  "Affiliation": ["单位"],
  "Address": ["地址"],
  "Year": ["年份"],
  "Degree": ["学位"],
  "Destination": ["去向"],
  "Profile URL": ["个人主页链接"],
  "Batch Changes": ["批量变更"],
  "Type": ["类型"],
  "Authors": ["作者"],
  "Venue": ["发表信息"],
  "Note": ["备注"],
  "PDF URL": ["PDF 链接", "文件链接"],
  "PDF Attachment": ["PDF 附件", "文件附件"],
  "Poster URL": ["海报链接"],
  "Poster Attachment": ["海报附件"],
  "Edit Note": ["编辑说明"],
  "Submission Note": ["提交说明"],
  "Reason": ["删除原因"],
  "How to submit": ["提交方法"],
  "How to edit": ["编辑方法"]
};

function token(value) {
  return String(value || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

const aliases = new Map();
for (const [english, translations] of Object.entries(labels)) {
  const key = token(english);
  for (const label of [english, ...translations]) aliases.set(token(label), key);
}

export function normalizeLabel(value) {
  const parts = String(value || "").split(/[/／|｜]/).map(token);
  // Prefer the explicit English label in old bilingual Issue Forms.
  const knownEnglish = parts.find((part) => /^[a-z0-9]+$/.test(part) && aliases.has(part));
  if (knownEnglish) return aliases.get(knownEnglish);
  const known = parts.find((part) => aliases.has(part));
  return known ? aliases.get(known) : token(value);
}
