const mongoose = require("mongoose");

const dependencySchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    analysisId: { type: mongoose.Schema.Types.ObjectId, ref: "Analysis", required: true, index: true },
    sourceFile: { type: String, required: true },
    target: { type: String, required: true },
    kind: { type: String, enum: ["internal", "external", "builtin"], default: "internal" },
  },
  { timestamps: true }
);

dependencySchema.index({ projectId: 1, ownerId: 1, analysisId: 1 });

module.exports = mongoose.model("Dependency", dependencySchema);
