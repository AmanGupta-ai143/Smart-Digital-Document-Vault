process.env.DOCS_RATE_LIMIT_MAX = "1000";
process.env.AI_DAILY_JOB_LIMIT = "3";

jest.mock("../models/User", () => ({ findById: jest.fn(), findOne: jest.fn() }));
["Project:project", "Repository:repository", "Analysis:analysis", "CodeFile:codeFile", "CodeSymbol:symbol", "Dependency:dependency", "Documentation:documentation", "DocumentationVersion:docVersion", "AnalysisJob:job"].forEach(() => {});
jest.mock("../models/Project", () => require("./workerHarness").models.project());
jest.mock("../models/Repository", () => require("./workerHarness").models.repository());
jest.mock("../models/Analysis", () => require("./workerHarness").models.analysis());
jest.mock("../models/CodeFile", () => require("./workerHarness").models.codeFile());
jest.mock("../models/CodeSymbol", () => require("./workerHarness").models.symbol());
jest.mock("../models/Dependency", () => require("./workerHarness").models.dependency());
jest.mock("../models/Documentation", () => require("./workerHarness").models.documentation());
jest.mock("../models/DocumentationVersion", () => require("./workerHarness").models.docVersion());
jest.mock("../models/AnalysisJob", () => require("./workerHarness").models.job());
jest.mock("../services/archiveStorage", () => ({ get: jest.fn(), put: jest.fn(), remove: jest.fn() }));
jest.mock("../utils/logActivity", () => jest.fn().mockResolvedValue(undefined));
jest.mock("../utils/notify", () => jest.fn().mockResolvedValue(undefined));
jest.mock("../config/ai", () => ({ isAiConfigured: jest.fn(() => true), getAiClient: jest.fn() }));

const request = require("supertest");
const { query, makeFakeUser, accessToken } = require("./helpers");
const User = require("../models/User");
const Project = require("../models/Project");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const CodeSymbol = require("../models/CodeSymbol");
const Documentation = require("../models/Documentation");
const DocumentationVersion = require("../models/DocumentationVersion");
const AnalysisJob = require("../models/AnalysisJob");
const { isAiConfigured } = require("../config/ai");
const docService = require("../services/documentation/docService");
const app = require("../server");

const alice = makeFakeUser({ _id: "64a000000000000000000001" });
const bob = makeFakeUser({ _id: "64a000000000000000000002" });
[alice, bob].forEach((u) => u.devices.push({ deviceLabel: "Laptop" }));
const as = (u) => ({ Authorization: `Bearer ${accessToken(u._id, "dev1", { type: "access" })}` });
const all = [Project, Repository, Analysis, CodeSymbol, Documentation, DocumentationVersion, AnalysisJob];

let p; let repo; let analysis;
const url = (path = "") => `/api/projects/${p._id}/docs${path}`;
const get = (path, u = alice) => request(app).get(url(path)).set(as(u));

async function seedDoc(type = "overview", content = "# Hello", extra = {}) {
  const { doc } = await docService.saveGenerated({ project: p, type, result: { content, sources: ["a.js"], warnings: ["check me"], usage: { model: "m" } }, revision: repo.revision, analysisId: analysis._id, jobId: "j0" });
  Object.assign(doc, extra);
  return doc;
}

beforeEach(() => {
  all.forEach((m) => m.__reset());
  jest.clearAllMocks();
  isAiConfigured.mockReturnValue(true);
  User.findById.mockImplementation((id) => query([alice, bob].find((u) => u._id === id) || null));
  p = Project.__seed({ ownerId: alice._id, name: "Shop" });
  repo = Repository.__seed({ projectId: p._id, ownerId: alice._id, revision: "rev1", archive: { sha256: "s", storageKey: "k" } });
  analysis = Analysis.__seed({ ownerId: alice._id, projectId: p._id, repositoryId: repo._id, revision: "rev1", status: "completed", insights: { counts: {} } });
  repo.latestAnalysisId = analysis._id;
});

