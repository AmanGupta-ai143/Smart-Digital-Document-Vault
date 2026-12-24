const mongoose = require("mongoose");

/**
 * A unit of background work. The API creates jobs; a separate worker process claims and runs them.
 * `active` is true while a job is queued or running, and a partial unique index allows only one
 * active job per project, so concurrent requests cannot start two imports.
 */
const analysisJobSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    repositoryId: { type: mongoose.Schema.Types.ObjectId, ref: "Repository" }, // import jobs only
    type: { type: String, enum: ["import", "documentation"], default: "import" },
    options: { types: [String] }, // documentation jobs: which documents to write
    revision: String,

    status: { type: String, enum: ["queued", "running", "completed", "failed", "cancelled"], default: "queued" },
    active: { type: Boolean, default: true },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    runAfter: { type: Date, default: Date.now },
    lockedBy: String,
    lockedUntil: Date,
    cancelRequested: { type: Boolean, default: false },

    progress: { stage: { type: String, default: "queued" }, percent: { type: Number, default: 0 } },
    error: String, // always a safe, user-facing message
    result: {
      analysisId: mongoose.Schema.Types.ObjectId,
      totalFiles: Number,
      generated: [String],
      failed: [{ _id: false, type: String, error: String }],
      tokens: { input: Number, output: Number },
    },
    startedAt: Date,
    finishedAt: Date,
  },
  { timestamps: true }
);

analysisJobSchema.index({ projectId: 1 }, { unique: true, partialFilterExpression: { active: true } });
analysisJobSchema.index({ status: 1, runAfter: 1, createdAt: 1 });
analysisJobSchema.index({ status: 1, lockedUntil: 1 });
analysisJobSchema.index({ projectId: 1, createdAt: -1 });

module.exports = mongoose.model("AnalysisJob", analysisJobSchema);
