jest.mock("../models/Project", () => require("./workerHarness").models.project());
jest.mock("../models/Repository", () => require("./workerHarness").models.repository());
jest.mock("../models/Analysis", () => require("./workerHarness").models.analysis());
jest.mock("../models/CodeFile", () => require("./workerHarness").models.codeFile());
jest.mock("../models/AnalysisJob", () => require("./workerHarness").models.job());
jest.mock("../models/CodeSymbol", () => require("./workerHarness").models.symbol());
jest.mock("../models/Dependency", () => require("./workerHarness").models.dependency());
jest.mock("../models/Documentation", () => require("./workerHarness").models.documentation());
jest.mock("../models/DocumentationVersion", () => require("./workerHarness").models.docVersion());
jest.mock("../analyzers/projectAnalyzer", () => {
  const actual = jest.requireActual("../analyzers/projectAnalyzer");
  return { ...actual, analyzeProject: jest.fn(actual.analyzeProject) };
});
jest.mock("../services/archiveStorage", () => ({ get: jest.fn(), put: jest.fn(), remove: jest.fn() }));

const crypto = require("crypto");
const Project = require("../models/Project");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const CodeFile = require("../models/CodeFile");
const CodeSymbol = require("../models/CodeSymbol");
const Dependency = require("../models/Dependency");
const { analyzeProject } = require("../analyzers/projectAnalyzer");
const AnalysisJob = require("../models/AnalysisJob");
const storage = require("../services/archiveStorage");
const queue = require("../services/jobQueue");
const { runOne } = require("../workers/repositoryWorker");
const { buildZip } = require("./zipHelper");

const alice = "64a000000000000000000001";
const bob = "64a000000000000000000002";
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");

async function setup(zipBuffer, { ownerId = alice, repoOwner = ownerId } = {}) {
  const project = Project.__seed({ ownerId, name: "App", analysisStatus: "queued" });
  const repo = Repository.__seed({ projectId: project._id, ownerId: repoOwner, revision: sha(zipBuffer), archive: { fileName: "app.zip", sizeBytes: zipBuffer.length, sha256: sha(zipBuffer), storageKey: "k/app.zip" } });
  await queue.enqueue({ ownerId, projectId: project._id, repositoryId: repo._id, revision: repo.revision });
  storage.get.mockResolvedValue(zipBuffer);
  return { project, repo, job: await queue.claimNext("w1") };
}

const sample = () => buildZip([
  { name: "app/src/index.js", content: "const x = 1;\n" },
  { name: "app/src/lib.ts", content: "export {}\n" },
  { name: "app/README.md", content: "# App\n" },
  { name: "app/.env", content: "SECRET=abc" },
  { name: "app/node_modules/x/index.js", content: "ignored" },
]);