describe("documentation API: listing and generating", () => {
  test("requires sign-in", async () => {
    expect((await request(app).get(url())).status).toBe(401);
  });

  test("lists all seven types, marking which exist and which are outdated, without sending the text", async () => {
    await seedDoc("overview", "# Hi");
    await seedDoc("api", "# API");
    Documentation.__docs.find((d) => d.type === "api").sourceRevision = "old-rev";
    const res = await get();
    expect(res.body.types.map((t) => t.type)).toEqual(["overview", "installation", "architecture", "api", "database", "code", "development"]);
    const byType = Object.fromEntries(res.body.types.map((t) => [t.type, t]));
    expect(byType.overview).toMatchObject({ contentStatus: "ai_generated", outdated: false });
    expect(byType.api.outdated).toBe(true);
    expect(byType.database.contentStatus).toBeNull();
    expect(JSON.stringify(res.body)).not.toContain("# Hi");
    expect(res.body).toMatchObject({ canGenerate: true, aiConfigured: true, currentRevision: "rev1" });
  });

  test("queues a background job for the chosen documents and answers at once (202)", async () => {
    const res = await request(app).post(url("/generate")).set(as(alice)).send({ types: ["overview", "api"] });
    expect(res.status).toBe(202);
    expect(res.body.job).toMatchObject({ status: "queued", type: "documentation" });
    expect(AnalysisJob.__docs[0]).toMatchObject({ ownerId: alice._id, projectId: p._id, type: "documentation", options: { types: ["overview", "api"] } });
    expect(Documentation.__docs).toHaveLength(0); // nothing is written inside the request
  });

  test("defaults to all documents", async () => {
    await request(app).post(url("/generate")).set(as(alice)).send({});
    expect(AnalysisJob.__docs[0].options.types).toHaveLength(7);
  });

  test("rejects unknown types", async () => {
    expect((await request(app).post(url("/generate")).set(as(alice)).send({ types: ["overview", "secrets"] })).status).toBe(400);
    expect((await request(app).post(url("/generate")).set(as(alice)).send({ types: [] })).status).toBe(400);
    expect(AnalysisJob.__docs).toHaveLength(0);
  });

  test("explains why it cannot generate: no AI key, no analysis, archived project", async () => {
    isAiConfigured.mockReturnValue(false);
    expect((await request(app).post(url("/generate")).set(as(alice)).send({})).status).toBe(503);
    isAiConfigured.mockReturnValue(true);
    repo.latestAnalysisId = null;
    const res = await request(app).post(url("/generate")).set(as(alice)).send({});
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/Import and analyse code/);
    repo.latestAnalysisId = analysis._id;
    analysis.insights = { failed: true };
    expect((await request(app).post(url("/generate")).set(as(alice)).send({})).status).toBe(409);
    analysis.insights = { counts: {} };
    p.status = "archived";
    expect((await request(app).post(url("/generate")).set(as(alice)).send({})).status).toBe(409);
    expect(AnalysisJob.__docs).toHaveLength(0);
  });

  test("only one job at a time per project", async () => {
    expect((await request(app).post(url("/generate")).set(as(alice)).send({})).status).toBe(202);
    expect((await request(app).post(url("/generate")).set(as(alice)).send({})).status).toBe(409);
  });

  test("enforces a daily limit on AI runs per user", async () => {
    for (let i = 0; i < 3; i++) {
      const res = await request(app).post(url("/generate")).set(as(alice)).send({});
      expect(res.status).toBe(202);
      AnalysisJob.__docs.at(-1).active = false;
      AnalysisJob.__docs.at(-1).status = "completed";
    }
    const res = await request(app).post(url("/generate")).set(as(alice)).send({});
    expect(res.status).toBe(429);
    expect(res.body.message).toMatch(/3 documentation runs per day/);
  });

  test("another user cannot generate documentation for your project", async () => {
    expect((await request(app).post(url("/generate")).set(as(bob)).send({})).status).toBe(404);
    expect(AnalysisJob.__docs).toHaveLength(0);
  });
});

