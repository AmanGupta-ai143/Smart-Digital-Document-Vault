const mongoose = require("mongoose");

const documentationSuggestionSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    changeRecordId: { type: mongoose.Schema.Types.ObjectId, ref: "ChangeRecord", required: true, index: true },
    documentationId: { type: mongoose.Schema.Types.ObjectId, ref: "Documentation", default: null },
    sectionType: { type: String, default: "overview" },
    changedFile: { type: String, default: "" },
    changedSymbol: { type: String, default: "" },
    previousBehaviour: { type: String, default: "" },
    proposedContent: { type: String, required: true },
    sourceReferences: { type: [String], default: [] },
    confidence: { type: String, enum: ["high", "medium", "low"], default: "medium" },
    reviewStatus: {
      type: String,
      enum: ["pending", "approved", "rejected", "deferred"],
      default: "pending",
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

documentationSuggestionSchema.index({ projectId: 1, ownerId: 1, reviewStatus: 1 });

module.exports = mongoose.model("DocumentationSuggestion", documentationSuggestionSchema);
