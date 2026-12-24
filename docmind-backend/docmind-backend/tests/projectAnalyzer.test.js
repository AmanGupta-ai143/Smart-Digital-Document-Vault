const fs = require("fs");
const path = require("path");
const { analyzeProject } = require("../analyzers/projectAnalyzer");
const { detectFile } = require("../parsers/languageDetector");

/** Builds the scanner-shaped input from a { path: text } map. */
function project(map) {
  const files = Object.keys(map).map((p) => ({ path: p, ...detectFile(p) }));
  return { files, contents: new Map(Object.entries(map)) };
}
const run = (map) => analyzeProject(project(map));
const routes = (res) => res.symbols.filter((s) => s.type === "route");
const find = (res, type, name) => res.symbols.find((s) => s.type === type && s.name === name);

const SERVER = `
const express = require("express");
const app = express();
const { requireAuth } = require("./middleware/auth");
const authRoutes = require("./routes/auth");
const itemRoutes = require("./routes/items");
const errorHandler = require("./middleware/errorHandler");
app.use(express.json());
app.get("/api/health", (req, res) => res.json({ ok: true }));
app.use("/api/auth", authRoutes);
app.use("/api/items", requireAuth, itemRoutes);
app.use(errorHandler);
app.listen(process.env.PORT);
`;
const AUTH_ROUTES = `
const router = require("express").Router();
const { requireAuth } = require("../middleware/auth");
router.post("/login", (req, res) => {});
router.get("/me", requireAuth, (req, res) => {});
module.exports = router;
`;
const ITEM_ROUTES = `
const express = require("express");
const router = express.Router();
router.get("/", list);
router.delete("/:id", remove);
function list() {} function remove() {}
module.exports = router;
`;
const APP = { "server.js": SERVER, "routes/auth.js": AUTH_ROUTES, "routes/items.js": ITEM_ROUTES, "middleware/auth.js": "exports.requireAuth = (req,res,next)=>next();", "middleware/errorHandler.js": "module.exports = (err,req,res,next)=>{};" };

describe("routes across files", () => {
  let res;
  beforeAll(async () => { res = await run(APP); });

  test("joins mount prefixes with route paths", () => {
    expect(routes(res).map((r) => r.name).sort()).toEqual(["DELETE /api/items/:id", "GET /api/auth/me", "GET /api/health", "GET /api/items", "POST /api/auth/login"]);
    expect(routes(res).every((r) => r.mounted)).toBe(true);
  });

  test("detects authentication from route, router and mount middleware", () => {
    const auth = Object.fromEntries(routes(res).map((r) => [r.name, r.auth]));
    expect(auth["GET /api/auth/me"]).toBe("required"); // on the route itself
    expect(auth["GET /api/items"]).toBe("required"); // from the app.use mount
    expect(auth["DELETE /api/items/:id"]).toBe("required");
    expect(auth["POST /api/auth/login"]).toBe("none-detected");
    expect(auth["GET /api/health"]).toBe("none-detected");
    expect(find(res, "route", "GET /api/items").authVia).toBe("requireAuth");
  });

  test("middleware mounted without a router is not mistaken for a router", () => {
    expect(routes(res).some((r) => r.file === "middleware/errorHandler.js")).toBe(false);
  });

  test("router-level middleware applies only to routes declared after it", async () => {
    const r = await run({ "routes/x.js": `const router = require("express").Router(); router.get("/before", h); router.use(requireAuth); router.get("/after", h); module.exports = router;` });
    const byName = Object.fromEntries(routes(r).map((x) => [x.path, x.auth]));
    expect(byName).toEqual({ "/before": "none-detected", "/after": "required" });
  });

  test("a router file that nothing mounts is reported as not mounted", async () => {
    const r = await run({ "routes/orphan.js": `const router = require("express").Router(); router.get("/x", h); module.exports = router;` });
    expect(routes(r)[0]).toMatchObject({ fullPath: "/x", mounted: false });
  });

  test("nested mounts combine prefixes", async () => {
    const r = await run({
      "server.js": `const express=require("express");const app=express();const api=require("./api");app.use("/api",api);`,
      "api.js": `const router=require("express").Router();const users=require("./users");router.use("/users",users);module.exports=router;router.get("/ping",h);`,
      "users.js": `const router=require("express").Router();router.get("/:id",h);module.exports=router;`,
    });
    expect(routes(r).map((x) => x.fullPath).sort()).toEqual(["/api/ping", "/api/users/:id"]);
  });

  test("the same router mounted twice produces both paths", async () => {
    const r = await run({
      "server.js": `const express=require("express");const app=express();const r=require("./r");app.use("/v1",r);app.use("/v2",r);`,
      "r.js": `const router=require("express").Router();router.get("/a",h);module.exports=router;`,
    });
    expect(routes(r).map((x) => x.fullPath).sort()).toEqual(["/v1/a", "/v2/a"]);
  });

  test("a mount cycle does not hang", async () => {
    const r = await run({ "a.js": `const router=require("express").Router();router.use("/b",require("./b"));router.get("/x",h);module.exports=router;`, "b.js": `const router=require("express").Router();router.use("/a",require("./a"));router.get("/y",h);module.exports=router;` });
    expect(routes(r).length).toBeGreaterThan(0);
  });
});

