const { scanArchive, ArchiveError } = require("../services/archiveScanner");
const { buildZip, renameEntry, markEncrypted, understateSize } = require("./zipHelper");

const byPath = (res) => Object.fromEntries(res.files.map((f) => [f.path, f]));
const reasons = (res) => Object.fromEntries(res.skipped.map((s) => [s.path, s.reason]));

describe("archive scanner: inventory", () => {
  test("builds a real inventory: language, size, hash, lines, binary detection", async () => {
    const zip = await buildZip([
      { name: "src/index.js", content: "const a = 1;\nconsole.log(a);\n" },
      { name: "src/util.ts", content: "export const x = 1" },
      { name: "README.md", content: "# Title\n\ntext\n" },
      { name: "logo.png", content: Buffer.from([0x89, 0x50, 0x00, 0x01, 0x02]) },
      { name: "data.bin", content: Buffer.from([1, 2, 0, 3]) },
    ]);
    const res = await scanArchive(zip);
    const f = byPath(res);
    expect(f["src/index.js"]).toMatchObject({ language: "JavaScript", kind: "source", analysable: true, lines: 2, contentScanned: true, isBinary: false });
    expect(f["src/index.js"].sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(f["src/index.js"].sizeBytes).toBe(Buffer.byteLength("const a = 1;\nconsole.log(a);\n"));
    expect(f["src/util.ts"].lines).toBe(1); // no trailing newline still counts as a line
    expect(f["README.md"]).toMatchObject({ kind: "docs", analysable: false });
    expect(f["logo.png"].isBinary).toBe(true);
    expect(f["data.bin"].isBinary).toBe(true); // detected from content, not the name
    expect(f["data.bin"].lines).toBeNull();
  });

  test("the same content always produces the same hash", async () => {
    const a = await scanArchive(await buildZip([{ name: "a.js", content: "same" }]));
    const b = await scanArchive(await buildZip([{ name: "x/a.js", content: "same" }, { name: "x/b.js", content: "other" }]));
    expect(a.files[0].sha256).toBe(byPath(b)["a.js"].sha256);
  });

  test("strips a single top-level folder, as in downloaded repositories", async () => {
    const res = await scanArchive(await buildZip([{ name: "proj-main/a.js", content: "1" }, { name: "proj-main/src/b.js", content: "2" }]));
    expect(res.files.map((f) => f.path).sort()).toEqual(["a.js", "src/b.js"]);
  });

  test("keeps paths when there is more than one top-level entry", async () => {
    const res = await scanArchive(await buildZip([{ name: "a/x.js", content: "1" }, { name: "b/y.js", content: "2" }]));
    expect(res.files.map((f) => f.path).sort()).toEqual(["a/x.js", "b/y.js"]);
  });

  test("counts but does not list files inside node_modules, .git and build output", async () => {
    const res = await scanArchive(await buildZip([
      { name: "index.js", content: "1" }, { name: "node_modules/pkg/index.js", content: "2" }, { name: ".git/config", content: "3" },
      { name: "dist/bundle.js", content: "4" }, { name: "src/", }, { name: "src/app.js", content: "5" },
    ]));
    expect(res.files.map((f) => f.path).sort()).toEqual(["index.js", "src/app.js"]);
    expect(res.stats.ignoredFiles).toBe(3);
    expect(res.stats.directories).toBe(1);
  });

  test("lists likely secret files but never reads them", async () => {
    const res = await scanArchive(await buildZip([
      { name: "app.js", content: "1" }, { name: ".env", content: "API_KEY=super-secret" }, { name: ".env.example", content: "API_KEY=" },
      { name: "certs/server.pem", content: "-----BEGIN PRIVATE KEY-----" },
    ]));
    const f = byPath(res);
    expect(f[".env"]).toMatchObject({ sensitive: true, contentScanned: false, sha256: null, skipReason: "sensitive" });
    expect(f["certs/server.pem"]).toMatchObject({ sensitive: true, contentScanned: false, sha256: null });
    expect(f[".env.example"]).toMatchObject({ sensitive: false, contentScanned: true });
    expect(JSON.stringify(res)).not.toContain("super-secret");
  });
});

describe("archive scanner: hostile archives", () => {
  test.each([
    ["path traversal", "../../evil.s"],
    ["absolute path", "/etc/passwd!"],
    ["backslash path", "..\\win\\x.dll"],
    ["drive letter", "C:/boot/x.sy"],
  ])("skips %s entries and keeps the rest", async (_label, bad) => {
    expect(bad).toHaveLength(12);
    const buf = renameEntry(await buildZip([{ name: "aaaaaaaaaaaa", content: "x" }, { name: "ok.js", content: "1" }]), "aaaaaaaaaaaa", bad);
    const res = await scanArchive(buf);
    expect(res.files.map((f) => f.path)).toEqual(["ok.js"]);
    expect(Object.values(reasons(res))).toEqual(["invalid_path"]);
  });

  test("skips symbolic links", async () => {
    const res = await scanArchive(await buildZip([{ name: "link", content: "/etc/passwd", mode: 0o120777 }, { name: "ok.js", content: "1" }]));
    expect(res.files.map((f) => f.path)).toEqual(["ok.js"]);
    expect(reasons(res)).toEqual({ link: "symlink" });
  });

  test("skips encrypted entries without reading them", async () => {
    const res = await scanArchive(markEncrypted(await buildZip([{ name: "locked.js", content: "secret" }])));
    expect(res.files).toEqual([]);
    expect(reasons(res)).toEqual({ "locked.js": "encrypted" });
  });

  test("an entry whose declared size is a lie is recorded as unreadable, not trusted", async () => {
    const res = await scanArchive(understateSize(await buildZip([{ name: "lie.js", content: "hello world!!" }]), 3));
    expect(res.files).toHaveLength(1);
    expect(res.files[0]).toMatchObject({ path: "lie.js", contentScanned: false, skipReason: "read_error", sha256: null });
  });

  test("a huge file is listed but its content is not decompressed", async () => {
    const res = await scanArchive(await buildZip([{ name: "big.js", content: Buffer.alloc(3 * 1024 * 1024) }]), { limits: { MAX_FILE_BYTES: 1024 * 1024 } });
    expect(res.files[0]).toMatchObject({ contentScanned: false, skipReason: "too_large", sha256: null });
    expect(res.stats.readBytes).toBe(0);
  });

  test("a suspiciously well-compressed file (zip bomb pattern) is not decompressed", async () => {
    const res = await scanArchive(await buildZip([{ name: "bomb.txt", content: Buffer.alloc(8 * 1024 * 1024) }]), { limits: { MAX_FILE_BYTES: 16 * 1024 * 1024, MAX_TOTAL_READ_BYTES: 64 * 1024 * 1024 } });
    expect(res.files[0]).toMatchObject({ contentScanned: false, skipReason: "suspicious_compression_ratio" });
    expect(res.stats.readBytes).toBe(0);
  });

  test("rejects an archive that would decompress past the total budget", async () => {
    const zip = await buildZip([1, 2, 3].map((i) => ({ name: `f${i}.js`, content: "x".repeat(600) })));
    await expect(scanArchive(zip, { limits: { MAX_TOTAL_READ_BYTES: 1000 } })).rejects.toMatchObject({ code: "too_large" });
  });

  test("rejects an archive that declares more uncompressed data than allowed", async () => {
    const zip = await buildZip([{ name: "a.js", content: "x".repeat(500) }]);
    await expect(scanArchive(zip, { limits: { MAX_DECLARED_BYTES: 100 } })).rejects.toMatchObject({ code: "too_large" });
  });

  test("rejects an archive with too many entries before reading any", async () => {
    const zip = await buildZip([1, 2, 3].map((i) => ({ name: `f${i}.js`, content: "1" })));
    await expect(scanArchive(zip, { limits: { MAX_ENTRIES: 2 } })).rejects.toMatchObject({ code: "too_many_entries" });
  });

  test("stops recording files at the per-project cap and says so", async () => {
    const zip = await buildZip([1, 2, 3, 4].map((i) => ({ name: `f${i}.js`, content: "1" })));
    const res = await scanArchive(zip, { limits: { MAX_FILES_STORED: 2 } });
    expect(res.files).toHaveLength(2);
    expect(res.stats.truncated).toBe(true);
    expect(res.stats.skippedCount).toBe(2);
    expect(Object.values(reasons(res))).toEqual(["file_limit", "file_limit"]);
  });

  test("rejects files that are not ZIP archives", async () => {
    await expect(scanArchive(Buffer.from("this is plainly not a zip file at all, just text"))).rejects.toMatchObject({ code: "invalid_zip" });
    await expect(scanArchive(Buffer.alloc(0))).rejects.toBeInstanceOf(ArchiveError);
  });

  test("rejects an empty archive", async () => {
    await expect(scanArchive(await buildZip([]))).rejects.toMatchObject({ code: "empty" });
  });

  test("a truncated archive fails cleanly", async () => {
    const zip = await buildZip([{ name: "a.js", content: "hello" }]);
    await expect(scanArchive(zip.subarray(0, zip.length - 10))).rejects.toMatchObject({ code: "invalid_zip" });
  });
});

describe("archive scanner: progress and cancellation", () => {
  const many = (n) => Array.from({ length: n }, (_, i) => ({ name: `f${i}.js`, content: "1" }));

  test("reports progress", async () => {
    const seen = [];
    await scanArchive(await buildZip(many(120)), { onProgress: (p) => seen.push(p) });
    expect(seen.length).toBeGreaterThan(0);
    expect(Math.max(...seen)).toBeLessThanOrEqual(1);
  });

  test("stops when asked to cancel", async () => {
    await expect(scanArchive(await buildZip(many(250)), { shouldCancel: async () => true })).rejects.toMatchObject({ code: "cancelled" });
  });
});
