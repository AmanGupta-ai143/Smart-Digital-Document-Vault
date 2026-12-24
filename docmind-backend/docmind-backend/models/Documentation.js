const mongoose = require("mongoose");

/**
 * One generated document per project and type. `contentStatus` says who stands behind the text:
 *   ai_generated: written by the generator, nobody has reviewed it
 *   user_edited:  a person changed it
 *   verified:     a person marked it as reviewed and correct
 * Regenerating never overwrites edited or verified text; the new draft waits in `proposal` for approval.
 */
const documentationSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    type: { type: String, enum: ["overview", "installation", "architecture", "api", "database", "code", "development"], required: true },
    title: { type: String, required: true, maxlength: 200 },
    content: { type: String, required: true, maxlength: 300000 },
    contentStatus: { type: String, enum: ["ai_generated", "user_edited", "verified"], default: "ai_generated" },
    version: { type: Number, default: 1 },

    sourceRevision: { type: String, required: true }, // the repository revision this text describes
    analysisId: { type: mongoose.Schema.Types.ObjectId, ref: "Analysis" },
    generatedByJob: { type: mongoose.Schema.Types.ObjectId, ref: "AnalysisJob" },
    model: String,
    sources: [String], // real file paths the text is based on
    warnings: [String], // things a reviewer should check (unverified references, missing AI parts, ...)
    generatedAt: Date,
    editedAt: Date,
    verifiedAt: Date,

    proposal: {
      content: { type: String, maxlength: 300000 },
      sources: [String],
      warnings: [String],
      sourceRevision: String,
      model: String,
      generatedAt: Date,
    },
  },
  { timestamps: true }
);

documentationSchema.index({ projectId: 1, type: 1 }, { unique: true });
documentationSchema.index({ ownerId: 1, projectId: 1 });

module.exports = mongoose.model("Documentation", documentationSchema);
