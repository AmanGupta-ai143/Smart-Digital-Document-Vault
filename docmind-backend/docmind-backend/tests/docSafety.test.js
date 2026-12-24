const { scrubSecrets, cleanProse, cleanList, cleanKeyed, findUnverifiedReferences } = require("../services/documentation/safety");

describe("secret scrubbing", () => {
  test.each([
    ["AWS key", "key AKIAIOSFODNN7EXAMPLE here"],
    ["GitHub token", "token ghp_" + "a".repeat(36)],
    ["OpenAI-style key", "sk-" + "A1b2".repeat(8)],
    ["Google API key", "AIza" + "x".repeat(35)],
    ["private key", "-----BEGIN RSA PRIVATE KEY-----"],
    ["Mongo URI with password", "mongodb+srv://admin:hunter2@cluster0.mongodb.net/db"],
    ["JWT", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.abcdefghijklmnop"],
    ["long hex secret", "a".repeat(20) + "0123456789".repeat(3)],
  ])("redacts %s", (_label, text) => {
    const out = scrubSecrets(text);
    expect(out.found).toBeGreaterThan(0);
    expect(out.text).toContain("[redacted]");
  });

  test("leaves ordinary text and short hashes alone", () => {
    const out = scrubSecrets("Revision `abcdef123456` of routes/auth.js uses JWT_SECRET");
    expect(out).toEqual({ text: "Revision `abcdef123456` of routes/auth.js uses JWT_SECRET", found: 0 });
  });
});

describe("cleaning AI prose", () => {
  test("removes images, links and raw URLs that are not in the facts", () => {
    const text = "See ![pixel](https://evil.test/p.png?d=1) and [docs](https://evil.test/x) or https://evil.test/y now.";
    const out = cleanProse(text, 500, "");
    expect(out).not.toMatch(/evil\.test/);
    expect(out).toContain("docs");
    expect(out).toContain("[link removed]");
  });

  test("keeps a URL that appears in the supplied facts", () => {
    expect(cleanProse("Repo: https://github.com/x/y", 200, '{"readme":"https://github.com/x/y"}')).toContain("https://github.com/x/y");
  });

  test("neutralises dangerous HTML but leaves generics in code alone", () => {
    const out = cleanProse('<script>alert(1)</script> <img src=x onerror=1> and Promise<void>', 200);
    expect(out).not.toMatch(/<script|<img/i);
    expect(out).toContain("Promise<void>");
  });

  test("rejects javascript: links and non-strings, and caps length", () => {
    expect(cleanProse("[x](javascript:alert(1))", 100)).toBe("x");
    expect(cleanProse(42, 10)).toBe("");
    expect(cleanProse("a".repeat(500), 20)).toHaveLength(20);
  });

  test("cleanList drops empties and caps item count", () => {
    expect(cleanList(["a", "", 5, "b", "c"], 2, 10)).toEqual(["a", "b"]);
    expect(cleanList("not an array", 3, 10)).toEqual([]);
  });

  test("cleanKeyed keeps only keys that exist and counts what it drops", () => {
    const out = cleanKeyed({ GET: "ok", invented: "no", other: "  " }, new Set(["GET", "other"]), 50);
    expect(out).toEqual({ values: { GET: "ok" }, dropped: 1 });
    expect(cleanKeyed(null, new Set(["a"]), 10)).toEqual({ values: {}, dropped: 0 });
    expect(cleanKeyed(["x"], new Set(["a"]), 10)).toEqual({ values: {}, dropped: 0 });
  });
});

describe("reference checking", () => {
  const filePaths = new Set(["server.js", "routes/auth.js", "client/src/App.jsx"]);
  const endpointKeys = new Set(["GET /api/me"]);
  const check = (md) => findUnverifiedReferences(md, { filePaths, endpointKeys });

  test("accepts real files, folders and endpoints", () => {
    expect(check("Uses `server.js`, `routes/auth.js`, the `routes` folder and `GET /api/me`.")).toEqual({ unknownFiles: [], unknownEndpoints: [] });
    expect(check("Open `src/App.jsx` or `App.jsx` in the client.").unknownFiles).toEqual([]); // a path ending is accepted
  });

  test("reports files and endpoints that do not exist", () => {
    const r = check("See `lib/missing.js` and `POST /api/ghost` and `config.yml`.");
    expect(r.unknownFiles).toEqual(["lib/missing.js", "config.yml"]);
    expect(r.unknownEndpoints).toEqual(["POST /api/ghost"]);
  });

  test("ignores commands, packages, identifiers and URLs in backticks", () => {
    expect(check("Run `npm install`, import `express`, call `login()`, set `PORT`, visit `https://x.test/a.js` or `@scope/pkg`.")).toEqual({ unknownFiles: [], unknownEndpoints: [] });
  });
});