describe("dependencies", () => {
  const pkg = { name: "x", main: "server.js", scripts: { start: "node server.js", test: "jest --runInBand", dev: "nodemon server.js" }, dependencies: { express: "^4.18.0", lodash: "^4.0.0", "@scope/pkg": "1.0.0" }, devDependencies: { jest: "^29.0.0", nodemon: "^3.0.0", "@types/express": "^4.0.0", unusedtool: "1.0.0" } };
  let res;
  beforeAll(async () => {
    res = await run({
      "package.json": JSON.stringify(pkg),
      "package-lock.json": "{}",
      "server.js": `const express = require("express"); const s = require("@scope/pkg/sub"); const fs = require("fs"); const nope = require("not-declared"); const lib = require("./lib");`,
      "lib.js": `import _ from "express/lib/x"; import path from "node:path";`,
    });
  });
  const dep = (n) => res.dependencies.find((d) => d.name === n);

  test("lists declared packages with versions and type", () => {
    expect(dep("express")).toMatchObject({ version: "^4.18.0", depType: "dependencies", manifestPath: "package.json" });
    expect(dep("jest").depType).toBe("devDependencies");
  });

  test("counts importing files, including sub-path imports and scoped packages", () => {
    expect(dep("express")).toMatchObject({ usedBy: 2, status: "used" });
    expect(dep("@scope/pkg")).toMatchObject({ usedBy: 1, status: "used" });
  });

  test("treats tools run by package scripts and @types packages as used", () => {
    expect(dep("jest")).toMatchObject({ status: "used", usedBy: 0 });
    expect(dep("nodemon").status).toBe("used");
    expect(dep("@types/express").status).toBe("used");
  });

  test("flags packages nothing imports as possibly unused, with a reason that does not overclaim", () => {
    expect(dep("lodash")).toMatchObject({ status: "possibly-unused" });
    expect(dep("lodash").reason).toMatch(/may be used by tooling/);
    expect(dep("unusedtool").status).toBe("possibly-unused");
  });

  test("reports imported packages that are not declared, ignoring built-ins and path aliases", () => {
    expect(res.insights.undeclaredPackages).toEqual([{ name: "not-declared", files: 1 }]);
  });

  test("detects frameworks, package managers and entry points", () => {
    expect(res.insights.frameworks).toContain("Express");
    expect(res.insights.packageManagers).toEqual(["npm"]);
    expect(res.insights.entryPoints.map((e) => e.path)).toEqual(["server.js"]);
  });

  test("packages imported only by a config file such as vite.config.js count as used", async () => {
    const r = await run({
      "package.json": JSON.stringify({ devDependencies: { "@vitejs/plugin-react": "^4.0.0", vite: "^5.0.0" } }),
      "vite.config.js": 'import { defineConfig } from "vite"; import react from "@vitejs/plugin-react"; export default defineConfig({ plugins: [react()] });',
    });
    expect(r.dependencies.map((d) => `${d.name}:${d.status}:${d.usedBy}`).sort()).toEqual(["@vitejs/plugin-react:used:1", "vite:used:1"]);
  });

  test("each nested package.json governs its own folder", async () => {
    const r = await run({
      "api/package.json": JSON.stringify({ dependencies: { express: "1" } }),
      "web/package.json": JSON.stringify({ dependencies: { react: "1" } }),
      "api/s.js": `require("express")`, "web/a.jsx": `import React from "react"`,
    });
    const rows = Object.fromEntries(r.dependencies.map((d) => [`${d.manifestPath}:${d.name}`, d.usedBy]));
    expect(rows).toEqual({ "api/package.json:express": 1, "web/package.json:react": 1 });
  });

  test("a broken package.json does not stop the analysis", async () => {
    const r = await run({ "package.json": "{ not json", "a.js": "function f(){}" });
    expect(r.dependencies).toEqual([]);
    expect(r.symbols).toHaveLength(1);
  });
});

