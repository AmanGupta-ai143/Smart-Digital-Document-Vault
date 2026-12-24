const mongoose = require("mongoose");

const githubIntegrationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    installationId: { type: String, default: "" },
    accountLogin: { type: String, default: "" },
    encryptedCredentials: { type: String, default: "" },
    permissions: { type: [String], default: ["metadata:read", "contents:read"] },
    connectionStatus: {
      type: String,
      enum: ["connected", "disconnected", "expired"],
      default: "disconnected",
    },
    tokenExpiresAt: { type: Date, default: null },
    repositories: {
      type: [
        {
          fullName: String,
          name: String,
          owner: String,
          defaultBranch: String,
          selectedBranch: String,
          lastCommitSha: String,
          lastSyncedAt: Date,
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("GitHubIntegration", githubIntegrationSchema);
