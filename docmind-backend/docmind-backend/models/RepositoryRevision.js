const mongoose = require("mongoose");

const repositoryRevisionSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    commitSha: { type: String, required: true },
    branch: { type: String, default: "main" },
    commitMessage: { type: String, default: "" },
    commitAuthor: { type: String, default: "" },
    commitDate: { type: Date, default: Date.now },
    changedFiles: { type: [String], default: [] },
    analysisStatus: { type: String, enum: ["pending", "completed", "failed"], default: "pending" },
  },
  { timestamps: true }
);

repositoryRevisionSchema.index({ projectId: 1, commitSha: 1 }, { unique: true });

module.exports = mongoose.model("RepositoryRevision", repositoryRevisionSchema);
