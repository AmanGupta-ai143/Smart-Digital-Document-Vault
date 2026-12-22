const mongoose = require("mongoose");

/**
 * One inventory row per file in an analysis. Source text is deliberately not stored here:
 * later phases re-read it from the archive when they need it.
 */
const codeFileSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
  analysisId: { type: mongoose.Schema.Types.ObjectId, ref: "Analysis", required: true },
  path: { type: String, required: true, maxlength: 500 },
  ext: String,
  language: String,
  kind: { type: String, enum: ["source", "config", "docs", "data", "asset", "other"], default: "other" },
  analysable: { type: Boolean, default: false },
  sensitive: { type: Boolean, default: false },
  sizeBytes: { type: Number, default: 0 },
  sha256: String,
  isBinary: { type: Boolean, default: false },
  lines: Number,
  contentScanned: { type: Boolean, default: false },
  skipReason: String,
});

codeFileSchema.index({ analysisId: 1, path: 1 }, { unique: true });
codeFileSchema.index({ projectId: 1, analysisId: 1, language: 1 });
codeFileSchema.index({ ownerId: 1, projectId: 1 });

module.exports = mongoose.model("CodeFile", codeFileSchema);
