const Project = jest.requireActual("../models/Project");

describe("Project schema", () => {
  const owner = "64a000000000000000000001";

  test("derives a lower-case name key and defaults to a fresh, unanalysed project", async () => {
    const p = new Project({ ownerId: owner, name: "  My App " });
    await p.validate();
    expect(p.name).toBe("My App");
    expect(p.nameKey).toBe("my app");
    expect(p.status).toBe("active");
    expect(p.analysisStatus).toBe("not_analysed");
    expect(p.documentationStatus).toBe("none");
  });

  test("requires an owner and a name", async () => {
    await expect(new Project({ name: "x" }).validate()).rejects.toThrow(/ownerId/);
    await expect(new Project({ ownerId: owner }).validate()).rejects.toThrow(/name/);
  });

  test("rejects unknown statuses", async () => {
    await expect(new Project({ ownerId: owner, name: "x", status: "deleted" }).validate()).rejects.toThrow();
  });

  test("declares the per-owner unique name index and the listing index", () => {
    const idx = Project.schema.indexes();
    expect(idx).toEqual(expect.arrayContaining([
      [{ ownerId: 1, nameKey: 1 }, expect.objectContaining({ unique: true })],
      [{ ownerId: 1, status: 1, updatedAt: -1 }, expect.anything()],
    ]));
  });
});
