process.env.MAX_ZIP_MB = "1"; // must be set before the limits module loads

jest.mock("../models/User", () => ({ findById: jest.fn(), findOne: jest.fn() }));
jest.mock("../models/Project", () => require("./workerHarness").models.project());
jest.mock("../models/Repository", () => require("./workerHarness").models.repository());
jest.mock("../models/Analysis", () => require("./workerHarness").models.analysis());
jest.mock("../models/CodeFile", () => require("./workerHarness").models.codeFile());
jest.mock("../models/AnalysisJob", () => require("./workerHarness").models.job());
jest.mock("../models/CodeSymbol", () => require("./workerHarness").models.symbol());
jest.mock("../models/Dependency", () => require("./workerHarness").models.dependency());
jest.mock("../models/Documentation", () => require("./workerHarness").models.documentation());
jest.mock("../models/DocumentationVersion", () => require("./workerHarness").models.docVersion());
jest.mock("../services/archiveStorage", () => ({ get: jest.fn(), put: jest.fn().mockResolvedValue({}), remove: jest.fn().mockResolvedValue({}) }));
jest.mock("../utils/logActivity", () => jest.fn().mockResolvedValue(undefined));
jest.mock("../utils/notify", () => jest.fn().mockResolvedValue(undefined));

const request = require("supertest");
const { query, makeFakeUser, accessToken } = require("./helpers");
const User = require("../models/User");
const Project = require("../models/Project");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const CodeFile = require("../models/CodeFile");
const AnalysisJob = require("../models/AnalysisJob");
const CodeSymbol = require("../models/CodeSymbol");
const Dependency = require("../models/Dependency");
const storage = require("../services/archiveStorage");
const { buildZip } = require("./zipHelper");
const app = require("../server");

const alice = makeFakeUser({ _id: "64a000000000000000000001" });
const bob = makeFakeUser({ _id: "64a000000000000000000002" });
[alice, bob].forEach((u) => u.devices.push({ deviceLabel: "Laptop" }));
const as = (u) => ({ Authorization: `Bearer ${accessToken(u._id, "dev1", { type: "access" })}` });

let zip, project;
beforeAll(async () => { zip = await buildZip([{ name: "a.js", content: "1" }, { name: "b.ts", content: "2" }]); });
beforeEach(() => {
  [Project, Repository, Analysis, CodeFile, CodeSymbol, Dependency, AnalysisJob].forEach((m) => m.__reset());
  jest.clearAllMocks();
  User.findById.mockImplementation((id) => query([alice, bob].find((u) => u._id === id) || null));
  project = Project.__seed({ ownerId: alice._id, name: "Shop" });
});

const upload = (u, id, buffer = zip, name = "code.zip") => request(app).post(`/api/projects/${id}/repository/zip`).set(as(u)).attach("archive", buffer, name);

