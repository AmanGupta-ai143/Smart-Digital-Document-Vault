jest.mock("../models/Documentation", () => require("./workerHarness").models.documentation());
jest.mock("../models/DocumentationVersion", () => require("./workerHarness").models.docVersion());
jest.mock("../models/Repository", () => require("./workerHarness").models.repository());
jest.mock("../models/Project", () => require("./workerHarness").models.project());

const Documentation = require("../models/Documentation");
const DocumentationVersion = require("../models/DocumentationVersion");
const Repository = require("../models/Repository");
const Project = require("../models/Project");
const svc = require("../services/documentation/docService");

const owner = "64a000000000000000000001";
let project;
const result = (content, extra = {}) => ({ content, sources: ["a.js"], warnings: [], usage: { model: "m" }, ...extra });
const save = (content, revision = "rev1", jobId = "j1") => svc.saveGenerated({ project, type: "overview", result: result(content), revision, analysisId: "an1", jobId });
const versions = () => DocumentationVersion.__docs.map((v) => `${v.version}:${v.author}:${v.contentStatus}`);

beforeEach(() => {
  [Documentation, DocumentationVersion, Repository, Project].forEach((m) => m.__reset());
  project = Project.__seed({ ownerId: owner, name: "P" });
});

describe("saving generated documentation", () => {
  test("creates the document as unreviewed AI text, version 1, tied to its revision", async () => {
    const { mode, doc } = await save("first");
    expect(mode).toBe("created");
    expect(doc).toMatchObject({ content: "first", contentStatus: "ai_generated", version: 1, sourceRevision: "rev1", ownerId: owner, projectId: project._id, title: "Project overview", model: "m" });
    expect(versions()).toEqual(["1:ai:ai_generated"]);
  });

  test("regenerating untouched AI text replaces it and keeps the old version in history", async () => {
    await save("first");
    const { mode, doc } = await save("second", "rev2", "j2");
    expect(mode).toBe("replaced");
    expect(doc).toMatchObject({ content: "second", version: 2, sourceRevision: "rev2" });
    expect(Documentation.__docs).toHaveLength(1);
    expect(DocumentationVersion.__docs.map((v) => v.content)).toEqual(["first", "second"]);
  });

  test("regenerating a document a person edited NEVER overwrites it: the new draft waits as a proposal", async () => {
    const { doc } = await save("first");
    await svc.editContent(doc, "my careful rewrite");
    const { mode } = await save("ai draft", "rev2", "j2");
    expect(mode).toBe("proposed");
    expect(doc.content).toBe("my careful rewrite");
    expect(doc.contentStatus).toBe("user_edited");
    expect(doc.proposal).toMatchObject({ content: "ai draft", sourceRevision: "rev2" });
    expect(DocumentationVersion.__docs.map((v) => v.content)).not.toContain("ai draft");
  });

  test("the same protection applies to verified documents", async () => {
    const { doc } = await save("first");
    await svc.verify(doc);
    expect((await save("ai draft", "rev2", "j2")).mode).toBe("proposed");
    expect(doc).toMatchObject({ content: "first", contentStatus: "verified" });
  });
});

describe("editing, verifying and proposals", () => {
  test("an edit marks the document as user-edited and records who wrote the version", async () => {
    const { doc } = await save("first");
    await svc.editContent(doc, "changed");
    expect(doc).toMatchObject({ content: "changed", contentStatus: "user_edited", version: 2 });
    expect(doc.editedAt).toBeInstanceOf(Date);
    expect(versions()).toEqual(["1:ai:ai_generated", "2:user:user_edited"]);
  });

  test("saving unchanged text creates no new version", async () => {
    const { doc } = await save("same");
    await svc.editContent(doc, "same");
    expect(doc.version).toBe(1);
    expect(DocumentationVersion.__docs).toHaveLength(1);
  });

  test("verifying marks the text as reviewed; editing it again removes that mark", async () => {
    const { doc } = await save("first");
    await svc.verify(doc);
    expect(doc).toMatchObject({ contentStatus: "verified" });
    expect(doc.verifiedAt).toBeInstanceOf(Date);
    await svc.editContent(doc, "changed after review");
    expect(doc.contentStatus).toBe("user_edited");
    expect(doc.verifiedAt).toBeUndefined();
  });

  test("accepting a proposal replaces the text, bumps the version and records it", async () => {
    const { doc } = await save("first");
    await svc.editContent(doc, "mine");
    await save("ai draft", "rev2", "j2");
    await svc.acceptProposal(doc);
    expect(doc).toMatchObject({ content: "ai draft", contentStatus: "ai_generated", sourceRevision: "rev2", version: 3 });
    expect(doc.proposal).toBeUndefined();
    expect(versions()).toContain("3:ai:ai_generated");
    expect(DocumentationVersion.__docs.map((v) => v.content)).toContain("mine"); // the person's text stays in history
  });

  test("discarding a proposal leaves the document as it was", async () => {
    const { doc } = await save("first");
    await svc.editContent(doc, "mine");
    await save("ai draft", "rev2", "j2");
    await svc.discardProposal(doc);
    expect(doc.proposal).toBeUndefined();
    expect(doc).toMatchObject({ content: "mine", version: 2 });
  });
});

describe("documentation status of a project", () => {
  test("none, generated, then outdated once the code revision moves on", async () => {
    const repo = Repository.__seed({ projectId: project._id, ownerId: owner, revision: "rev1", archive: {} });
    expect(await svc.refreshDocumentationStatus(project._id, owner)).toBe("none");
    await save("x", "rev1");
    expect(await svc.refreshDocumentationStatus(project._id, owner)).toBe("generated");
    expect(project.documentationStatus).toBe("generated");
    repo.revision = "rev2";
    expect(await svc.refreshDocumentationStatus(project._id, owner)).toBe("outdated");
    expect(project.documentationStatus).toBe("outdated");
  });

  test("deleting a project's documentation removes documents and history, nobody else's", async () => {
    await save("x");
    const other = Project.__seed({ ownerId: "64a000000000000000000002", name: "Other" });
    await svc.saveGenerated({ project: other, type: "overview", result: result("theirs"), revision: "r", analysisId: "a", jobId: "j" });
    await svc.deleteDocumentation(project._id, owner);
    expect(Documentation.__docs.map((d) => d.content)).toEqual(["theirs"]);
    expect(DocumentationVersion.__docs.map((d) => d.content)).toEqual(["theirs"]);
  });
});
