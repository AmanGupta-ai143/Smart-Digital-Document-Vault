const request = require("supertest");
const { query, makeFakeUser, accessToken } = require("./helpers");

jest.mock("../models/User", () => ({ findById: jest.fn(), findOne: jest.fn() }));
jest.mock("../utils/logActivity", () => jest.fn().mockResolvedValue(undefined));
jest.mock("../services/projectService", () => ({
  hasActiveJob: jest.fn().mockResolvedValue(false),
  deleteRepositoryData: jest.fn().mockResolvedValue(undefined),
  deleteDocumentation: jest.fn().mockResolvedValue(undefined),
  deleteAllProjectsOfUser: jest.fn().mockResolvedValue(undefined),
  refreshAnalysisStatus: jest.fn(),
}));
jest.mock("../utils/notify", () => jest.fn().mockResolvedValue(undefined));

// An in-memory stand-in for the Project collection that honours the filters the routes send,
// so these tests check real isolation behaviour rather than just that a mock was called.
jest.mock("../models/Project", () => {
  const store = [];
  let seq = 1;
  const same = (a, b) => String(a) === String(b);
  const matches = (p, f) =>
    (f._id === undefined || same(p._id, f._id)) &&
    (f.ownerId === undefined || same(p.ownerId, f.ownerId)) &&
    (f.status === undefined || p.status === f.status) &&
    (f.name === undefined || new RegExp(f.name.$regex, f.name.$options).test(p.name));

  const wrap = (data) => ({
    ...data,
    toObject() { return { ...this }; },
    async save() { const i = store.findIndex((x) => same(x._id, this._id)); if (i >= 0) store[i] = this; },
    async deleteOne() { const i = store.findIndex((x) => same(x._id, this._id)); if (i >= 0) store.splice(i, 1); },
  });

  const Project = {
    __store: store,
    __reset() { store.length = 0; seq = 1; },
    __seed(data) {
      const doc = wrap({ _id: `64b0000000000000000001${String(seq++).padStart(2, "0")}`, status: "active", description: "", analysisStatus: "not_analysed", documentationStatus: "none", techStack: { languages: [], frameworks: [] }, ...data });
      store.push(doc);
      return doc;
    },
    find: jest.fn((f) => {
      const rows = store.filter((p) => matches(p, f));
      const chain = { sort: () => chain, skip: () => chain, limit: () => chain, lean: () => Promise.resolve(rows.map((r) => ({ ...r }))) };
      return chain;
    }),
    countDocuments: jest.fn(async (f) => store.filter((p) => matches(p, f)).length),
    findOne: jest.fn(async (f) => store.find((p) => matches(p, f)) || null),
    create: jest.fn(async (data) => {
      if (store.some((p) => String(p.ownerId) === String(data.ownerId) && p.name.toLowerCase() === data.name.toLowerCase())) {
        const e = new Error("dup"); e.code = 11000; throw e;
      }
      return Project.__seed(data);
    }),
  };
  return Project;
});

const User = require("../models/User");
const Project = require("../models/Project");
const logActivity = require("../utils/logActivity");
const projectService = require("../services/projectService");
const app = require("../server");

const alice = makeFakeUser({ _id: "64a000000000000000000001" });
const bob = makeFakeUser({ _id: "64a000000000000000000002" });
[alice, bob].forEach((u) => u.devices.push({ deviceLabel: "Laptop" }));
const as = (u) => ({ Authorization: `Bearer ${accessToken(u._id, "dev1", { type: "access" })}` });

beforeEach(() => {
  jest.clearAllMocks();
  Project.__reset();
  User.findById.mockImplementation((id) => query([alice, bob].find((u) => u._id === id) || null));
});