describe("internal imports and cycles", () => {
  test("resolves relative imports to files, with extensions and index files", async () => {
    const r = await run({ "a.js": `require("./b"); require("./dir"); require("./missing");`, "b.js": "", "dir/index.js": "" });
    const a = r.fileResults.get("a.js");
    expect(a.imports.map((i) => i.resolved)).toEqual(["b.js", "dir/index.js", null]);
    expect(r.insights.unresolvedImports).toBe(1);
    expect(r.insights.counts.internalImports).toBe(2);
  });

  test("finds circular dependencies, including indirect ones", async () => {
    const r = await run({ "a.js": `require("./b")`, "b.js": `require("./c")`, "c.js": `require("./a")`, "d.js": `require("./a")` });
    expect(r.insights.cycles).toEqual([["a.js", "b.js", "c.js"]]);
  });

  test("reports no cycles for an acyclic graph", async () => {
    const r = await run({ "a.js": `require("./b")`, "b.js": "" });
    expect(r.insights.cycleCount).toBe(0);
  });
});

describe("relationships and coverage", () => {
  test("links functions and components to what they use, by resolved imports", async () => {
    const r = await run({
      "util.js": `export function helper() {}`,
      "App.jsx": `import { helper } from "./util"; import Card from "./Card"; function local(){} export default function App(){ helper(); local(); return <Card/>; }`,
      "Card.jsx": `export default function Card(){ return <div/>; }`,
    });
    expect(find(r, "component", "App").renders).toEqual(["Card"]);
    expect(find(r, "component", "App").relatedTo).toEqual([{ name: "Card", file: "Card.jsx" }]);
    expect(find(r, "function", "helper").relatedTo || []).toEqual([]);
  });

  test("function-to-function links point at real symbols only", async () => {
    const r = await run({ "a.js": `import { b } from "./b"; import { ghost } from "./b"; function a(){ b(); ghost(); unknown(); }`, "b.js": `export function b(){}` });
    expect(find(r, "function", "a").relatedTo).toEqual([{ name: "b", file: "b.js" }]);
  });

  test("coverage says exactly what was and was not analysed", async () => {
    const r = await analyzeProject({
      files: [{ path: "a.js", analysable: true }, { path: "bad.js", analysable: true }, { path: "x.py", analysable: false }, { path: "big.js", analysable: true }],
      contents: new Map([["a.js", "function a(){}"], ["bad.js", "function ( {"]]),
    });
    expect(r.insights.coverage).toMatchObject({ parsed: 1, partial: 1, notAnalysed: 1, skipped: 1, failed: 0, analysable: 3 });
    expect(r.fileResults.get("x.py").parseStatus).toBe("not_analysed");
    expect(r.fileResults.get("big.js").parseStatus).toBe("skipped");
    expect(r.insights.notes.join(" ")).toMatch(/never executed/);
  });

  test("an empty project analyses to nothing, without errors", async () => {
    const r = await analyzeProject({ files: [], contents: new Map() });
    expect(r.symbols).toEqual([]);
    expect(r.insights.counts.routes).toBe(0);
  });

  test("README excerpts drop lines that look like secrets and keep the rest", async () => {
    const r = await run({ "README.md": "# App\nIntro text\nSECRET_KEY=abc123\nJWT_SECRET: s3cr3t\napi_key = zzz\nDB_PASSWORD=hunter2\nMore text\n<!-- hidden -->\n![logo](x.png)\n" });
    const text = r.insights.readme.text;
    expect(text).toContain("Intro text");
    expect(text).toContain("More text");
    expect(text).not.toMatch(/abc123|s3cr3t|zzz|hunter2|hidden|logo/);
    expect(r.insights.readme.path).toBe("README.md");
  });

  test("uses the README closest to the root and records package.json details", async () => {
    const r = await run({ "docs/README.md": "deep", "README.md": "root", "package.json": JSON.stringify({ name: "x", description: "d", scripts: { a: "node a.js" }, engines: { node: ">=18" } }) });
    expect(r.insights.readme.text).toBe("root");
    expect(r.insights.manifests[0]).toMatchObject({ path: "package.json", name: "x", description: "d", scripts: { a: "node a.js" }, engines: { node: ">=18" } });
  });

  test("calls the checkpoint so long analyses can renew their lease and be cancelled", async () => {
    const map = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`f${i}.js`, "function f(){}"]));
    const checkpoint = jest.fn().mockResolvedValue();
    await analyzeProject({ ...project(map), checkpoint });
    expect(checkpoint).toHaveBeenCalledTimes(2);
    await expect(analyzeProject({ ...project(map), checkpoint: async () => { throw new Error("cancelled"); } })).rejects.toThrow("cancelled");
  });
});

