"use strict";

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function diffVersions(oldText = "", newText = "") {
  const a = String(oldText).split(/\r?\n/);
  const b = String(newText).split(/\r?\n/);
  const diff = [];
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i++) {
    if (i < a.length && i < b.length) {
      if (a[i] === b[i]) {
        diff.push({ type: "same", line: a[i] });
      } else {
        diff.push({ type: "removed", line: a[i] });
        diff.push({ type: "added", line: b[i] });
      }
    } else if (i < a.length) {
      diff.push({ type: "removed", line: a[i] });
    } else {
      diff.push({ type: "added", line: b[i] });
    }
  }
  return diff;
}

function exportMarkdown(doc, version) {
  const title = doc.title || doc.type || "Documentation";
  const ver = version?.versionNumber || doc.version || 1;
  const date = new Date(version?.createdAt || doc.updatedAt || Date.now()).toISOString();
  const content = version?.content ?? doc.content ?? "";
  return `# ${title}\n\n- Version: ${ver}\n- Generated: ${date}\n\n---\n\n${content}\n`;
}

function exportHtml(doc, version) {
  const title = escapeHtml(doc.title || doc.type || "Documentation");
  const ver = version?.versionNumber || doc.version || 1;
  const date = new Date(version?.createdAt || doc.updatedAt || Date.now()).toISOString();
  const content = escapeHtml(version?.content ?? doc.content ?? "");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${title} (v${ver})</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; max-width: 820px; margin: 2rem auto; padding: 0 1rem; line-height: 1.6; color: #0f172a; }
  pre { background: #f1f5f9; padding: 1rem; border-radius: 6px; overflow-x: auto; white-space: pre-wrap; }
  @media print { body { margin: 0; } }
</style>
</head>
<body>
  <h1>${title}</h1>
  <p><strong>Version:</strong> ${ver} &middot; <strong>Date:</strong> ${date}</p>
  <hr />
  <pre>${content}</pre>
</body>
</html>`;
}

function exportPdfBuffer(doc, version) {
  const title = String(doc.title || doc.type || "Documentation").replace(/[()\\]/g, "");
  const ver = version?.versionNumber || doc.version || 1;
  const text = `${title} (v${ver})`;
  const stream = `BT /F1 14 Tf 50 750 Td (${text}) Tj ET`;
  const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length ${stream.length} >> stream
${stream}
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000340 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
410
%%EOF`;
  return Buffer.from(pdf, "utf8");
}

module.exports = { diffVersions, exportMarkdown, exportHtml, exportPdfBuffer };