describe("project API: auth and validation", () => {
  test("requires sign-in", async () => {
    expect((await request(app).get("/api/projects")).status).toBe(401);
    expect((await request(app).post("/api/projects").send({ name: "x" })).status).toBe(401);
  });

  test("creates a project owned by the caller, ignoring client-supplied owner and status fields", async () => {
    const res = await request(app).post("/api/projects").set(as(alice)).send({
      name: "  Billing API ", description: "Payments", ownerId: bob._id, status: "archived", analysisStatus: "completed", techStack: { languages: ["Go"] },
    });
    expect(res.status).toBe(201);
    expect(res.body.project.name).toBe("Billing API");
    expect(res.body.project.ownerId).toBeUndefined();
    const stored = Project.__store[0];
    expect(stored.ownerId).toBe(alice._id);
    expect(stored.status).toBe("active");
    expect(stored.analysisStatus).toBe("not_analysed");
    expect(stored.techStack.languages).toEqual([]);
    expect(logActivity).toHaveBeenCalledWith(alice._id, "project_created", expect.any(String), expect.objectContaining({ projectId: expect.anything() }));
  });

  test.each([["empty", ""], ["blank", "   "], ["too long", "x".repeat(81)]])("rejects a %s name", async (_l, name) => {
    const res = await request(app).post("/api/projects").set(as(alice)).send({ name });
    expect(res.status).toBe(400);
    expect(Project.create).not.toHaveBeenCalled();
  });

  test("rejects an over-long description", async () => {
    const res = await request(app).post("/api/projects").set(as(alice)).send({ name: "ok", description: "d".repeat(501) });
    expect(res.status).toBe(400);
  });

  test("rejects a duplicate name for the same owner (case-insensitive) but allows it for another owner", async () => {
    await request(app).post("/api/projects").set(as(alice)).send({ name: "Shop" });
    const dup = await request(app).post("/api/projects").set(as(alice)).send({ name: "shop" });
    expect(dup.status).toBe(409);
    const other = await request(app).post("/api/projects").set(as(bob)).send({ name: "Shop" });
    expect(other.status).toBe(201);
  });

  test("enforces the per-user project limit", async () => {
    for (let i = 0; i < 25; i++) Project.__seed({ ownerId: alice._id, name: `p${i}` });
    const res = await request(app).post("/api/projects").set(as(alice)).send({ name: "one too many" });
    expect(res.status).toBe(409);
    expect(Project.create).not.toHaveBeenCalled();
  });
});

describe("project API: user isolation", () => {
  let aliceProject;
  beforeEach(() => { aliceProject = Project.__seed({ ownerId: alice._id, name: "Alice App", updatedAt: new Date() }); });

  test("listing shows only the caller's projects", async () => {
    Project.__seed({ ownerId: bob._id, name: "Bob App" });
    const a = await request(app).get("/api/projects").set(as(alice));
    expect(a.body.projects.map((p) => p.name)).toEqual(["Alice App"]);
    const b = await request(app).get("/api/projects").set(as(bob));
    expect(b.body.projects.map((p) => p.name)).toEqual(["Bob App"]);
  });

  test("another user gets 404 (not 403) for read, update, archive, restore and delete", async () => {
    const url = `/api/projects/${aliceProject._id}`;
    const responses = await Promise.all([
      request(app).get(url).set(as(bob)),
      request(app).patch(url).set(as(bob)).send({ name: "Hijacked" }),
      request(app).post(`${url}/archive`).set(as(bob)),
      request(app).post(`${url}/restore`).set(as(bob)),
      request(app).delete(url).set(as(bob)),
    ]);
    responses.forEach((r) => expect(r.status).toBe(404));
    expect(Project.__store).toHaveLength(1);
    expect(Project.__store[0].name).toBe("Alice App");
    expect(Project.__store[0].status).toBe("active");
  });

  test("an id that does not exist looks identical to someone else's", async () => {
    const other = await request(app).get(`/api/projects/${aliceProject._id}`).set(as(bob));
    const missing = await request(app).get("/api/projects/64b0000000000000000009ff").set(as(bob));
    expect(other.status).toBe(missing.status);
    expect(other.body).toEqual(missing.body);
  });

  test("a malformed id is rejected without touching the database", async () => {
    const res = await request(app).get("/api/projects/not-an-id").set(as(alice));
    expect(res.status).toBe(404);
    expect(Project.findOne).not.toHaveBeenCalled();
  });

  test("the owner can read their project and the response hides ownerId", async () => {
    const res = await request(app).get(`/api/projects/${aliceProject._id}`).set(as(alice));
    expect(res.status).toBe(200);
    expect(res.body.project.name).toBe("Alice App");
    expect(res.body.project.ownerId).toBeUndefined();
  });
});