describe("self-check on this project's own backend", () => {
  // The analyser is run on the real route and model files here and compared with a plain text search,
  // so the expectations cannot drift away from the code they describe.
  const root = path.join(__dirname, "..");
  const read = (dir) => fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith(".js")).map((f) => [`${dir}/${f}`, fs.readFileSync(path.join(root, dir, f), "utf8")]);
  let res; let texts;
  beforeAll(async () => {
    texts = Object.fromEntries([...read("routes"), ...read("models"), ["server.js", fs.readFileSync(path.join(root, "server.js"), "utf8")]]);
    res = await run(texts);
  });

  test("finds exactly the route calls that a text search finds in routes/", () => {
    const expected = Object.entries(texts).filter(([p]) => p.startsWith("routes/")).reduce((n, [, t]) => n + (t.match(/router\.(get|post|put|patch|delete)\(/g) || []).length, 0);
    const found = routes(res).filter((r) => r.file.startsWith("routes/")).length;
    expect(found).toBe(expected);
    expect(found).toBeGreaterThan(40);
  });

  test("every route in a mounted router file gets a full path under /api", () => {
    for (const r of routes(res).filter((x) => x.file.startsWith("routes/") && x.file !== "routes/repositories.js" && x.file !== "routes/analysis.js")) {
      expect(r.mounted).toBe(true);
      expect(r.fullPath.startsWith("/api/")).toBe(true);
    }
  });

  test("project routes inherit a parameterised prefix from the mount", () => {
    expect(routes(res).map((r) => r.fullPath)).toEqual(expect.arrayContaining(["/api/projects/:projectId/repository/zip", "/api/projects/:projectId/files", "/api/projects"]));
  });

  test("marks the authentication routes correctly", () => {
    const byName = Object.fromEntries(routes(res).map((r) => [r.name, r.auth]));
    expect(byName["POST /api/auth/login"]).toBe("none-detected");
    expect(byName["GET /api/auth/me"]).toBe("required");
    expect(byName["GET /api/projects"]).toBe("required"); // router.use(requireAuth) at the top of the file
  });

  test("finds every Mongoose model file", () => {
    const modelNames = res.symbols.filter((s) => s.type === "model").map((s) => s.name).sort();
    const expected = Object.entries(texts).filter(([p]) => p.startsWith("models/")).flatMap(([, t]) => [...t.matchAll(/mongoose\.model\("(\w+)"/g)].map((m) => m[1])).sort();
    expect(modelNames).toEqual(expected);
    const project = find(res, "model", "Project");
    expect(project.fields.map((f) => f.path)).toEqual(expect.arrayContaining(["ownerId", "name", "techStack.languages"]));
    expect(project.fields.find((f) => f.path === "ownerId")).toMatchObject({ ref: "User", required: true });
    expect(project.indexes.some((i) => i.unique)).toBe(true);
  });
});
