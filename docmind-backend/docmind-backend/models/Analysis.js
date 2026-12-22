const mongoose = require("mongoose");

/** Result of one import/scan of a project's repository, tied to the revision it describes. */
const languageSchema = new mongoose.Schema({ name: String, files: Number, bytes: Number, lines: Number, analysable: Boolean }, { _id: false });

const analysisSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    repositoryId: { type: mongoose.Schema.Types.ObjectId, ref: "Repository" },
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: "AnalysisJob" },
    revision: { type: String, required: true },
    status: { type: String, enum: ["running", "completed"], default: "running" },

    totalFiles: { type: Number, default: 0 }, // files recorded in the inventory
    supportedFiles: { type: Number, default: 0 }, // files an analyser exists for today
    unsupportedFiles: { type: Number, default: 0 }, // everything else recorded
    ignoredFiles: { type: Number, default: 0 }, // inside node_modules, .git, build output, ...
    sensitiveFiles: { type: Number, default: 0 }, // likely secrets: listed, never read
    unreadFiles: { type: Number, default: 0 }, // recorded but content not read (too large, etc.)
    skippedCount: { type: Number, default: 0 }, // not recorded at all (unsafe path, symlink, limit)
    truncated: { type: Boolean, default: false },
    totalBytes: { type: Number, default: 0 },

    languages: [languageSchema],
    unrecognisedExtensions: [{ _id: false, ext: String, count: Number }],
    kinds: { type: Map, of: Number },
    skipped: [{ _id: false, path: String, reason: String }],

    completedAt: Date,
  },
  { timestamps: true }
);

analysisSchema.index({ projectId: 1, createdAt: -1 });
analysisSchema.index({ ownerId: 1, projectId: 1 });

module.exports = mongoose.model("Analysis", analysisSchema);