describe("ZIP import: upload", () => {
  test("requires sign-in", async () => {
    expect((await request(app).post(`/api/projects/${project._id}/repository/zip`).attach("archive", zip, "a.zip")).status).toBe(401);
  });

  test("accepts a ZIP, stores it privately and queues a job (202), exposing no internals", async () => {
    const res = await upload(alice, project._id);
    expect(res.status).toBe(202);
    expect(res.body.job).toMatchObject({ status: "queued", type: "import" });
    expect(res.body.repository.archive.fileName).toBe("code.zip");
    expect(JSON.stringify(res.body)).not.toMatch(/storageKey|ownerId|sha256/);

    const [key] = storage.put.mock.calls[0].slice(1);
    expect(key).toMatch(new RegExp(`^docmind-ai/${alice._id}/projects/${project._id}/[a-f0-9]{16}\\.zip$`));
    expect(Repository.__docs[0]).toMatchObject({ ownerId: alice._id, projectId: project._id, provider: "zip" });
    expect(AnalysisJob.__docs[0]).toMatchObject({ ownerId: alice._id, projectId: project._id, status: "queued" });
    expect(project.analysisStatus).toBe("queued");
  });

  test("does not process the archive inside the request", async () => {
    await upload(alice, project._id);
    expect(Analysis.__docs).toHaveLength(0);
    expect(CodeFile.__docs).toHaveLength(0);
  });

  test("rejects a missing file, a wrong extension, and a fake ZIP", async () => {
    expect((await request(app).post(`/api/projects/${project._id}/repository/zip`).set(as(alice))).status).toBe(400);
    expect((await upload(alice, project._id, zip, "code.exe")).status).toBe(400);
    const fake = await upload(alice, project._id, Buffer.from("just some text pretending to be a zip, long enough"), "fake.zip");
    expect(fake.status).toBe(400);
    expect(fake.body.message).toMatch(/not a valid ZIP/);
    expect(storage.put).not.toHaveBeenCalled();
    expect(AnalysisJob.__docs).toHaveLength(0);
  });

  test("rejects an upload over the size limit", async () => {
    const big = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(1.5 * 1024 * 1024)]);
    const res = await upload(alice, project._id, big);
    expect(res.status).toBe(413);
    expect(storage.put).not.toHaveBeenCalled();
  });

  test("another user cannot import into your project", async () => {
    const res = await upload(bob, project._id);
    expect(res.status).toBe(404);
    expect(storage.put).not.toHaveBeenCalled();
    expect(Repository.__docs).toHaveLength(0);
  });

  test("an archived project cannot be imported into", async () => {
    project.status = "archived";
    expect((await upload(alice, project._id)).status).toBe(409);
    expect(storage.put).not.toHaveBeenCalled();
  });

  test("a second upload while an import is running is refused before touching storage", async () => {
    expect((await upload(alice, project._id)).status).toBe(202);
    storage.put.mockClear();
    const again = await upload(alice, project._id);
    expect(again.status).toBe(409);
    expect(storage.put).not.toHaveBeenCalled();
    expect(AnalysisJob.__docs).toHaveLength(1);
  });

  test("if two requests race past the check, the loser is rejected and its archive is cleaned up", async () => {
    AnalysisJob.__seed({ ownerId: alice._id, projectId: project._id, status: "running" });
    // simulate the race: the pre-check sees nothing, but the unique index fires on insert
    const realFindOne = AnalysisJob.findOne;
    AnalysisJob.findOne = jest.fn(() => ({ then: (res) => Promise.resolve(null).then(res) }));
    const res = await upload(alice, project._id);
    AnalysisJob.findOne = realFindOne;
    expect(res.status).toBe(409);
    expect(storage.remove).toHaveBeenCalledWith(expect.stringMatching(/\.zip$/));
  });

  test("replacing the code removes the old archive from storage", async () => {
    await upload(alice, project._id);
    AnalysisJob.__docs[0].active = false;
    AnalysisJob.__docs[0].status = "completed";
    const other = await buildZip([{ name: "c.js", content: "different" }]);
    expect((await upload(alice, project._id, other)).status).toBe(202);
    expect(Repository.__docs).toHaveLength(1);
    expect(storage.remove).toHaveBeenCalledWith(storage.put.mock.calls[0][1]);
  });
});