beforeEach(() => {
  [Project, Repository, Analysis, CodeFile, CodeSymbol, Dependency, AnalysisJob].forEach((m) => m.__reset());
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("import worker", () => {
  test("imports an archive: stores a real inventory and updates the project", async () => {
    const { project, repo, job } = await setup(await sample());
    await runOne(job);

    expect(job).toMatchObject({ status: "completed", active: false });
    expect(job.progress.percent).toBe(100);

    const [analysis] = Analysis.__docs;
    expect(analysis).toMatchObject({ status: "completed", ownerId: alice, projectId: project._id, revision: repo.revision, totalFiles: 4, supportedFiles: 2, unsupportedFiles: 2, ignoredFiles: 1, sensitiveFiles: 1 });
    expect(analysis.languages.map((l) => l.name).sort()).toEqual(["JavaScript", "Markdown", "TypeScript"].sort());

    expect(CodeFile.__docs.map((f) => f.path).sort()).toEqual([".env", "README.md", "src/index.js", "src/lib.ts"]);
    CodeFile.__docs.forEach((f) => expect(f).toMatchObject({ ownerId: alice, projectId: project._id, analysisId: analysis._id }));
    const env = CodeFile.__docs.find((f) => f.path === ".env");
    expect(env).toMatchObject({ sensitive: true, contentScanned: false, sha256: null });
    expect(JSON.stringify([...CodeFile.__docs, ...Analysis.__docs])).not.toContain("SECRET=abc");

    expect(project).toMatchObject({ analysisStatus: "completed" });
    expect(project.techStack.languages.sort()).toEqual(["JavaScript", "TypeScript"]);
    expect(project.lastAnalysedAt).toBeInstanceOf(Date);
    expect(repo.latestAnalysisId).toBe(analysis._id);
  });

  test("a re-import replaces the previous inventory instead of piling up", async () => {
    const first = await setup(await sample());
    await runOne(first.job);
    const second = await queue.enqueue({ ownerId: alice, projectId: first.project._id, repositoryId: first.repo._id, revision: first.repo.revision });
    const job2 = await queue.claimNext("w1");
    await runOne(job2);
    expect(second).toBeTruthy();
    expect(Analysis.__docs).toHaveLength(1);
    expect(CodeFile.__docs).toHaveLength(4);
  });

  test("an archive that fails its integrity check is rejected and nothing is stored", async () => {
    const { project, job } = await setup(await sample());
    storage.get.mockResolvedValue(Buffer.from("tampered"));
    await runOne(job);
    expect(job).toMatchObject({ status: "failed", active: false });
    expect(job.error).toMatch(/integrity/);
    expect(project.analysisStatus).toBe("failed");
    expect(Analysis.__docs).toHaveLength(0);
    expect(CodeFile.__docs).toHaveLength(0);
  });

  test("a bad archive fails at once (no pointless retries) with a clear message", async () => {
    const bad = Buffer.from("PK\u0003\u0004 definitely not a real archive body ......");
    const { project, job } = await setup(bad);
    await runOne(job);
    expect(job).toMatchObject({ status: "failed", attempts: 1 });
    expect(job.error).toMatch(/ZIP/);
    expect(project.analysisStatus).toBe("failed");
  });

  test("a storage outage is retried later, then gives up after the maximum attempts", async () => {
    const { project, job } = await setup(await sample());
    storage.get.mockRejectedValue(Object.assign(new Error("ECONNRESET"), { retryable: true }));
    await runOne(job);
    expect(job).toMatchObject({ status: "queued", active: true, attempts: 1 });
    expect(job.runAfter.getTime()).toBeGreaterThan(Date.now());
    expect(project.analysisStatus).toBe("running"); // not marked failed while a retry is pending

    for (const n of [2, 3]) {
      job.runAfter = new Date(Date.now() - 1);
      const again = await queue.claimNext("w1");
      expect(again.attempts).toBe(n);
      await runOne(again);
    }
    expect(job).toMatchObject({ status: "failed", active: false, attempts: 3 });
    expect(project.analysisStatus).toBe("failed");
    expect(job.error).toBe("The import failed. Please try again.");
  });

  test("a cancelled job stores nothing and restores the project's status", async () => {
    const { project, job } = await setup(await sample());
    job.cancelRequested = true;
    await runOne(job);
    expect(job.status).toBe("cancelled");
    expect(Analysis.__docs).toHaveLength(0);
    expect(CodeFile.__docs).toHaveLength(0);
    expect(project.analysisStatus).toBe("not_analysed");
  });

  test("losing the lease mid-import aborts quietly without leaving partial data", async () => {
    const { job } = await setup(await sample());
    const held = { ...job }; // what this worker believes it owns
    job.lockedBy = "another-worker"; // meanwhile the lease expired and someone else took the job over
    await runOne(held);
    expect(job.status).toBe("running"); // the new owner decides its fate
    expect(Analysis.__docs).toHaveLength(0);
    expect(CodeFile.__docs).toHaveLength(0);
  });

  test("a repository that belongs to someone else is never read", async () => {
    const { job } = await setup(await sample(), { ownerId: alice, repoOwner: bob });
    await runOne(job);
    expect(storage.get).not.toHaveBeenCalled();
    expect(job.status).toBe("failed");
    expect(Analysis.__docs).toHaveLength(0);
  });

  test("a job that has already exceeded its attempts is stopped", async () => {
    const { job } = await setup(await sample());
    job.attempts = 4;
    await runOne(job);
    expect(job.status).toBe("failed");
    expect(storage.get).not.toHaveBeenCalled();
  });
});

const codeProject = () => buildZip([
  { name: "app/package.json", content: JSON.stringify({ main: "server.js", dependencies: { express: "^4.0.0", lodash: "^4.0.0" } }) },
  { name: "app/server.js", content: 'const express = require("express");\nconst app = express();\nconst r = require("./routes/items");\napp.use("/api/items", r);\napp.listen(process.env.PORT);\n' },
  { name: "app/routes/items.js", content: 'const router = require("express").Router();\nconst { requireAuth } = require("../auth");\nrouter.get("/", requireAuth, list);\nfunction list() {}\nmodule.exports = router;\n' },
  { name: "app/auth.js", content: "exports.requireAuth = (req, res, next) => next();\n" },
  { name: "app/models/Item.js", content: 'const mongoose = require("mongoose");\nmodule.exports = mongoose.model("Item", new mongoose.Schema({ name: { type: String, required: true } }));\n' },
  { name: "app/.env", content: "TOKEN=never-store-me" },
]);

describe("import worker: code analysis", () => {
  test("stores symbols, dependencies and insights, tied to the same analysis and owner", async () => {
    const { project, job } = await setup(await codeProject());
    await runOne(job);
    expect(job.status).toBe("completed");

    const [analysis] = Analysis.__docs;
    expect(analysis.insights.counts).toMatchObject({ routes: 1, models: 1 });
    expect(analysis.insights.frameworks).toContain("Express");
    expect(analysis.insights.entryPoints.map((e) => e.path)).toContain("server.js");

    const route = CodeSymbol.__docs.find((x) => x.type === "route");
    expect(route).toMatchObject({ name: "GET /api/items", ownerId: alice, projectId: project._id, analysisId: analysis._id });
    expect(route.details).toMatchObject({ auth: "required", authVia: "requireAuth", mounted: true, handler: "list" });
    expect(CodeSymbol.__docs.find((x) => x.type === "model")).toMatchObject({ name: "Item" });

    expect(Dependency.__docs.map((d) => `${d.name}:${d.status}`).sort()).toEqual(["express:used", "lodash:possibly-unused"]);
    Dependency.__docs.forEach((d) => expect(d).toMatchObject({ ownerId: alice, projectId: project._id, analysisId: analysis._id }));

    const files = Object.fromEntries(CodeFile.__docs.map((f) => [f.path, f]));
    expect(files["routes/items.js"]).toMatchObject({ parseStatus: "parsed", symbolCount: 2 });
    expect(files["routes/items.js"].imports.find((i) => i.source === "../auth").resolved).toBe("auth.js");
    expect(files["server.js"].envVars).toEqual(["PORT"]);
    // Frameworks come from what package.json declares; mongoose is imported but not declared here.
    expect(project.techStack.frameworks).toEqual(["Express"]);
    expect(analysis.insights.undeclaredPackages).toEqual([{ name: "mongoose", files: 1 }]);
  });

  test("source text and secret values are never stored", async () => {
    const { job } = await setup(await codeProject());
    await runOne(job);
    const everything = JSON.stringify([Analysis.__docs, CodeFile.__docs, CodeSymbol.__docs, Dependency.__docs]);
    expect(everything).not.toContain("never-store-me");
    expect(everything).not.toContain("app.listen(process.env.PORT)"); // no source lines
    expect(everything).not.toContain("module.exports = router");
  });

  test("a re-import replaces symbols and dependencies instead of piling up", async () => {
    const first = await setup(await codeProject());
    await runOne(first.job);
    const symbols = CodeSymbol.__docs.length;
    const deps = Dependency.__docs.length;
    await queue.enqueue({ ownerId: alice, projectId: first.project._id, repositoryId: first.repo._id, revision: first.repo.revision });
    await runOne(await queue.claimNext("w1"));
    expect(CodeSymbol.__docs).toHaveLength(symbols);
    expect(Dependency.__docs).toHaveLength(deps);
    expect(new Set(CodeSymbol.__docs.map((x) => x.analysisId)).size).toBe(1);
  });

  test("if code analysis itself breaks, the file inventory is still saved and the import completes", async () => {
    analyzeProject.mockRejectedValueOnce(new Error("analyser bug"));
    const { job } = await setup(await codeProject());
    await runOne(job);
    expect(job.status).toBe("completed");
    expect(Analysis.__docs[0].insights.failed).toBe(true);
    expect(CodeFile.__docs.length).toBeGreaterThan(0);
    expect(CodeSymbol.__docs).toHaveLength(0);
  });

  test("failed code analysis does not mark the file rows as analysed", async () => {
    analyzeProject.mockRejectedValueOnce(new Error("analyser bug"));
    const { job } = await setup(await codeProject());
    await runOne(job);
    CodeFile.__docs.forEach((f) => expect(f.parseStatus || "not_analysed").toBe("not_analysed"));
  });

  test("an oversized symbol payload is trimmed rather than rejected", async () => {
    const big = "x".repeat(3000);
    const fields = Array.from({ length: 200 }, (_, i) => `f${i}: { type: String, default: "${big.slice(0, 40)}" }`).join(",");
    const zip = await buildZip([{ name: "m.js", content: `const mongoose = require("mongoose");\nmodule.exports = mongoose.model("Big", new mongoose.Schema({ ${fields} }));\n` }]);
    const { job } = await setup(zip);
    await runOne(job);
    expect(job.status).toBe("completed");
    const model = CodeSymbol.__docs.find((x) => x.type === "model");
    expect(model.details.fields.length).toBeLessThanOrEqual(200);
    expect(JSON.stringify(model.details).length).toBeLessThan(40000);
  });
});

