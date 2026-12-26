const { answer, retrieve, NO_EVIDENCE } = require("../services/codeAssistant");

describe("Phase 7: codeAssistant service", () => {
  const context = {
    revision: "rev-123",
    files: [{ path: "routes/auth.js", imports: [{ source: "../middleware/auth" }] }],
    symbols: [{ type: "route", name: "POST /login", file: "routes/auth.js", line: 12, details: { handler: "login" } }],
    docs: [{ type: "overview", title: "Project Overview", content: "Authentication uses JWT." }],
  };

  test("retrieves relevant files and symbols", () => {
    const found = retrieve("Where is authentication implemented?", context);
    expect(found.length).toBeGreaterThan(0);
    expect(found[0].file).toBe("routes/auth.js");
  });

  test("returns NO_EVIDENCE when nothing matches", async () => {
    const ai = { generateJson: jest.fn() };
    const res = await answer("Where is quantum computing?", context, ai);
    expect(res.answer).toBe(NO_EVIDENCE);
    expect(res.sources).toEqual([]);
    expect(ai.generateJson).not.toHaveBeenCalled();
  });

  test("returns grounded answer with citations", async () => {
    const ai = {
      generateJson: jest.fn().mockResolvedValue({
        data: { answer: "Authentication is in routes/auth.js.", citations: [1] },
      }),
    };
    const res = await answer("Where is authentication implemented?", context, ai);
    expect(res.answer).toContain("routes/auth.js");
    expect(res.sources.length).toBe(1);
    expect(res.confidence).toBe("low");
  });
});