describe("project API: update, archive, delete", () => {
  let p;
  beforeEach(() => { p = Project.__seed({ ownerId: alice._id, name: "Old name" }); });
  const url = () => `/api/projects/${p._id}`;

  test("PATCH changes only name and description", async () => {
    const res = await request(app).patch(url()).set(as(alice)).send({ name: "New name", description: "Docs", ownerId: bob._id, status: "archived", analysisStatus: "completed", documentationStatus: "generated" });
    expect(res.status).toBe(200);
    expect(res.body.project).toMatchObject({ name: "New name", description: "Docs", status: "active", analysisStatus: "not_analysed", documentationStatus: "none" });
    expect(Project.__store[0].ownerId).toBe(alice._id);
  });

  test("PATCH with nothing editable is rejected", async () => {
    expect((await request(app).patch(url()).set(as(alice)).send({ status: "archived" })).status).toBe(400);
  });

  test("archive hides a project from the default list and restore brings it back", async () => {
    expect((await request(app).post(`${url()}/archive`).set(as(alice))).body.project.status).toBe("archived");
    expect((await request(app).get("/api/projects").set(as(alice))).body.projects).toHaveLength(0);
    expect((await request(app).get("/api/projects?status=archived").set(as(alice))).body.projects).toHaveLength(1);
    expect((await request(app).get("/api/projects?status=all").set(as(alice))).body.projects).toHaveLength(1);
    expect((await request(app).post(`${url()}/restore`).set(as(alice))).body.project.status).toBe("active");
    expect((await request(app).get("/api/projects").set(as(alice))).body.projects).toHaveLength(1);
  });

  test("delete removes the project permanently, together with its imported data", async () => {
    expect((await request(app).delete(url()).set(as(alice))).status).toBe(200);
    expect(projectService.deleteRepositoryData).toHaveBeenCalledTimes(1);
    expect(projectService.deleteDocumentation).toHaveBeenCalledTimes(1);
    expect(Project.__store).toHaveLength(0);
    expect((await request(app).get(url()).set(as(alice))).status).toBe(404);
  });

  test("delete is refused while an import is running", async () => {
    projectService.hasActiveJob.mockResolvedValueOnce(true);
    const res = await request(app).delete(url()).set(as(alice));
    expect(res.status).toBe(409);
    expect(projectService.deleteRepositoryData).not.toHaveBeenCalled();
    expect(Project.__store).toHaveLength(1);
  });

  test("search matches names and treats regex characters literally", async () => {
    Project.__seed({ ownerId: alice._id, name: "Shop (v2)" });
    const hit = await request(app).get("/api/projects").query({ q: "shop (v" }).set(as(alice));
    expect(hit.body.projects.map((x) => x.name)).toEqual(["Shop (v2)"]);
    const wild = await request(app).get("/api/projects").query({ q: ".*" }).set(as(alice));
    expect(wild.body.projects).toHaveLength(0);
  });

  test("rejects out-of-range pagination and unknown status filters", async () => {
    expect((await request(app).get("/api/projects?limit=1000").set(as(alice))).status).toBe(400);
    expect((await request(app).get("/api/projects?status=weird").set(as(alice))).status).toBe(400);
  });
});
