const mongoose = require("mongoose");

const codeSymbolSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    analysisId: { type: mongoose.Schema.Types.ObjectId, ref: "Analysis", required: true, index: true },
    type: { type: String, required: true, index: true },
    name: { type: String, required: true },
    file: { type: String, required: true },
    line: { type: Number, default: null },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

codeSymbolSchema.index({ projectId: 1, ownerId: 1, analysisId: 1, type: 1 });

module.exports = mongoose.model("CodeSymbol", codeSymbolSchema);