describe("ZIP import: status, files, jobs", () => {
  async function importedProject(owner = alice) {
    const p = Project.__seed({ ownerId: owner._id, name: `P-${Math.random()}` });
    const repo = Repository.__seed({ projectId: p._id, ownerId: owner._id, revision: "rev1", archive: { fileName: "x.zip", sizeBytes: 5, sha256: "s", storageKey: "k" } });
    const analysis = Analysis.__seed({ ownerId: owner._id, projectId: p._id, repositoryId: repo._id, revision: "rev1", status: "completed", totalFiles: 3, supportedFiles: 2, languages: [{ name: "JavaScript", files: 2 }] });
    repo.latestAnalysisId = analysis._id;
    [["src/a.js", "JavaScript", "source"], ["src/b.js", "JavaScript", "source"], ["README.md", "Markdown", "docs"]].forEach(([path, language, kind]) =>
      CodeFile.__seed({ ownerId: owner._id, projectId: p._id, analysisId: analysis._id, path, language, kind, sizeBytes: 10 }));
    return p;
  }

  test("GET /repository returns repository, analysis and latest job for the owner only", async () => {
    const p = await importedProject();
    AnalysisJob.__seed({ ownerId: alice._id, projectId: p._id, status: "completed", active: false });
    const res = await request(app).get(`/api/projects/${p._id}/repository`).set(as(alice));
    expect(res.status).toBe(200);
    expect(res.body.repository.revision).toBe("rev1");
    expect(res.body.analysis).toMatchObject({ totalFiles: 3, supportedFiles: 2 });
    expect(res.body.job.status).toBe("completed");
    expect((await request(app).get(`/api/projects/${p._id}/repository`).set(as(bob))).status).toBe(404);
  });

  test("a project with nothing imported returns empty values", async () => {
    const res = await request(app).get(`/api/projects/${project._id}/repository`).set(as(alice));
    expect(res.body).toEqual({ repository: null, analysis: null, job: null });
  });

  test("lists files with filters, search and paging; strangers get 404", async () => {
    const p = await importedProject();
    const url = `/api/projects/${p._id}/files`;
    expect((await request(app).get(url).set(as(alice))).body.total).toBe(3);
    expect((await request(app).get(`${url}?language=JavaScript`).set(as(alice))).body.files.map((f) => f.path)).toEqual(["src/a.js", "src/b.js"]);
    expect((await request(app).get(`${url}?kind=docs`).set(as(alice))).body.files).toHaveLength(1);
    expect((await request(app).get(`${url}?q=src/`).set(as(alice))).body.total).toBe(2);
    expect((await request(app).get(`${url}?q=.*`).set(as(alice))).body.total).toBe(0); // regex characters are literal
    expect((await request(app).get(`${url}?limit=1&page=2`).set(as(alice))).body.files.map((f) => f.path)).toEqual(["src/a.js"]);
    expect((await request(app).get(`${url}?kind=weird`).set(as(alice))).status).toBe(400);
    expect((await request(app).get(`${url}?limit=9999`).set(as(alice))).status).toBe(400);
    expect((await request(app).get(url).set(as(bob))).status).toBe(404);
  });

  test("file rows never include hashes, owners or storage details", async () => {
    const p = await importedProject();
    const res = await request(app).get(`/api/projects/${p._id}/files`).set(as(alice));
    expect(JSON.stringify(res.body)).not.toMatch(/ownerId|sha256|analysisId|storageKey/);
  });

  test("job status can be polled by its owner only", async () => {
    const job = AnalysisJob.__seed({ ownerId: alice._id, projectId: project._id, status: "running", progress: { stage: "scanning", percent: 40 } });
    const mine = await request(app).get(`/api/projects/${project._id}/jobs/${job._id}`).set(as(alice));
    expect(mine.body.job).toMatchObject({ status: "running", progress: { stage: "scanning", percent: 40 } });
    expect((await request(app).get(`/api/projects/${project._id}/jobs/${job._id}`).set(as(bob))).status).toBe(404);
    expect((await request(app).get(`/api/projects/${project._id}/jobs/not-an-id`).set(as(alice))).status).toBe(404);
    const other = Project.__seed({ ownerId: alice._id, name: "Other" });
    expect((await request(app).get(`/api/projects/${other._id}/jobs/${job._id}`).set(as(alice))).status).toBe(404); // right owner, wrong project
  });

  test("cancelling a queued job cancels it and resets the project status", async () => {
    project.analysisStatus = "queued";
    const job = AnalysisJob.__seed({ ownerId: alice._id, projectId: project._id });
    const res = await request(app).post(`/api/projects/${project._id}/jobs/${job._id}/cancel`).set(as(alice));
    expect(res.body).toMatchObject({ outcome: "cancelled", job: { status: "cancelled" } });
    expect(project.analysisStatus).toBe("not_analysed");
  });

  test("cancelling a running job flags it for the worker", async () => {
    const job = AnalysisJob.__seed({ ownerId: alice._id, projectId: project._id, status: "running", lockedBy: "w1" });
    const res = await request(app).post(`/api/projects/${project._id}/jobs/${job._id}/cancel`).set(as(alice));
    expect(res.body.outcome).toBe("cancelling");
    expect(job.cancelRequested).toBe(true);
    expect((await request(app).post(`/api/projects/${project._id}/jobs/${job._id}/cancel`).set(as(bob))).status).toBe(404);
  });

  test("removing imported code is blocked while importing, then clears everything and the archive", async () => {
    const p = await importedProject();
    const job = AnalysisJob.__seed({ ownerId: alice._id, projectId: p._id, status: "running" });
    expect((await request(app).delete(`/api/projects/${p._id}/repository`).set(as(alice))).status).toBe(409);
    job.active = false; job.status = "completed";
    p.analysisStatus = "completed"; p.techStack.languages = ["JavaScript"];

    const res = await request(app).delete(`/api/projects/${p._id}/repository`).set(as(alice));
    expect(res.status).toBe(200);
    expect(Repository.__docs.filter((r) => r.projectId === p._id)).toHaveLength(0);
    expect(CodeFile.__docs.filter((f) => f.projectId === p._id)).toHaveLength(0);
    expect(Analysis.__docs.filter((a) => a.projectId === p._id)).toHaveLength(0);
    expect(storage.remove).toHaveBeenCalledWith("k");
    expect(p).toMatchObject({ analysisStatus: "not_analysed" });
    expect(p.techStack.languages).toEqual([]);
  });

  test("deleting data for one project never touches another user's", async () => {
    const mine = await importedProject(alice);
    const theirs = await importedProject(bob);
    await request(app).delete(`/api/projects/${mine._id}/repository`).set(as(alice));
    expect(CodeFile.__docs.every((f) => f.projectId === theirs._id)).toBe(true);
    expect(CodeFile.__docs).toHaveLength(3);
    expect((await request(app).delete(`/api/projects/${theirs._id}/repository`).set(as(alice))).status).toBe(404);
  });
});

