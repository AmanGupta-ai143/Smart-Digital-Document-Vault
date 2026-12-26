jest.mock("../models/Project", () => require("./workerHarness").models.project());
jest.mock("../models/Repository", () => require("./workerHarness").models.repository());
jest.mock("../models/Analysis", () => require("./workerHarness").models.analysis());
jest.mock("../models/CodeFile", () => require("./workerHarness").models.codeFile());
jest.mock("../models/AnalysisJob", () => require("./workerHarness").models.job());
jest.mock("../models/CodeSymbol", () => require("./workerHarness").models.symbol());
jest.mock("../models/Dependency", () => require("./workerHarness").models.dependency());
jest.mock("../models/Documentation", () => require("./workerHarness").models.documentation());
jest.mock("../models/DocumentationVersion", () => require("./workerHarness").models.docVersion());
jest.mock("../services/archiveStorage", () => ({ get: jest.fn(), put: jest.fn(), remove: jest.fn() }));
jest.mock("../utils/logActivity", () => jest.fn().mockResolvedValue(undefined));
jest.mock("../config/ai", () => ({ getAiClient: jest.fn(), isAiConfigured: jest.fn(() => true) }));

const crypto = require("crypto");
const Project = require("../models/Project");
const Repository = require("../models/Repository");
const Analysis = require("../models/Analysis");
const CodeFile = require("../models/CodeFile");
const AnalysisJob = require("../models/AnalysisJob");
const CodeSymbol = require("../models/CodeSymbol");
const Dependency = require("../models/Dependency");
const Documentation = require("../models/Documentation");
const DocumentationVersion = require("../models/DocumentationVersion");
const storage = require("../services/archiveStorage");
const { getAiClient } = require("../config/ai");
const queue = require("../services/jobQueue");
const { runOne: runImport } = require("../workers/repositoryWorker");
const { runOne: runDocs } = require("../workers/documentationWorker");
const { buildZip } = require("./zipHelper");
const { SAMPLE, fakeAi } = require("./docHelpers");

const alice = "64a000000000000000000001";
const ALL = ["overview", "installation", "architecture", "api", "database", "code", "development"];
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const all = [Project, Repository, Analysis, CodeFile, CodeSymbol, Dependency, Documentation, DocumentationVersion, AnalysisJob];

/** Imports the sample project through the real import worker, so documentation runs on real analysis output. */
async function importedProject() {
  const zip = await buildZip(Object.entries(SAMPLE).map(([name, content]) => ({ name: `shop/${name}`, content })));
  const project = Project.__seed({ ownerId: alice, name: "Shop", analysisStatus: "queued" });
  const repo = Repository.__seed({ projectId: project._id, ownerId: alice, revision: sha(zip), archive: { fileName: "s.zip", sizeBytes: zip.length, sha256: sha(zip), storageKey: "k" } });
  storage.get.mockResolvedValue(zip);
  await queue.enqueue({ ownerId: alice, projectId: project._id, repositoryId: repo._id, revision: repo.revision });
  await runImport(await queue.claimNext("w1"));
  return { project, repo, zip };
}

async function docJob(project, types) {
  await queue.enqueue({ ownerId: alice, projectId: project._id, type: "documentation", options: { types } });
  return queue.claimNext("w1");
}

beforeEach(() => {
  all.forEach((m) => m.__reset());
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});

