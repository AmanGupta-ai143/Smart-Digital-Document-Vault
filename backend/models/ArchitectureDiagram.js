const mongoose = require("mongoose");

const architectureDiagramSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    analysisId: { type: mongoose.Schema.Types.ObjectId, ref: "Analysis", required: true, index: true },
    diagramType: {
      type: String,
      enum: ["overview", "system", "frontend", "backend", "api", "database", "dependencies"],
      required: true,
    },
    mermaidSource: { type: String, default: "" },
    sourceReferences: { type: [String], default: [] },
    validationStatus: {
      type: String,
      enum: ["valid", "partial", "invalid", "insufficient"],
      default: "valid",
    },
    validationErrors: { type: [String], default: [] },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

architectureDiagramSchema.index({ projectId: 1, ownerId: 1, analysisId: 1, diagramType: 1 });

module.exports = mongoose.model("ArchitectureDiagram", architectureDiagramSchema);
