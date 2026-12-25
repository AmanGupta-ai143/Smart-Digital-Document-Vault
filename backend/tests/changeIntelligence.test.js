const crypto = require("crypto");
const { detectChanges, analyzeImpact } = require("../services/changeIntelligence");
const { verifyGitHubSignature } = require("../routes/github");

describe("Phase 8: GitHub & Change Intelligence", () => {
  test("detects added, modified, and deleted files", () => {
    const prev = [{ path: "a.js", hash: "1" }, { path: "b.js", hash: "2" }];
    const curr = [{ path: "a.js", hash: "1b" }, { path: "c.js", hash: "3" }];
    const res = detectChanges({ previousFiles: prev, currentFiles: curr });
    expect(res.changedFiles).toEqual([
      { path: "a.js", status: "modified" },
      { path: "c.js", status: "added" },
      { path: "b.js", status: "deleted" },
    ]);
  });

  test("maps changed files to impacted documentation sections", () => {
    const impact = analyzeImpact({
      changedFiles: [{ path: "routes/users.js", status: "modified" }, { path: "models/User.js", status: "modified" }],
    });
    expect(impact.impactSummary).toContain("api");
    expect(impact.impactSummary).toContain("database");
  });

  test("verifies GitHub HMAC-SHA256 webhook signature", () => {
    const secret = "test-secret";
    const body = Buffer.from('{"ref":"refs/heads/main"}');
    const sig = "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex");
    expect(verifyGitHubSignature(body, sig, secret)).toBe(true);
    expect(verifyGitHubSignature(body, "sha256=bad", secret)).toBe(false);
  });
});