describe("documentation API: reading, editing, verifying", () => {
  test("returns a document with its status, sources and warnings", async () => {
    await seedDoc("overview", "# Hello");
    const res = await get("/overview");
    expect(res.body.document).toMatchObject({ type: "overview", content: "# Hello", contentStatus: "ai_generated", sources: ["a.js"], warnings: ["check me"], outdated: false, proposal: null });
    expect(JSON.stringify(res.body)).not.toMatch(/ownerId|generatedByJob|analysisId/);
  });

  test("404 for a document that was not generated, 400 for a type that does not exist", async () => {
    expect((await get("/overview")).status).toBe(404);
    expect((await get("/secrets")).status).toBe(400);
  });

  test("a person's edit is saved as user-edited with a new version", async () => {
    await seedDoc("overview", "# Hello");
    const res = await request(app).put(url("/overview")).set(as(alice)).send({ content: "# My version" });
    expect(res.status).toBe(200);
    expect(res.body.document).toMatchObject({ content: "# My version", contentStatus: "user_edited", version: 2 });
    expect((await get("/overview/versions")).body.versions.map((v) => `${v.version}:${v.author}`)).toEqual(["2:user", "1:ai"]);
  });

  test("version history can be read, including old text", async () => {
    await seedDoc("overview", "# Hello");
    await request(app).put(url("/overview")).set(as(alice)).send({ content: "# Changed" });
    const v1 = await get("/overview/versions/1");
    expect(v1.body.version).toMatchObject({ version: 1, content: "# Hello", author: "ai" });
    expect((await get("/overview/versions/9")).status).toBe(404);
    expect((await get("/overview/versions/abc")).status).toBe(400);
  });

  test("rejects empty or oversized edits", async () => {
    await seedDoc("overview");
    expect((await request(app).put(url("/overview")).set(as(alice)).send({ content: "" })).status).toBe(400);
    expect((await request(app).put(url("/overview")).set(as(alice)).send({ content: 5 })).status).toBe(400);
    expect((await request(app).put(url("/overview")).set(as(alice)).send({ content: "x".repeat(300001) })).status).toBe(400);
  });

  test("verify marks the document as reviewed; editing again removes it", async () => {
    await seedDoc("overview");
    expect((await request(app).post(url("/overview/verify")).set(as(alice))).body.document.contentStatus).toBe("verified");
    expect((await request(app).put(url("/overview")).set(as(alice)).send({ content: "# Again" })).body.document.contentStatus).toBe("user_edited");
  });

  test("proposals can be accepted or discarded, and only exist after an edited document was regenerated", async () => {
    const doc = await seedDoc("overview", "# Hello");
    expect((await request(app).post(url("/overview/proposal/accept")).set(as(alice))).status).toBe(409);
    await docService.editContent(doc, "# Mine");
    await docService.saveGenerated({ project: p, type: "overview", result: { content: "# New AI draft", sources: [], warnings: [], usage: {} }, revision: "rev2", analysisId: analysis._id, jobId: "j9" });

    const shown = (await get("/overview")).body.document;
    expect(shown.content).toBe("# Mine");
    expect(shown.proposal.content).toBe("# New AI draft");

    expect((await request(app).delete(url("/overview/proposal")).set(as(alice))).body.document.proposal).toBeNull();
    await docService.saveGenerated({ project: p, type: "overview", result: { content: "# Another draft", sources: [], warnings: [], usage: {} }, revision: "rev2", analysisId: analysis._id, jobId: "j10" });
    const accepted = (await request(app).post(url("/overview/proposal/accept")).set(as(alice))).body.document;
    expect(accepted).toMatchObject({ content: "# Another draft", contentStatus: "ai_generated", proposal: null });
  });

  test("a document describing an older revision is reported as outdated", async () => {
    await seedDoc("overview");
    repo.revision = "rev2";
    expect((await get("/overview")).body.document.outdated).toBe(true);
  });
});

describe("documentation API: isolation", () => {
  test("another user gets 404 from every endpoint, and nothing changes", async () => {
    await seedDoc("overview", "# Secret plans");
    const calls = [
      get("/", bob), get("/overview", bob), get("/openapi", bob), get("/overview/versions", bob), get("/overview/versions/1", bob),
      request(app).put(url("/overview")).set(as(bob)).send({ content: "hacked" }),
      request(app).post(url("/overview/verify")).set(as(bob)),
      request(app).post(url("/overview/proposal/accept")).set(as(bob)),
      request(app).delete(url("/overview/proposal")).set(as(bob)),
    ];
    for (const res of await Promise.all(calls)) expect(res.status).toBe(404);
    expect(Documentation.__docs[0]).toMatchObject({ content: "# Secret plans", contentStatus: "ai_generated" });
  });

  test("a document is only ever read together with the caller's own project", async () => {
    await seedDoc("overview", "# Mine");
    const bobProject = Project.__seed({ ownerId: bob._id, name: "Bob's" });
    const res = await request(app).get(`/api/projects/${bobProject._id}/docs/overview`).set(as(bob));
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toContain("Mine");
  });
});

describe("OpenAPI export", () => {
  test("is built only from discovered routes and never invents response schemas", async () => {
    const base = { ownerId: alice._id, projectId: p._id, analysisId: analysis._id };
    CodeSymbol.__seed({ ...base, type: "route", name: "POST /api/items", file: "r.js", line: 4, details: { method: "POST", fullPath: "/api/items", auth: "required", authVia: "requireAuth", validators: ["body:name", "body:qty"] } });
    CodeSymbol.__seed({ ...base, type: "route", name: "GET /api/items/:id", file: "r.js", line: 9, details: { method: "GET", fullPath: "/api/items/:id", auth: "none-detected", validators: ["query:expand"] } });
    CodeSymbol.__seed({ ...base, type: "function", name: "helper", file: "x.js" });
    const doc = (await get("/openapi")).body;
    expect(doc.openapi).toBe("3.0.3");
    expect(Object.keys(doc.paths).sort()).toEqual(["/api/items", "/api/items/{id}"]);
    const post = doc.paths["/api/items"].post;
    expect(post["x-authentication-detected"]).toBe(true);
    expect(post["x-authentication-middleware"]).toBe("requireAuth");
    expect(Object.keys(post.requestBody.content["application/json"].schema.properties)).toEqual(["name", "qty"]);
    expect(post.responses).toEqual({ default: { description: "Response structure is not determined from source code." } });
    const getOp = doc.paths["/api/items/{id}"].get;
    expect(getOp.parameters).toEqual([{ name: "id", in: "path", required: true, schema: { type: "string" } }, { name: "expand", in: "query", required: false, schema: {} }]);
  });

  test("needs an analysis first", async () => {
    repo.latestAnalysisId = null;
    expect((await get("/openapi")).status).toBe(409);
  });
});
