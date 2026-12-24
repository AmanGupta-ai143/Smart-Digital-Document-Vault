const mongoose = require("mongoose");

/** Every state of a document's text, kept so nothing a person wrote is ever lost. */
const versionSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
  documentationId: { type: mongoose.Schema.Types.ObjectId, ref: "Documentation", required: true },
  type: { type: String, required: true },
  version: { type: Number, required: true },
  content: { type: String, required: true, maxlength: 300000 },
  contentStatus: { type: String, enum: ["ai_generated", "user_edited", "verified"], required: true },
  sourceRevision: String,
  author: { type: String, enum: ["ai", "user"], required: true },
  summary: { type: String, maxlength: 200 },
  createdAt: { type: Date, default: Date.now },
});

versionSchema.index({ documentationId: 1, version: -1 });
versionSchema.index({ ownerId: 1, projectId: 1 });

module.exports = mongoose.model("DocumentationVersion", versionSchema);
