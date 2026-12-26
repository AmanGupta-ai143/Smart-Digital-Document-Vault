const mongoose = require("mongoose");

const changeRecordSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    previousRevision: { type: String, default: "" },
    currentRevision: { type: String, required: true },
    changedFiles: {
      type: [{ path: String, status: { type: String, enum: ["added", "modified", "deleted", "renamed"] } }],
      default: [],
    },
    changedSymbols: { type: [String], default: [] },
    affectedModules: { type: [String], default: [] },
    impactSummary: { type: [String], default: [] },
    status: { type: String, enum: ["pending", "analyzed", "reviewed"], default: "analyzed" },
  },
  { timestamps: true }
);

changeRecordSchema.index({ projectId: 1, ownerId: 1, createdAt: -1 });

module.exports = mongoose.model("ChangeRecord", changeRecordSchema);
