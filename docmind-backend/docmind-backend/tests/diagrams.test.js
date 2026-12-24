const { buildDiagrams, validateDiagram, detectCircularDependencies } = require("../services/diagrams");

describe("Phase 6: diagrams service", () => {
  const files = [
    { path: "src/pages/Home.jsx", imports: [{ kind: "internal", resolved: "src/components/Card.jsx" }] },
    { path: "src/components/Card.jsx", imports: [] },
    { path: "routes/users.js", imports: [{ kind: "internal", resolved: "services/userService.js" }] },
    { path: "services/userService.js", imports: [{ kind: "internal", resolved: "models/User.js" }] },
    { path: "models/User.js", imports: [] },
  ];
  const symbols = [
    { type: "route", name: "GET /users", file: "routes/users.js", details: { middleware: ["requireAuth"], handler: "listUsers" } },
    { type: "model", name: "User", file: "models/User.js", details: { fields: [{ name: "email", type: "String" }] } },
  ];

  test("builds system, frontend, backend, api, database, and dependency diagrams", () => {
    const out = buildDiagrams({ files, symbols });
    expect(out.system.mermaid).toContain("flowchart TD");
    expect(out.frontend.mermaid).toContain("src/pages/Home.jsx");
    expect(out.backend.mermaid).toContain("routes/users.js");
    expect(out.api.mermaid).toContain("GET /users");
    expect(out.database.mermaid).toContain("erDiagram");
    expect(out.dependencies.mermaid).toContain("flowchart LR");
    expect(out.validation.system.validationStatus).toBe("valid");
  });

  test("detects circular dependencies", () => {
    const cyclic = [
      { path: "a.js", imports: [{ kind: "internal", resolved: "b.js" }] },
      { path: "b.js", imports: [{ kind: "internal", resolved: "a.js" }] },
    ];
    const cycles = detectCircularDependencies(cyclic);
    expect(cycles.length).toBeGreaterThan(0);
  });

  test("handles insufficient source information", () => {
    const v = validateDiagram(null, { files: [] });
    expect(v.validationStatus).toBe("insufficient");
  });
});