describe("documentation worker", () => {
  test("writes all seven documents from a real analysis, each tied to the revision it describes", async () => {
    const { project, repo } = await importedProject();
    getAiClient.mockReturnValue(fakeAi());
    const job = await docJob(project, ALL);
    await runDocs(job);

    expect(job).toMatchObject({ status: "completed", active: false });
    expect(job.result.generated.sort()).toEqual([...ALL].sort());
    expect(job.result.failed).toEqual([]);
    expect(job.result.tokens.input).toBeGreaterThan(0);

    expect(Documentation.__docs.map((d) => d.type).sort()).toEqual([...ALL].sort());
    Documentation.__docs.forEach((d) => expect(d).toMatchObject({ ownerId: alice, projectId: project._id, sourceRevision: repo.revision, contentStatus: "ai_generated", version: 1 }));
    expect(DocumentationVersion.__docs).toHaveLength(7);
    expect(project.documentationStatus).toBe("generated");
  });

  test("the generated documents describe the real code", async () => {
    const { project } = await importedProject();
    getAiClient.mockReturnValue(fakeAi());
    await runDocs(await docJob(project, ["api", "database"]));
    const api = Documentation.__docs.find((d) => d.type === "api").content;
    const db = Documentation.__docs.find((d) => d.type === "database").content;
    expect(api).toContain("`GET /api/items/:id`");
    expect(db).toContain("## Item");
  });

  test("one failing document does not lose the others, and the failure is reported", async () => {
    const { project } = await importedProject();
    getAiClient.mockReturnValue(fakeAi({ "Describe the architecture": Object.assign(new Error("400 bad request"), { retryable: false, userMessage: "The AI service could not complete this request." }) }));
    const job = await docJob(project, ["overview", "architecture", "api"]);
    await runDocs(job);
    expect(job.status).toBe("completed");
    expect(job.result.generated.sort()).toEqual(["api", "overview"]);
    expect(job.result.failed).toEqual([{ type: "architecture", error: "The AI service could not complete this request." }]);
    expect(Documentation.__docs.map((d) => d.type).sort()).toEqual(["api", "overview"]);
  });

  test("if nothing could be written because the AI is busy, the job is retried later", async () => {
    const { project } = await importedProject();
    const busy = Object.assign(new Error("503 UNAVAILABLE"), { retryable: true, userMessage: "The AI service is busy or unreachable. Please try again shortly." });
    getAiClient.mockReturnValue(fakeAi({ "Write the project overview": busy }));
    const job = await docJob(project, ["overview"]);
    await runDocs(job);
    expect(job).toMatchObject({ status: "queued", active: true, attempts: 1 });
    expect(job.runAfter.getTime()).toBeGreaterThan(Date.now());
    expect(Documentation.__docs).toHaveLength(0);
  });

  test("a retry does not pay again for documents this job already wrote", async () => {
    const { project } = await importedProject();
    const ai = fakeAi();
    getAiClient.mockReturnValue(ai);
    const job = await docJob(project, ["overview", "database"]);
    await runDocs(job);
    const callsAfterFirst = ai.generateJson.mock.calls.length;
    job.status = "running"; job.active = true; job.lockedBy = "w1"; job.lockedUntil = new Date(Date.now() + 60000);
    await runDocs(job);
    expect(ai.generateJson.mock.calls.length).toBe(callsAfterFirst);
    expect(job.result.generated.sort()).toEqual(["database", "overview"]);
  });

  test("a document a person edited is not overwritten: the new draft becomes a proposal", async () => {
    const { project } = await importedProject();
    getAiClient.mockReturnValue(fakeAi());
    await runDocs(await docJob(project, ["overview"]));
    const doc = Documentation.__docs[0];
    doc.content = "my careful rewrite"; doc.contentStatus = "user_edited";

    const job = await docJob(project, ["overview"]);
    await runDocs(job);
    expect(job.status).toBe("completed");
    expect(doc.content).toBe("my careful rewrite");
    expect(doc.proposal.content).toContain("Shop is a small online shop API.");
  });

  test("importing new code marks existing documentation as outdated", async () => {
    const { project, repo } = await importedProject();
    getAiClient.mockReturnValue(fakeAi());
    await runDocs(await docJob(project, ["overview"]));
    expect(project.documentationStatus).toBe("generated");

    const changed = await buildZip([{ name: "a.js", content: "export function changed(){}" }]);
    storage.get.mockResolvedValue(changed);
    repo.archive = { ...repo.archive, sha256: sha(changed) }; repo.revision = sha(changed);
    await queue.enqueue({ ownerId: alice, projectId: project._id, repositoryId: repo._id, revision: repo.revision });
    await runImport(await queue.claimNext("w1"));
    expect(project.documentationStatus).toBe("outdated");
  });

  test("refuses to run before code has been imported and analysed", async () => {
    const project = Project.__seed({ ownerId: alice, name: "Empty" });
    getAiClient.mockReturnValue(fakeAi());
    const job = await docJob(project, ["overview"]);
    await runDocs(job);
    expect(job).toMatchObject({ status: "failed" });
    expect(job.error).toMatch(/Import and analyse code/);
  });

  test("a cancelled job writes nothing", async () => {
    const { project } = await importedProject();
    const ai = fakeAi();
    getAiClient.mockReturnValue(ai);
    const job = await docJob(project, ["overview", "api"]);
    job.cancelRequested = true;
    await runDocs(job);
    expect(job.status).toBe("cancelled");
    expect(ai.generateJson).not.toHaveBeenCalled();
    expect(Documentation.__docs).toHaveLength(0);
  });

  test("losing the lease stops quietly", async () => {
    const { project } = await importedProject();
    const ai = fakeAi();
    getAiClient.mockReturnValue(ai);
    const job = await docJob(project, ["overview"]);
    const held = { ...job };
    job.lockedBy = "someone-else";
    await runDocs(held);
    expect(ai.generateJson).not.toHaveBeenCalled();
    expect(job.status).toBe("running");
  });

  test("the AI never receives source code, secrets or other users' data", async () => {
    const { project } = await importedProject();
    Project.__seed({ ownerId: "64a000000000000000000002", name: "Other user's secret project" });
    const ai = fakeAi();
    getAiClient.mockReturnValue(ai);
    await runDocs(await docJob(project, ALL));
    const everything = ai.calls.map((c) => c.prompt).join("\n");
    expect(everything).not.toContain("Other user's secret project");
    expect(everything).not.toContain("abc123"); // README secret line
    expect(everything).not.toContain("res.json(await Item.find())"); // source text
  });
});
