const mongoose = require("mongoose");

/**
 * The source a project was imported from. One per project. For ZIP imports the archive itself is
 * kept in private storage so later analysis can re-read it; `revision` identifies the exact
 * content (the archive's SHA-256), and every analysis records which revision it describes.
 */
const repositorySchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    provider: { type: String, enum: ["zip"], default: "zip" }, // "github" is added with GitHub support
    archive: {
      fileName: { type: String, maxlength: 255 },
      sizeBytes: Number,
      sha256: String,
      storageKey: String,
    },
    revision: { type: String, required: true },
    latestAnalysisId: { type: mongoose.Schema.Types.ObjectId, ref: "Analysis" },
    lastImportedAt: Date,
  },
  { timestamps: true }
);

repositorySchema.index({ projectId: 1 }, { unique: true });
repositorySchema.index({ ownerId: 1 });

module.exports = mongoose.model("Repository", repositorySchema);
