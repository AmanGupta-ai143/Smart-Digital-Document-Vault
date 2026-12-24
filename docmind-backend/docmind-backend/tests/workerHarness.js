/** Shared setup for tests that need the full set of import-related models backed by in-memory collections. */
const { createCollection } = require("./fakeCollection");

const models = {
  project: () => createCollection({ defaults: () => ({ status: "active", description: "", analysisStatus: "not_analysed", documentationStatus: "none", techStack: { languages: [], frameworks: [] } }) }),
  repository: () => createCollection({ defaults: () => ({ provider: "zip" }), unique: [["projectId"]] }),
  analysis: () => createCollection({ defaults: () => ({ status: "running" }) }),
  codeFile: () => createCollection({ defaults: () => ({ analysable: false, sensitive: false }), unique: [["analysisId", "path"]] }),
  symbol: () => createCollection({ defaults: () => ({ exported: false }) }),
  dependency: () => createCollection(),
  documentation: () => createCollection({ defaults: () => ({ contentStatus: "ai_generated", version: 1, sources: [], warnings: [] }), unique: [["projectId", "type"]] }),
  docVersion: () => createCollection(),
  job: () => createCollection({
    defaults: () => ({ type: "import", status: "queued", active: true, attempts: 0, maxAttempts: 3, runAfter: new Date(), cancelRequested: false, progress: { stage: "queued", percent: 0 } }),
    partialUnique: { field: "projectId", when: { active: true } },
  }),
};

module.exports = { models };
