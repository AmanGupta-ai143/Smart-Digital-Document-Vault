const { calculateCompletenessScore, buildHealthReport } = require("../services/analytics");
const { encrypt, decrypt, isEncrypted } = require("../utils/crypto");

describe("Phase 10: Analytics, Health, and Security", () => {
  test("calculates weighted completeness score", () => {
    const docs = [
      { type: "overview", content: "This is a detailed project overview section." },
      { type: "api", content: "This is a detailed API documentation section." },
    ];
    const res = calculateCompletenessScore(docs);
    expect(res.score).toBe(40);
    expect(res.categories.overview).toBe(100);
    expect(res.categories.database).toBe(0);
  });

  test("builds documentation health report", () => {
    const report = buildHealthReport({
      docs: [{ type: "overview", content: "Detailed overview content here.", sourceRevision: "rev-1" }],
      suggestions: [{ reviewStatus: "pending", sectionType: "api" }],
      latestRevision: "rev-2",
    });
    expect(report.healthy).toBe(false);
    expect(report.issueCount).toBeGreaterThan(0);
  });

  test("encrypts and decrypts 2FA / integration secrets with AES-256-GCM", () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const enc = encrypt(secret);
    expect(isEncrypted(enc)).toBe(true);
    expect(enc).not.toContain(secret);
    expect(decrypt(enc)).toBe(secret);
  });
});
