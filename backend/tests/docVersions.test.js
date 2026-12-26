const { diffVersions, exportMarkdown, exportHtml, exportPdfBuffer } = require("../services/documentation/docExport");

describe("Phase 9: Documentation versions & export", () => {
  test("diffs two versions line by line", () => {
    const diff = diffVersions("line1\nold", "line1\nnew");
    expect(diff).toEqual([
      { type: "same", line: "line1" },
      { type: "removed", line: "old" },
      { type: "added", line: "new" },
    ]);
  });

  test("exports Markdown, HTML, and PDF", () => {
    const doc = { title: "API Docs", type: "api", content: "GET /users" };
    const ver = { versionNumber: 2, content: "GET /users", createdAt: "2026-01-01T00:00:00.000Z" };
    expect(exportMarkdown(doc, ver)).toContain("# API Docs");
    expect(exportHtml(doc, ver)).toContain("<title>API Docs (v2)</title>");
    const pdf = exportPdfBuffer(doc, ver);
    expect(pdf.toString("utf8", 0, 5)).toBe("%PDF-");
  });
});