describe("code analysis endpoints", () => {
  let p; let analysis;
  beforeEach(() => {
    p = Project.__seed({ ownerId: alice._id, name: `Code-${Math.random()}` });
    const repo = Repository.__seed({ projectId: p._id, ownerId: alice._id, revision: "r", archive: { fileName: "x.zip", sizeBytes: 1, sha256: "s", storageKey: "k" } });
    analysis = Analysis.__seed({ ownerId: alice._id, projectId: p._id, repositoryId: repo._id, revision: "r", status: "completed", insights: { cycles: [["a.js", "b.js"]] } });
    repo.latestAnalysisId = analysis._id;
    const base = { ownerId: alice._id, projectId: p._id, analysisId: analysis._id };
    CodeSymbol.__seed({ ...base, type: "function", name: "helper", file: "lib.js", line: 3, exported: true, details: { params: [] } });
    CodeSymbol.__seed({ ...base, type: "component", name: "App", file: "App.jsx", line: 1, details: { props: [] } });
    CodeSymbol.__seed({ ...base, type: "route", name: "GET /api/x", file: "r.js", line: 5, details: { method: "GET", fullPath: "/api/x", auth: "required" } });
    CodeSymbol.__seed({ ...base, type: "route", name: "POST /api/x", file: "r.js", line: 6, details: { method: "POST", fullPath: "/api/x", auth: "none-detected" } });
    CodeSymbol.__seed({ ...base, type: "model", name: "Thing", file: "m.js", line: 2, details: { fields: [{ path: "a", type: "String" }] } });
    Dependency.__seed({ ...base, manifestPath: "package.json", name: "express", version: "4", depType: "dependencies", usedBy: 2, status: "used" });
    Dependency.__seed({ ...base, manifestPath: "package.json", name: "lodash", version: "4", depType: "dependencies", usedBy: 0, status: "possibly-unused", reason: "r" });
    Dependency.__seed({ ...base, manifestPath: "package.json", name: "jest", version: "29", depType: "devDependencies", usedBy: 0, status: "used" });
    CodeFile.__seed({ ...base, path: "a.js", parseStatus: "parsed", imports: [{ source: "./b", kind: "internal", resolved: "b.js" }, { source: "express", kind: "package" }] });
    CodeFile.__seed({ ...base, path: "b.js", parseStatus: "parsed", imports: [{ source: "./a", kind: "internal", resolved: "a.js" }] });
  });
  const get = (path, u = alice) => request(app).get(`/api/projects/${p._id}${path}`).set(as(u));

  test("lists symbols, filtered by type, name and file", async () => {
    expect((await get("/symbols")).body.total).toBe(5);
    expect((await get("/symbols?type=function")).body.symbols.map((s) => s.name)).toEqual(["helper"]);
    expect((await get("/symbols?q=app")).body.symbols.map((s) => s.name)).toEqual(["App"]);
    expect((await get("/symbols?file=r.js")).body.total).toBe(2);
    expect((await get("/symbols?exported=true")).body.total).toBe(1);
    expect((await get("/symbols?type=weird")).status).toBe(400);
  });

  test("lists endpoints, filtered by method and by whether authentication was detected", async () => {
    const all = (await get("/endpoints")).body;
    expect(all.symbols.map((s) => s.name)).toEqual(["GET /api/x", "POST /api/x"]);
    expect((await get("/endpoints?method=post")).body.symbols.map((s) => s.name)).toEqual(["POST /api/x"]);
    expect((await get("/endpoints?auth=none-detected")).body.symbols.map((s) => s.name)).toEqual(["POST /api/x"]);
    expect((await get("/endpoints?auth=maybe")).status).toBe(400);
  });

  test("lists models and dependencies", async () => {
    expect((await get("/models")).body.symbols[0]).toMatchObject({ name: "Thing", details: { fields: [{ path: "a" }] } });
    expect((await get("/dependencies")).body.dependencies.map((d) => d.name)).toEqual(["express", "jest", "lodash"]);
    expect((await get("/dependencies?type=devDependencies")).body.dependencies.map((d) => d.name)).toEqual(["jest"]);
    expect((await get("/dependencies?status=possibly-unused")).body.dependencies.map((d) => d.name)).toEqual(["lodash"]);
  });

  test("returns the import graph with cycles, internal edges only", async () => {
    const g = (await get("/graph")).body;
    expect(g.edges).toEqual([{ from: "a.js", to: "b.js" }, { from: "b.js", to: "a.js" }]);
    expect(g.cycles).toEqual([["a.js", "b.js"]]);
    expect(g.truncated).toBe(false);
  });

  test("another user gets 404 from every code endpoint, and an unanalysed project returns empty results", async () => {
    for (const path of ["/symbols", "/endpoints", "/models", "/dependencies", "/graph"]) expect((await get(path, bob)).status).toBe(404);
    const empty = Project.__seed({ ownerId: alice._id, name: "Empty" });
    expect((await request(app).get(`/api/projects/${empty._id}/symbols`).set(as(alice))).body).toMatchObject({ symbols: [], total: 0 });
    expect((await request(app).get(`/api/projects/${empty._id}/dependencies`).set(as(alice))).body.dependencies).toEqual([]);
  });

  test("never returns data from another user's analysis, even with a guessed project id", async () => {
    const theirs = Project.__seed({ ownerId: bob._id, name: "Theirs" });
    const repo = Repository.__seed({ projectId: theirs._id, ownerId: bob._id, revision: "r", archive: { sha256: "s", storageKey: "k" } });
    const a = Analysis.__seed({ ownerId: bob._id, projectId: theirs._id, repositoryId: repo._id, revision: "r", status: "completed" });
    repo.latestAnalysisId = a._id;
    CodeSymbol.__seed({ ownerId: bob._id, projectId: theirs._id, analysisId: a._id, type: "function", name: "bobSecret", file: "x.js" });
    expect((await request(app).get(`/api/projects/${theirs._id}/symbols`).set(as(alice))).status).toBe(404);
    expect(JSON.stringify((await get("/symbols")).body)).not.toContain("bobSecret");
  });

  test("file rows expose parse status and imports but no source text", async () => {
    const res = await get("/files");
    expect(res.body.files[0]).toMatchObject({ parseStatus: "parsed" });
    expect(JSON.stringify(res.body)).not.toMatch(/ownerId|analysisId/);
  });

  test("removing imported code also removes symbols and dependencies", async () => {
    expect((await request(app).delete(`/api/projects/${p._id}/repository`).set(as(alice))).status).toBe(200);
    expect(CodeSymbol.__docs.filter((x) => x.projectId === p._id)).toHaveLength(0);
    expect(Dependency.__docs.filter((x) => x.projectId === p._id)).toHaveLength(0);
  });
});

